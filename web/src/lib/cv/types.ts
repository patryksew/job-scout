export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const CV_STORAGE_BUCKET = "generated-cvs";

export type CvLanguage = "pl" | "en";

export const CV_SECTION_IDS = [
  "summary",
  "experience",
  "projects",
  "skills",
  "education",
  "languages",
] as const;

export type CvSectionId = (typeof CV_SECTION_IDS)[number];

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

export interface CvSectionItem {
  id: CvSectionId;
  title: string;
  is_summary: boolean;
  is_experience: boolean;
  is_projects: boolean;
  is_skills: boolean;
  is_education: boolean;
  is_languages: boolean;
  summary: string;
  experience: CvExperienceItem[];
  projects: CvProjectItem[];
  skills: CvSkillGroup[];
  skills_flat: string;
  education: CvEducationItem[];
  languages: string;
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
  section_order: CvSectionId[];
  sections: CvSectionItem[];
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
