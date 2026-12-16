-- =============================================================================
-- CAPTENLY — Phase 2: Coach CV Repository & Swimming/Lifeguard Jobs Marketplace
-- Backwards-compatible & idempotent (zero DROP statements).
-- Apply to staging first, never directly to production without review.
-- =============================================================================

-- 1. Coach CV storage & reviewed extraction record (private by default)
create table if not exists public.captenly_coach_cvs (
  member_code text primary key,
  coach_id text,
  file_name text not null,
  file_mime text not null,
  file_size_bytes integer not null default 0,
  file_base64 text not null,
  extracted_data jsonb not null default '{}'::jsonb,
  review_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_captenly_coach_cvs_coach_id
  on public.captenly_coach_cvs (coach_id);

alter table public.captenly_coach_cvs enable row level security;

-- 2. Facility / Club / School / Pool Job Listings
create table if not exists public.captenly_jobs (
  id text primary key,
  facility_id text not null,
  facility_name_ar text not null,
  entity_type text not null check (entity_type in ('academy', 'club', 'school', 'pool')),
  is_verified_entity boolean not null default false,
  posted_by_member_code text not null,
  title_ar text not null,
  specialty_ar text not null,
  governorate_ar text not null,
  city_ar text not null default '',
  branch_address_ar text not null default '',
  employment_type text not null check (employment_type in ('full_time', 'part_time', 'hourly', 'seasonal')),
  schedule_ar text not null default '',
  pay_system text not null check (pay_system in ('monthly', 'per_session', 'hourly', 'negotiable')),
  salary_min_egp integer,
  salary_max_egp integer,
  min_experience_years integer not null default 0,
  required_certs_ar text[] not null default '{}'::text[],
  responsibilities_ar text[] not null default '{}'::text[],
  benefits_ar text[] not null default '{}'::text[],
  description_ar text not null default '',
  closing_date date,
  status text not null default 'published' check (status in ('draft', 'published', 'closed')),
  applications_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_captenly_jobs_status_created
  on public.captenly_jobs (status, created_at desc);

create index if not exists idx_captenly_jobs_facility
  on public.captenly_jobs (facility_id, updated_at desc);

create index if not exists idx_captenly_jobs_filters
  on public.captenly_jobs (governorate_ar, entity_type, employment_type, status);

alter table public.captenly_jobs enable row level security;

-- 3. Coach Job Applications
create table if not exists public.captenly_job_applications (
  id text primary key,
  job_id text not null references public.captenly_jobs(id) on delete cascade,
  facility_id text not null,
  coach_member_code text not null,
  coach_id text,
  coach_name_ar text not null,
  coach_title_ar text not null default '',
  coach_city_ar text not null default '',
  coach_experience_years integer not null default 0,
  coach_certs_ar text[] not null default '{}'::text[],
  cover_note_ar text not null default '',
  cv_source text not null default 'profile_only' check (cv_source in ('saved_cv', 'uploaded_cv', 'profile_only')),
  cv_file_name text,
  cv_file_mime text,
  cv_file_base64 text,
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'interview', 'accepted', 'rejected', 'withdrawn')),
  interview_at_iso timestamptz,
  interview_note_ar text,
  facility_note_ar text,
  coach_confirmed_interview boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, coach_member_code)
);

create index if not exists idx_captenly_job_apps_facility_status
  on public.captenly_job_applications (facility_id, status, updated_at desc);

create index if not exists idx_captenly_job_apps_coach
  on public.captenly_job_applications (upper(coach_member_code), updated_at desc);

alter table public.captenly_job_applications enable row level security;

-- 4. Facility -> Coach Direct Recruitment Invitations
create table if not exists public.captenly_job_invitations (
  id text primary key,
  facility_id text not null,
  facility_name_ar text not null,
  invited_by_member_code text not null,
  coach_member_code text not null,
  coach_id text,
  coach_name_ar text not null,
  job_id text,
  job_title_ar text not null default '',
  message_ar text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_captenly_job_inv_coach
  on public.captenly_job_invitations (upper(coach_member_code), status, created_at desc);

create index if not exists idx_captenly_job_inv_facility
  on public.captenly_job_invitations (facility_id, created_at desc);

alter table public.captenly_job_invitations enable row level security;

-- 5. Saved Jobs Bookmarks
create table if not exists public.captenly_saved_jobs (
  member_code text not null,
  job_id text not null references public.captenly_jobs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_code, job_id)
);

alter table public.captenly_saved_jobs enable row level security;

notify pgrst, 'reload schema';
