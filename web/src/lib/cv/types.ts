export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const CV_STORAGE_BUCKET = "generated-cvs";

export type CvLanguage = "pl" | "en";

export interface CvBulletItem {
  text: string;
}

export interface CvExperienceItem {
  role: string;
  company: string;
  period: string;
  location: string;
  bullets: CvBulletItem[];
  bullets_text: string;
}

export interface CvProjectItem {
  name: string;
  tech: string;
  period: string;
  bullets: CvBulletItem[];
  bullets_text: string;
}

export interface CvSkillGroup {
  category: string;
  items: string;
}

export interface CvEducationItem {
  school: string;
  degree: string;
  period: string;
}

export interface TailoredCvData {
  language: CvLanguage;
  target_role: string;
  summary: string;
  experience: CvExperienceItem[];
  projects: CvProjectItem[];
  skills: CvSkillGroup[];
  skills_flat: string;
  education: CvEducationItem[];
  languages: string;
  rodo_clause: string;
  heading_summary: string;
  heading_experience: string;
  heading_projects: string;
  heading_skills: string;
  heading_education: string;
  heading_languages: string;
}

export interface OfferForCvGeneration {
  id: number;
  source: string;
  title: string;
  company: string;
  url: string;
  locations: unknown;
  workplace_type: string;
  experience_level: string | null;
  salary_min_pln: number | null;
  salary_max_pln: number | null;
  skills: unknown;
  description: string | null;
  evaluation: unknown;
}
