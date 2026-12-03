"""Unit tests for SupabaseDatabaseManager, settings toggles, and SQLite migration."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pytest

from job_scout.cli import build_parser
from job_scout.config import Settings
from job_scout.database import DatabaseManager, create_database
from job_scout.models import JobEvaluation, JobOffer, SkillItem, SourceRunStats
from job_scout.reporter import RunMetrics
from job_scout.supabase_db import SupabaseDatabaseManager, _normalize_iso_timestamp


def _sample_offer(**overrides: object) -> JobOffer:
    base = {
        "external_id": "offer-1",
        "source": "solid.jobs",
        "url": "https://solid.jobs/offer/offer-1",
        "title": "Python & AI Engineer",
        "company": "Acme AI",
        "locations": ["Warszawa"],
        "workplace_type": "hybrid",
        "experience_level": "Mid",
        "salary_min_pln": 12000,
        "salary_max_pln": 16000,
        "skills": [SkillItem(name="Python", level="Mid")],
        "description": "Backend Python and AI engineering.",
        "published_at": "2026-11-28T10:00:00Z",
    }
    base.update(overrides)
    return JobOffer(**base)  # type: ignore[arg-type]


def test_settings_supabase_and_report_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setenv("GENERATE_FILE_REPORTS", "")

    local_cfg = Settings(_env_file=None)
    assert local_cfg.use_supabase is False
    assert local_cfg.generate_file_reports is None
    assert local_cfg.should_generate_file_reports is True

    supa_cfg = Settings(
        _env_file=None,
        supabase_url="https://demo.supabase.co",
        supabase_service_role_key="service-secret",
        generate_file_reports="",
    )
    assert supa_cfg.use_supabase is True
    assert supa_cfg.should_generate_file_reports is False
    db = create_database(supa_cfg, dry_run=True)
    try:
        assert isinstance(db, SupabaseDatabaseManager)
    finally:
        db.close()

    supa_with_files = Settings(
        _env_file=None,
        supabase_url="https://demo.supabase.co",
        supabase_service_role_key="service-secret",
        generate_file_reports=True,
    )
    assert supa_with_files.should_generate_file_reports is True


def test_normalize_iso_timestamp() -> None:
    assert _normalize_iso_timestamp("2026-11-16 12:33:43") == "2026-11-16T12:33:43+00:00"
    assert _normalize_iso_timestamp("2026-11-16T12:33:43Z") == "2026-11-16T12:33:43+00:00"
    assert _normalize_iso_timestamp("") is None
    assert _normalize_iso_timestamp("not-a-date") is None


def test_supabase_dedup_cache_and_upsert_preserves_user_status() -> None:
    existing_offer = _sample_offer(external_id="existing-1", source="solid.jobs")
    existing_fp = existing_offer.compute_fingerprint()
    requests_log: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests_log.append(request)
        if request.method == "GET" and request.url.path == "/rest/v1/offers":
            select = request.url.params.get("select", "")
            if select == "source,external_id":
                return httpx.Response(
                    200,
                    json=[{"source": "solid.jobs", "external_id": "existing-1"}],
                )
            if select == "fingerprint,normalized_fingerprint":
                return httpx.Response(
                    200,
                    json=[{"fingerprint": existing_fp, "normalized_fingerprint": existing_fp}],
                )
        if request.method == "POST" and request.url.path == "/rest/v1/offers":
            return httpx.Response(201)
        if request.method == "POST" and request.url.path == "/rest/v1/scan_runs":
            return httpx.Response(201)
        raise AssertionError(f"Unexpected request: {request.method} {request.url}")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    db = SupabaseDatabaseManager(
        "https://demo.supabase.co",
        "service-role-key",
        client=client,
    )
    try:
        # 1. Exact (source, external_id) duplicate
        is_dup, reason = db.is_duplicate(existing_offer)
        assert is_dup is True
        assert reason == "already_seen_source_id"

        # 2. Cross-portal duplicate via 30-day fingerprint cache (no extra GETs!)
        cross_offer = _sample_offer(
            external_id="jj-99",
            source="justjoin.it",
            title="Python & AI Engineer (Remote)",
            company="Acme AI Sp. z o.o.",
        )
        is_dup_fp, reason_fp = db.is_duplicate(cross_offer)
        assert is_dup_fp is True
        assert reason_fp == "cross_portal_duplicate_30d"

        # Verify prefetch only issued 2 GET requests total
        get_requests = [r for r in requests_log if r.method == "GET"]
        assert len(get_requests) == 2

        # 3. Fresh offer upsert omits user_status and updates in-memory cache
        fresh_offer = _sample_offer(
            external_id="nfj-42",
            source="nofluffjobs",
            title="Senior Go Developer",
            company="CloudCorp",
        )
        assert db.is_duplicate(fresh_offer) == (False, None)

        ev = JobEvaluation(
            match_score=9,
            is_recommended=True,
            one_line_pitch="Świetne dopasowanie backendowe.",
            red_flags=[],
            cv_focus_tips=["Podkreśl doświadczenie w Go"],
        )
        assert db.record_llm_result(fresh_offer, ev) is None

        post_offers = [
            r for r in requests_log if r.method == "POST" and r.url.path == "/rest/v1/offers"
        ]
        assert len(post_offers) == 1
        assert post_offers[0].url.params.get("on_conflict") == "source,external_id"
        assert "merge-duplicates" in post_offers[0].headers["Prefer"]
        body = json.loads(post_offers[0].content.decode("utf-8"))
        assert body["status"] == "shortlisted"
        assert body["match_score"] == 9
        assert "user_status" not in body
        assert "user_status_updated_at" not in body

        # Fresh offer is now immediately detected as duplicate from in-memory cache
        assert db.is_duplicate(fresh_offer) == (True, "already_seen_source_id")

        # 4. Scan run persistence
        metrics = RunMetrics(
            fetched=50,
            duplicates_skipped=10,
            rule_rejected=30,
            llm_rejected=5,
            shortlisted=5,
            source_stats=[SourceRunStats(source="nofluffjobs", fetched=50, shortlisted=5)],
        )
        started = datetime(2026, 11, 29, 10, 0, tzinfo=timezone.utc)
        finished = datetime(2026, 11, 29, 10, 2, tzinfo=timezone.utc)
        db.record_scan_run(metrics, started, finished)

        post_runs = [
            r for r in requests_log if r.method == "POST" and r.url.path == "/rest/v1/scan_runs"
        ]
        assert len(post_runs) == 1
        run_body = json.loads(post_runs[0].content.decode("utf-8"))
        assert run_body["shortlisted"] == 5
        assert run_body["source_stats"][0]["source"] == "nofluffjobs"
    finally:
        db.close()
        client.close()


def test_migrate_from_sqlite_batches_and_dry_run(tmp_path: Path) -> None:
    sqlite_path = tmp_path / "jobs.db"
    local_db = DatabaseManager(sqlite_path, tmp_path / "rejected.jsonl")
    try:
        o1 = _sample_offer(external_id="1", title="Python Dev")
        o2 = _sample_offer(external_id="2", title="Go Dev")
        o3 = _sample_offer(external_id="3", title="PHP Dev")
        local_db.record_llm_result(
            o1,
            JobEvaluation(
                match_score=8,
                is_recommended=True,
                one_line_pitch="Super oferta.",
                red_flags=[],
                cv_focus_tips=["Python"],
            ),
        )
        local_db.record_llm_result(
            o2,
            JobEvaluation(
                match_score=4,
                is_recommended=False,
                one_line_pitch="Za mało Pythona.",
                red_flags=["Brak Pythona"],
                cv_focus_tips=[],
                rejection_reason="Niski score",
            ),
        )
        local_db.record_rule_rejection(o3, "Excluded keyword: PHP")
    finally:
        local_db.close()

    posted_batches: list[list[dict[str, object]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "POST"
        assert request.url.path == "/rest/v1/offers"
        assert request.url.params.get("on_conflict") == "source,external_id"
        posted_batches.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(201)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    supa = SupabaseDatabaseManager("https://demo.supabase.co", "key", client=client)
    try:
        dry_summary = supa.migrate_from_sqlite(sqlite_path, batch_size=2, dry_run=True)
        assert dry_summary == {
            "total": 3,
            "shortlisted": 1,
            "rejected_llm": 1,
            "rejected_rule": 1,
            "batches": 0,
        }
        assert len(posted_batches) == 0

        summary = supa.migrate_from_sqlite(sqlite_path, batch_size=2, dry_run=False)
        assert summary == {
            "total": 3,
            "shortlisted": 1,
            "rejected_llm": 1,
            "rejected_rule": 1,
            "batches": 2,
        }
        assert [len(b) for b in posted_batches] == [2, 1]
        for batch in posted_batches:
            keys = set(batch[0].keys())
            assert "user_status" not in keys
            for row in batch:
                assert set(row.keys()) == keys
    finally:
        supa.close()
        client.close()


def test_cli_migrate_supabase_parser() -> None:
    parser = build_parser()
    args = parser.parse_args(
        ["migrate-supabase", "--db-path", "data/jobs.db", "--batch-size", "100", "--dry-run"]
    )
    assert args.command == "migrate-supabase"
    assert args.db_path == Path("data/jobs.db")
    assert args.batch_size == 100
    assert args.dry_run is True


def test_supabase_secret_key_headers_and_env_alias(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_test_123")
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)

    cfg = Settings(_env_file=None)
    assert cfg.use_supabase is True
    assert cfg.require_supabase() == ("https://demo.supabase.co", "sb_secret_test_123")

    captured_headers: list[dict[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_headers.append(dict(request.headers))
        return httpx.Response(200, json=[])

    client = httpx.Client(transport=httpx.MockTransport(handler))
    db = SupabaseDatabaseManager("https://demo.supabase.co", "sb_secret_test_123", client=client)
    try:
        db.is_duplicate(_sample_offer())
        assert len(captured_headers) == 2
        for hdrs in captured_headers:
            assert hdrs.get("apikey") == "sb_secret_test_123"
            assert "authorization" not in {k.lower() for k in hdrs}
    finally:
        db.close()
        client.close()
