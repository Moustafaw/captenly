export interface CoachCvExperience {
  id: string;
  roleTitleAr: string;
  entityNameAr: string;
  periodAr: string;
  isCurrent?: boolean;
}

export interface CoachCvCertification {
  id: string;
  titleAr: string;
  issuerAr?: string;
  year?: string;
  missingDetails?: boolean;
}

export interface CoachCvExtractedData {
  fullNameAr: string;
  titleAr: string;
  yearsExperience: number;
  geographicScopeAr: string;
  languagesAr: string[];
  bioAr: string;
  experiences: CoachCvExperience[];
  certifications: CoachCvCertification[];
  skillsAr: string[];
  missingFieldsAr: string[];
}

export interface CoachCvRecord {
  memberCode: string;
  coachId?: string;
  fileName: string;
  fileMime: string;
  fileSizeBytes: number;
  extractedData: CoachCvExtractedData;
  reviewConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type JobEntityType = "academy" | "club" | "school" | "pool";
export type JobEmploymentType = "full_time" | "part_time" | "hourly" | "seasonal";
export type JobPaySystem = "monthly" | "per_session" | "hourly" | "negotiable";
export type JobStatus = "draft" | "published" | "closed";

export interface JobListing {
  id: string;
  facilityId: string;
  facilityNameAr: string;
  entityType: JobEntityType;
  isVerifiedEntity: boolean;
  titleAr: string;
  specialtyAr: string;
  governorateAr: string;
  cityAr: string;
  branchAddressAr: string;
  employmentType: JobEmploymentType;
  scheduleAr: string;
  paySystem: JobPaySystem;
  salaryMinEgp: number | null;
  salaryMaxEgp: number | null;
  minExperienceYears: number;
  requiredCertsAr: string[];
  responsibilitiesAr: string[];
  benefitsAr: string[];
  descriptionAr: string;
  closingDate: string | null;
  status: JobStatus;
  applicationsCount: number;
  createdAt: string;
  updatedAt: string;
}

export type JobApplicationStatus =
  | "submitted"
  | "under_review"
  | "interview"
  | "accepted"
  | "rejected"
  | "withdrawn";

export type JobCvSource = "saved_cv" | "uploaded_cv" | "profile_only";

export interface JobApplicationRecord {
  id: string;
  jobId: string;
  facilityId: string;
  jobTitleAr?: string;
  facilityNameAr?: string;
  coachMemberCode: string;
  coachId?: string;
  coachNameAr: string;
  coachTitleAr: string;
  coachCityAr: string;
  coachExperienceYears: number;
  coachCertsAr: string[];
  coverNoteAr: string;
  cvSource: JobCvSource;
  cvFileName?: string;
  cvFileMime?: string;
  hasCvFile: boolean;
  status: JobApplicationStatus;
  interviewAtIso?: string;
  interviewNoteAr?: string;
  facilityNoteAr?: string;
  coachConfirmedInterview: boolean;
  contactUnlocked: boolean;
  contactPhone?: string;
  contactWhatsapp?: string;
  contactEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export type JobInvitationStatus = "pending" | "accepted" | "declined";

export interface JobInvitationRecord {
  id: string;
  facilityId: string;
  facilityNameAr: string;
  coachMemberCode: string;
  coachId?: string;
  coachNameAr: string;
  jobId?: string;
  jobTitleAr: string;
  messageAr: string;
  status: JobInvitationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface HireableCoachCard {
  id: string;
  memberCode: string;
  slug: string;
  fullNameAr: string;
  titleAr: string;
  city: string;
  governorate: string;
  yearsExperience: number;
  bioAr: string;
  avatarUrl?: string;
  isVerifiedCoach: boolean;
  rating: number;
  verifiedReviewsCount: number;
  specialtiesAr: string[];
  certificationsAr: string[];
  skillsAr: string[];
  hasCv: boolean;
  cvReviewConfirmed: boolean;
  contactUnlocked: boolean;
  contactPhone?: string;
  contactWhatsapp?: string;
  contactEmail?: string;
  existingInvitationStatus?: JobInvitationStatus;
}
