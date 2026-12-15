-- =============================================================================
-- CAPTENLY — Phase 2 Pre-Launch Security Hardening Migration (C-5, H-5, H-6)
-- Backwards-compatible, idempotent migration:
--   1. Email verification & purpose-bound OTP attempt tracking on captenly_profiles
--   2. Safe backfill so pre-existing accounts remain functional
--   3. Pending supply_status ('self_listed_pending') support on captenly_facilities
--   4. Atomic PostgreSQL rate-limit RPC (captenly_check_rate_limit)
-- =============================================================================

-- 1) Email verification + OTP attempt/purpose columns on captenly_profiles
alter table if exists public.captenly_profiles
  add column if not exists email_verified boolean not null default false,
  add column if not exists email_verified_at timestamptz,
  add column if not exists otp_purpose text,
  add column if not exists otp_attempts integer not null default 0;

-- 2) Backfill existing accounts created prior to Phase 2 verification enforcement
update public.captenly_profiles
   set email_verified = true,
       email_verified_at = coalesce(email_verified_at, created_at, now())
 where email is not null
   and email_verified = false
   and (auth_provider = 'google' or needs_onboarding = false);

-- 3) Allow 'self_listed_pending' in captenly_facilities.supply_status check constraint
do $$
declare
  c_name text;
begin
  if to_regclass('public.captenly_facilities') is not null then
    for c_name in
      select conname
      from pg_constraint
      where conrelid = 'public.captenly_facilities'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%supply_status%'
    loop
      execute format('alter table public.captenly_facilities drop constraint if exists %I', c_name);
    end loop;

    alter table public.captenly_facilities
      add constraint captenly_facilities_supply_status_check
      check (supply_status in ('verified_claimed', 'seeded_unclaimed', 'self_listed_pending'));
  end if;
end $$;

-- 4) Ensure captenly_rate_limits exists and expose atomic RPC for PostgREST callers
create table if not exists public.captenly_rate_limits (
  key text primary key,
  hit_count integer not null default 1,
  reset_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.captenly_rate_limits enable row level security;

create or replace function public.captenly_check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_sec integer
)
returns table (
  allowed boolean,
  hit_count integer,
  remaining integer,
  retry_after_sec integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hit integer;
  v_reset timestamptz;
  v_limit integer := greatest(1, coalesce(p_limit, 1));
  v_window integer := greatest(1, coalesce(p_window_sec, 60));
begin
  insert into public.captenly_rate_limits as rl (key, hit_count, reset_at, updated_at)
  values (p_key, 1, now() + make_interval(secs => v_window), now())
  on conflict (key) do update set
    hit_count = case
      when rl.reset_at <= now() then 1
      else rl.hit_count + 1
    end,
    reset_at = case
      when rl.reset_at <= now() then now() + make_interval(secs => v_window)
      else rl.reset_at
    end,
    updated_at = now()
  returning rl.hit_count, rl.reset_at into v_hit, v_reset;

  return query
  select
    (v_hit <= v_limit) as allowed,
    v_hit as hit_count,
    greatest(0, v_limit - v_hit) as remaining,
    greatest(1, ceil(extract(epoch from (v_reset - now())))::integer) as retry_after_sec;
end;
$$;

revoke all on function public.captenly_check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.captenly_check_rate_limit(text, integer, integer) to service_role;

notify pgrst, 'reload schema';
