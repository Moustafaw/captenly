-- =============================================================================
-- CAPTENLY — Phase 3 Additive Security, Session Revocation, RLS & Audit Migration
-- Strictly backwards-compatible and idempotent: safe for staging -> production.
-- Covers: H-4 (session_version revocation), H-9 (pin_hash), M-1 (RLS & super_admin),
--         M-6 (append-only admin audit log).
-- =============================================================================

-- 1. H-4: Session version counter for immediate multi-device session revocation
alter table if exists public.captenly_profiles
  add column if not exists session_version integer not null default 1;

-- 2. H-9: Dedicated column for HMAC-hashed subscription PINs
alter table if exists public.captenly_session_ledgers
  add column if not exists pin_hash text;

-- 3. M-1: Drop direct client SELECT policy on captenly_profiles so password_hash & otp_code_hash
-- cannot be read via authenticated Supabase client JWTs (all profile reads go through Next.js APIs).
drop policy if exists "captenly_profiles_self_select" on public.captenly_profiles;

-- 4. M-1: Restrict direct anon/authenticated reads on captenly_articles to published items only
drop policy if exists "captenly_articles_public_read" on public.captenly_articles;
create policy "captenly_articles_public_read"
  on public.captenly_articles
  for select
  to anon, authenticated
  using (coalesce(payload->>'status', 'published') = 'published');

-- 5. M-1: Ensure captenly_profiles.role check constraint permits 'super_admin'
do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'captenly_profiles'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%role%'
  loop
    execute format('alter table public.captenly_profiles drop constraint if exists %I', v_conname);
  end loop;
  alter table public.captenly_profiles
    add constraint captenly_profiles_role_check
    check (role in ('adult_athlete', 'parent', 'coach', 'facility_manager', 'super_admin'));
exception
  when duplicate_object then null;
end $$;

-- 6. M-1: Non-destructive case-insensitive unique email index (skipped with NOTICE if duplicates exist)
do $$
begin
  if exists (
    select 1
    from public.captenly_profiles
    where email is not null
    group by lower(email)
    having count(*) > 1
  ) then
    raise notice 'Skipped idx_captenly_profiles_lower_email_unique due to existing case-insensitive duplicate emails';
  else
    execute 'create unique index if not exists idx_captenly_profiles_lower_email_unique on public.captenly_profiles (lower(email)) where email is not null';
  end if;
end $$;

-- 7. M-1: Reaffirm RLS enabled across all application tables
alter table if exists public.captenly_pb_records enable row level security;
alter table if exists public.captenly_skill_evaluations enable row level security;
alter table if exists public.captenly_minor_athletes enable row level security;
alter table if exists public.captenly_user_prefs enable row level security;
alter table if exists public.captenly_facility_links enable row level security;
alter table if exists public.captenly_articles enable row level security;

-- 8. M-6: Immutable append-only Admin Audit Log
create table if not exists public.captenly_admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_email text,
  actor_member_code text,
  actor_ip text,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_captenly_admin_audit_created
  on public.captenly_admin_audit_log (created_at desc);

create index if not exists idx_captenly_admin_audit_action_created
  on public.captenly_admin_audit_log (action, created_at desc);

alter table public.captenly_admin_audit_log enable row level security;

create or replace function public.captenly_prevent_audit_log_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'captenly_admin_audit_log is append-only';
end;
$$;

drop trigger if exists trg_captenly_admin_audit_immutable on public.captenly_admin_audit_log;
create trigger trg_captenly_admin_audit_immutable
  before update or delete on public.captenly_admin_audit_log
  for each row
  execute function public.captenly_prevent_audit_log_mutation();

notify pgrst, 'reload schema';
