export type UserStatus = "new" | "saved" | "applied" | "hidden";

export type WorkplaceType = "remote" | "hybrid" | "onsite" | string;

export interface SkillItem {
  name: string;
  level?: string | number | null;
}

export interface JobEvaluation {
  match_score: number;
  is_recommended: boolean;
  one_line_pitch: string;
  red_flags: string[];
  cv_focus_tips: string[];
  rejection_reason?: string | null;
}

export interface GeneratedCvMeta {
  offer_id: number;
  file_name: string;
  language: "pl" | "en";
  model: string | null;
  generated_at: string;
  updated_at: string;
}

export interface CvFeatureStatus {
  ready: boolean;
  hasDocxTemplate: boolean;
  hasDocxPl?: boolean;
  hasDocxEn?: boolean;
  hasGitHubConfig: boolean;
  hasLlmConfig: boolean;
  reason?: string;
}

export interface OfferRow {
  id: number;
  source: string;
  external_id: string;
  title: string;
  company: string;
  url: string;
  locations: string[];
  workplace_type: WorkplaceType;
  experience_level: string | null;
  salary_min_pln: number | null;
  salary_max_pln: number | null;
  skills: SkillItem[];
  status: string;
  match_score: number | null;
  evaluation: JobEvaluation | null;
  published_at: string | null;
  created_at: string;
  user_status: UserStatus;
  user_status_updated_at: string | null;
  has_description: boolean;
  generated_cv: GeneratedCvMeta | null;
}

export interface SourceRunStat {
  source: string;
  fetched: number;
  passed_prefilter: number;
  duplicates_skipped: number;
  rule_rejected: number;
  llm_evaluated: number;
  llm_rejected: number;
  shortlisted: number;
  status: string;
  error?: string | null;
}

export interface ScanRunRow {
  id: number;
  started_at: string;
  finished_at: string | null;
  fetched: number;
  duplicates_skipped: number;
  rule_rejected: number;
  llm_rejected: number;
  shortlisted: number;
  dry_run: boolean;
  source_stats: SourceRunStat[];
}

export interface GitHubWorkflowRunInfo {
  configured: boolean;
  id?: number;
  status?: string;
  conclusion?: string | null;
  created_at?: string;
  updated_at?: string;
  html_url?: string;
  error?: string;
}

export const USER_STATUS_VALUES: readonly UserStatus[] = [
  "new",
  "saved",
  "applied",
  "hidden",
] as const;

export const AVAILABLE_SOURCES: readonly { value: string; label: string }[] = [
  { value: "solid.jobs", label: "SOLID.Jobs" },
  { value: "justjoin.it", label: "Just Join IT" },
  { value: "nofluffjobs", label: "No Fluff Jobs" },
  { value: "bulldogjob", label: "Bulldogjob" },
  { value: "theprotocol", label: "the:protocol" },
  { value: "pracuj.pl", label: "Pracuj.pl IT" },
] as const;
