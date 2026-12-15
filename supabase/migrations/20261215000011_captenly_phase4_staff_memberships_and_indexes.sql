-- =============================================================================
-- CAPTENLY — Phase 4 Staff Memberships Table & Performance Indexes (Q-2)
-- Strictly backwards-compatible and idempotent: safe for staging -> production.
-- =============================================================================

-- 1. Normalized indexed table for facility staff & owner RBAC lookups
create table if not exists public.captenly_facility_staff_memberships (
  facility_id text not null,
  member_code text not null,
  role text not null check (role in ('owner', 'general_staff', 'accounts_manager', 'subscriptions_manager')),
  invitation_status text not null default 'accepted',
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (facility_id, member_code)
);

create index if not exists idx_captenly_staff_memberships_member_active
  on public.captenly_facility_staff_memberships (upper(member_code), is_active, invitation_status);

alter table public.captenly_facility_staff_memberships enable row level security;

-- 2. Non-destructive backfill of existing facility owners and accepted/pending staff members
insert into public.captenly_facility_staff_memberships (facility_id, member_code, role, invitation_status, is_active)
select
  f.id as facility_id,
  upper(trim(f.payload->>'ownerMemberCode')) as member_code,
  'owner' as role,
  'accepted' as invitation_status,
  true as is_active
from public.captenly_facilities f
where nullif(trim(f.payload->>'ownerMemberCode'), '') is not null
on conflict (facility_id, member_code) do nothing;

insert into public.captenly_facility_staff_memberships (facility_id, member_code, role, invitation_status, is_active)
select
  f.id as facility_id,
  upper(trim(st->>'linkedMemberCode')) as member_code,
  case
    when (st->>'role') in ('general_staff', 'accounts_manager', 'subscriptions_manager')
      then (st->>'role')
    else 'general_staff'
  end as role,
  coalesce(nullif(trim(st->>'invitationStatus'), ''), 'accepted') as invitation_status,
  coalesce((st->>'isActive')::boolean, true) as is_active
from public.captenly_facilities f
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(f.payload->'staffMembers') = 'array' then f.payload->'staffMembers'
    else '[]'::jsonb
  end
) as st
where nullif(trim(st->>'linkedMemberCode'), '') is not null
on conflict (facility_id, member_code) do nothing;

-- 3. Catalog sorting & filtering indexes for public-supply and directory queries
create index if not exists idx_captenly_facilities_status_updated
  on public.captenly_facilities (supply_status, updated_at desc);

create index if not exists idx_captenly_coaches_updated
  on public.captenly_coaches (updated_at desc);

create index if not exists idx_captenly_articles_updated
  on public.captenly_articles (updated_at desc);

notify pgrst, 'reload schema';
