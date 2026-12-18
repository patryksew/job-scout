"""Supabase (PostgreSQL via PostgREST) storage backend and SQLite migration helper."""

from __future__ import annotations

import json
import logging
import sqlite3
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from job_scout.models import (
    EvaluatedOffer,
    JobEvaluation,
    JobOffer,
    RejectionRecord,
    SkillItem,
    compute_normalized_fingerprint,
)

logger = logging.getLogger(__name__)

_PAGE_SIZE = 1000


def _normalize_iso_timestamp(value: str | None) -> str | None:
    """Normalize SQLite or scraper timestamp strings into RFC 3339 UTC strings for Postgres."""
    if value is None:
        return None
    raw = str(value).strip()
    if not raw:
        return None
    candidate = raw.replace(" ", "T")
    if candidate.endswith("Z"):
        candidate = candidate[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(candidate)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _safe_json_loads(raw: Any, default: Any) -> Any:
    if raw is None:
        return default
    if not isinstance(raw, str):
        return raw
    try:
        return json.loads(raw)
    except (ValueError, TypeError):
        return default


class SupabaseDatabaseManager:
    """Drop-in Supabase PostgREST implementation matching DatabaseManager's interface."""

    def __init__(
        self,
        supabase_url: str,
        service_role_key: str,
        *,
        dry_run: bool = False,
        timeout: float = 30.0,
        client: httpx.Client | None = None,
    ) -> None:
        self.base_url = supabase_url.strip().rstrip("/")
        self.service_role_key = service_role_key.strip()
        self.dry_run = dry_run
        self._owns_client = client is None
        self._client = client or httpx.Client(timeout=timeout)
        self._cache_loaded = False
        self._seen_source_ids: set[tuple[str, str]] = set()
        self._recent_fingerprints: set[str] = set()

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "apikey": self.service_role_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        # New opaque keys (sb_secret_...) must NOT be sent in Authorization: Bearer (not JWTs).
        if not self.service_role_key.startswith(("sb_secret_", "sb_publishable_")):
            headers["Authorization"] = f"Bearer {self.service_role_key}"
        if extra:
            headers.update(extra)
        return headers

    def _rest_url(self, table: str) -> str:
        return f"{self.base_url}/rest/v1/{table}"

    def _fetch_all_pages(
        self,
        table: str,
        params: dict[str, str],
        *,
        page_size: int = _PAGE_SIZE,
    ) -> list[dict[str, Any]]:
        """Fetch all matching rows from a PostgREST table using Range pagination."""
        rows: list[dict[str, Any]] = []
        offset = 0
        while True:
            headers = self._headers(
                {
                    "Range-Unit": "items",
                    "Range": f"{offset}-{offset + page_size - 1}",
                }
            )
            resp = self._client.get(self._rest_url(table), params=params, headers=headers)
            resp.raise_for_status()
            batch = resp.json()
            if not isinstance(batch, list) or not batch:
                break
            rows.extend(batch)
            if len(batch) < page_size:
                break
            offset += page_size
        return rows

    def _ensure_dedup_cache(self) -> None:
        """Prefetch seen (source, external_id) pairs and 30-day fingerprints into memory."""
        if self._cache_loaded:
            return

        id_rows = self._fetch_all_pages(
            "offers",
            {"select": "source,external_id", "order": "id.asc"},
        )
        for row in id_rows:
            src = row.get("source")
            ext_id = row.get("external_id")
            if src and ext_id:
                self._seen_source_ids.add((str(src), str(ext_id)))

        cutoff_iso = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
        fp_rows = self._fetch_all_pages(
            "offers",
            {
                "select": "fingerprint,normalized_fingerprint",
                "created_at": f"gte.{cutoff_iso}",
                "order": "id.asc",
            },
        )
        for row in fp_rows:
            fp = row.get("fingerprint")
            norm_fp = row.get("normalized_fingerprint")
            if fp:
                self._recent_fingerprints.add(str(fp))
            if norm_fp:
                self._recent_fingerprints.add(str(norm_fp))

        self._cache_loaded = True

    def close(self) -> None:
        """Close the underlying HTTP client if owned by this instance."""
        if self._owns_client:
            self._client.close()

    def is_duplicate(
        self,
        offer: JobOffer,
        seen_fingerprints: set[str] | None = None,
    ) -> tuple[bool, str | None]:
        """Check whether an offer was already seen by (source, external_id) or 30-day fingerprint."""
        self._ensure_dedup_cache()

        if (offer.source, offer.external_id) in self._seen_source_ids:
            return True, "already_seen_source_id"

        norm_fp = offer.compute_fingerprint()
        legacy_fp = offer.compute_legacy_fingerprint()
        if seen_fingerprints is not None and (
            norm_fp in seen_fingerprints or legacy_fp in seen_fingerprints
        ):
            return True, "cross_portal_duplicate"

        if norm_fp in self._recent_fingerprints or legacy_fp in self._recent_fingerprints:
            return True, "cross_portal_duplicate_30d"

        return False, None

    def _upsert_offer(
        self,
        offer: JobOffer,
        *,
        status: str,
        match_score: int | None = None,
        rejection_reason: str | None = None,
        evaluation: JobEvaluation | None = None,
    ) -> None:
        if self.dry_run:
            return

        norm_fp = offer.compute_fingerprint()
        # Omit user_status and user_status_updated_at so inserts default to 'new'
        # and conflict updates never overwrite user triage status set in the web app.
        payload: dict[str, Any] = {
            "source": offer.source,
            "external_id": offer.external_id,
            "fingerprint": norm_fp,
            "normalized_fingerprint": norm_fp,
            "title": offer.title,
            "company": offer.company,
            "url": offer.url,
            "locations": list(offer.locations),
            "workplace_type": offer.workplace_type,
            "experience_level": offer.experience_level,
            "salary_min_pln": offer.salary_min_pln,
            "salary_max_pln": offer.salary_max_pln,
            "skills": [s.model_dump() for s in offer.skills],
            "status": status,
            "match_score": match_score,
            "rejection_reason": rejection_reason,
            "evaluation": evaluation.model_dump() if evaluation is not None else None,
        }
        normalized_pub = _normalize_iso_timestamp(offer.published_at)
        if normalized_pub is not None:
            payload["published_at"] = normalized_pub
        cleaned_desc = offer.description.strip()
        if cleaned_desc:
            payload["description"] = cleaned_desc

        resp = self._client.post(
            self._rest_url("offers"),
            params={"on_conflict": "source,external_id"},
            headers=self._headers({"Prefer": "resolution=merge-duplicates,return=minimal"}),
            json=payload,
        )
        resp.raise_for_status()

        self._seen_source_ids.add((offer.source, offer.external_id))
        self._recent_fingerprints.add(norm_fp)

    def record_rule_rejection(self, offer: JobOffer, reason: str) -> RejectionRecord:
        """Persist a Stage 1 rule-based rejection to Supabase."""
        record = RejectionRecord(
            timestamp=datetime.now(timezone.utc).isoformat(),
            source=offer.source,
            external_id=offer.external_id,
            title=offer.title,
            company=offer.company,
            url=offer.url,
            stage="rule",
            match_score=None,
            rejection_reason=reason,
        )
        self._upsert_offer(
            offer,
            status="rejected_rule",
            match_score=None,
            rejection_reason=reason,
            evaluation=None,
        )
        return record

    def record_llm_result(
        self, offer: JobOffer, evaluation: JobEvaluation
    ) -> RejectionRecord | None:
        """Persist Stage 2 LLM evaluation; return RejectionRecord if not recommended."""
        if evaluation.is_recommended:
            self._upsert_offer(
                offer,
                status="shortlisted",
                match_score=evaluation.match_score,
                rejection_reason=None,
                evaluation=evaluation,
            )
            return None

        reason = evaluation.rejection_reason or "Ocena dopasowania poniżej progu."
        record = RejectionRecord(
            timestamp=datetime.now(timezone.utc).isoformat(),
            source=offer.source,
            external_id=offer.external_id,
            title=offer.title,
            company=offer.company,
            url=offer.url,
            stage="llm",
            match_score=evaluation.match_score,
            rejection_reason=reason,
        )
        self._upsert_offer(
            offer,
            status="rejected_llm",
            match_score=evaluation.match_score,
            rejection_reason=reason,
            evaluation=evaluation,
        )
        return record

    def record_scan_run(
        self,
        metrics: Any,
        started_at: datetime,
        finished_at: datetime,
    ) -> None:
        """Persist scan funnel metrics and per-portal source health to scan_runs."""
        if self.dry_run:
            return
        payload = {
            "started_at": started_at.astimezone(timezone.utc).isoformat(),
            "finished_at": finished_at.astimezone(timezone.utc).isoformat(),
            "fetched": int(metrics.fetched),
            "duplicates_skipped": int(metrics.duplicates_skipped),
            "rule_rejected": int(metrics.rule_rejected),
            "llm_rejected": int(metrics.llm_rejected),
            "shortlisted": int(metrics.shortlisted),
            "dry_run": bool(metrics.dry_run),
            "source_stats": [s.model_dump() for s in metrics.source_stats],
        }
        resp = self._client.post(
            self._rest_url("scan_runs"),
            headers=self._headers({"Prefer": "return=minimal"}),
            json=payload,
        )
        resp.raise_for_status()

    def get_owner_config(self) -> dict[str, Any] | None:
        """Fetch owner-editable config row from Supabase (raises on HTTP/schema errors)."""
        resp = self._client.get(
            self._rest_url("owner_config"),
            params={
                "select": "profile_yaml,base_cv_pl_md,base_cv_en_md,cv_system_prompt,updated_at",
                "limit": "1",
            },
            headers=self._headers(),
        )
        resp.raise_for_status()
        rows = resp.json()
        if not isinstance(rows, list) or not rows:
            return None
        row = rows[0]
        return row if isinstance(row, dict) else None

    def get_db_stats(self) -> dict[str, Any]:
        """Return aggregate statistics from Supabase offers table."""
        rows = self._fetch_all_pages(
            "offers",
            {"select": "status,source,match_score", "order": "id.asc"},
        )
        by_status: Counter[str] = Counter()
        by_source: Counter[str] = Counter()
        shortlisted_scores: list[int] = []
        for row in rows:
            st = str(row.get("status") or "")
            src = str(row.get("source") or "")
            if st:
                by_status[st] += 1
            if src:
                by_source[src] += 1
            if st == "shortlisted" and row.get("match_score") is not None:
                shortlisted_scores.append(int(row["match_score"]))

        avg_score = (
            round(sum(shortlisted_scores) / len(shortlisted_scores), 2)
            if shortlisted_scores
            else None
        )
        return {
            "total": len(rows),
            "by_status": dict(by_status),
            "by_source": dict(by_source),
            "avg_shortlisted_score": avg_score,
        }

    def get_rejection_log_records(self) -> list[RejectionRecord]:
        """Load rejected offers from Supabase as RejectionRecord items for stats/reports."""
        rows = self._fetch_all_pages(
            "offers",
            {
                "select": "created_at,source,external_id,title,company,url,status,match_score,rejection_reason",
                "status": "in.(rejected_rule,rejected_llm)",
                "order": "created_at.desc",
            },
        )
        records: list[RejectionRecord] = []
        for row in rows:
            stage = "llm" if row.get("status") == "rejected_llm" else "rule"
            records.append(
                RejectionRecord(
                    timestamp=str(row.get("created_at") or ""),
                    source=str(row.get("source") or ""),
                    external_id=str(row.get("external_id") or ""),
                    title=str(row.get("title") or ""),
                    company=str(row.get("company") or ""),
                    url=str(row.get("url") or ""),
                    stage=stage,
                    match_score=row.get("match_score"),
                    rejection_reason=str(row.get("rejection_reason") or ""),
                )
            )
        return records

    def get_shortlisted_offers(
        self,
        *,
        report_date: date | None = None,
        max_age_days: int | None = None,
    ) -> list[EvaluatedOffer]:
        """Reconstruct stored shortlisted EvaluatedOffer items from Supabase."""
        params: dict[str, str] = {
            "select": (
                "source,external_id,title,company,url,locations,workplace_type,"
                "experience_level,salary_min_pln,salary_max_pln,skills,description,"
                "evaluation,published_at,created_at"
            ),
            "status": "eq.shortlisted",
            "evaluation": "not.is.null",
            "order": "match_score.desc,created_at.desc",
        }
        if report_date is not None:
            start_iso = f"{report_date.isoformat()}T00:00:00+00:00"
            next_day = (report_date + timedelta(days=1)).isoformat()
            end_iso = f"{next_day}T00:00:00+00:00"
            params["and"] = f"(created_at.gte.{start_iso},created_at.lt.{end_iso})"
        elif max_age_days is not None:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=int(max_age_days))).isoformat()
            params["created_at"] = f"gte.{cutoff}"

        rows = self._fetch_all_pages("offers", params)
        results: list[EvaluatedOffer] = []
        for row in rows:
            try:
                raw_locs = _safe_json_loads(row.get("locations"), [])
                raw_skills = _safe_json_loads(row.get("skills"), [])
                skills = [SkillItem.model_validate(s) for s in raw_skills]
                pub = row.get("published_at") or row.get("created_at")
                offer = JobOffer(
                    external_id=row["external_id"],
                    source=row["source"],
                    url=row["url"],
                    title=row["title"],
                    company=row["company"],
                    locations=raw_locs if isinstance(raw_locs, list) else [],
                    workplace_type=row.get("workplace_type") or "onsite",
                    experience_level=row.get("experience_level"),
                    salary_min_pln=row.get("salary_min_pln"),
                    salary_max_pln=row.get("salary_max_pln"),
                    skills=skills,
                    description=str(row.get("description") or ""),
                    published_at=str(pub) if pub else None,
                )
                raw_eval = _safe_json_loads(row.get("evaluation"), None)
                if raw_eval is None:
                    continue
                evaluation = JobEvaluation.model_validate(raw_eval)
                results.append(EvaluatedOffer(offer=offer, evaluation=evaluation))
            except Exception:
                continue
        return results

    def migrate_from_sqlite(
        self,
        sqlite_path: Path,
        *,
        batch_size: int = 200,
        dry_run: bool = False,
    ) -> dict[str, int]:
        """Batch-upsert all rows from a local SQLite jobs.db file into Supabase."""
        if not sqlite_path.exists():
            raise FileNotFoundError(f"SQLite database not found: {sqlite_path}")
        if batch_size < 1:
            raise ValueError("batch_size must be >= 1")

        conn = sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        try:
            cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(offers)").fetchall()
            }
            has_pub = "published_at" in cols
            has_norm_fp = "normalized_fingerprint" in cols
            has_desc = "description" in cols

            rows = conn.execute(
                f"""
                SELECT
                    source, external_id, fingerprint,
                    {"normalized_fingerprint" if has_norm_fp else "NULL AS normalized_fingerprint"},
                    title, company, url, locations_json, workplace_type,
                    experience_level, salary_min_pln, salary_max_pln,
                    skills_json,
                    {"description" if has_desc else "NULL AS description"},
                    status, match_score, rejection_reason,
                    evaluation_json,
                    {"published_at" if has_pub else "NULL AS published_at"},
                    created_at
                FROM offers
                ORDER BY id ASC
                """
            ).fetchall()
        finally:
            conn.close()

        payloads: list[dict[str, Any]] = []
        status_counts: Counter[str] = Counter()
        for row in rows:
            status = str(row["status"])
            status_counts[status] += 1
            norm_fp = row["normalized_fingerprint"] or compute_normalized_fingerprint(
                row["company"], row["title"]
            )
            locations = _safe_json_loads(row["locations_json"], [])
            if not isinstance(locations, list):
                locations = []
            skills = _safe_json_loads(row["skills_json"], [])
            if not isinstance(skills, list):
                skills = []
            evaluation = _safe_json_loads(row["evaluation_json"], None)
            if evaluation is not None and not isinstance(evaluation, dict):
                evaluation = None

            created_iso = _normalize_iso_timestamp(row["created_at"]) or datetime.now(
                timezone.utc
            ).isoformat()
            published_iso = _normalize_iso_timestamp(row["published_at"])
            cleaned_desc = (
                (str(row["description"]).strip() or None) if row["description"] else None
            )

            # Uniform keys across batch rows; omit user_status so existing triage is preserved.
            payloads.append(
                {
                    "source": row["source"],
                    "external_id": row["external_id"],
                    "fingerprint": row["fingerprint"],
                    "normalized_fingerprint": norm_fp,
                    "title": row["title"],
                    "company": row["company"],
                    "url": row["url"],
                    "locations": locations,
                    "workplace_type": row["workplace_type"] or "onsite",
                    "experience_level": row["experience_level"],
                    "salary_min_pln": row["salary_min_pln"],
                    "salary_max_pln": row["salary_max_pln"],
                    "skills": skills,
                    "description": cleaned_desc,
                    "status": status,
                    "match_score": row["match_score"],
                    "rejection_reason": row["rejection_reason"],
                    "evaluation": evaluation,
                    "published_at": published_iso,
                    "created_at": created_iso,
                }
            )

        batches = 0
        if not dry_run and payloads:
            for start in range(0, len(payloads), batch_size):
                chunk = payloads[start : start + batch_size]
                resp = self._client.post(
                    self._rest_url("offers"),
                    params={"on_conflict": "source,external_id"},
                    headers=self._headers(
                        {"Prefer": "resolution=merge-duplicates,return=minimal"}
                    ),
                    json=chunk,
                )
                resp.raise_for_status()
                batches += 1

        return {
            "total": len(payloads),
            "shortlisted": status_counts["shortlisted"],
            "rejected_llm": status_counts["rejected_llm"],
            "rejected_rule": status_counts["rejected_rule"],
            "batches": batches,
        }
