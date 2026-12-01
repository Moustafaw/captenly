-- =============================================================================
-- CAPTENLY — Migration 008: Security Advisor Remediation & Deep JSONB Cleanup
-- Idempotent & non-destructive to user/facility accounts.
--
-- Covers AUD-04 (Supabase Security Advisor Findings):
--   1. Replaces `public.captenly_facilities_public` (`security_invoker = false`)
--      with `with (security_invoker = true)` and revokes direct `anon` and
--      `authenticated` SELECT privileges on the view so Supabase Security Advisor
--      no longer flags `security_definer_view` (all public reads flow through
--      authenticated Next.js server API routes using `service_role`).
--   2. Expands stripped sensitive payload keys in `captenly_facilities_public`
--      (`poolDeskConfig`, `instapayHandle`, `vodafoneCashNumber`).
--   3. Removes overly broad direct `anon` PostgREST SELECT policy on
--      `public.captenly_coaches` so raw coach rows are never directly scraped
--      via PostgREST; server routes (`service_role`) remain unaffected.
--   4. Scrubs residual Google Plus Codes from nested JSONB keys
--      (`sourcePublicNoteAr`, `publicDescriptionAr`, `locations[*].addressAr`)
--      in `public.captenly_facilities`.
-- =============================================================================

begin;

-- 1 & 2. Recreate `public.captenly_facilities_public` with `security_invoker = true`
--        and restrict direct PostgREST `anon` / `authenticated` exposure.
drop view if exists public.captenly_facilities_public;

create view public.captenly_facilities_public
with (security_invoker = true) as
select
  id,
  slug,
  name_ar,
  name_en,
  sport_sector,
  supply_status,
  city,
  district,
  governorate,
  address_ar,
  lat,
  lng,
  rating,
  reviews_count,
  google_place_id,
  facebook_url,
  instagram_url,
  is_featured_tier,
  (
    payload
    - 'ownerMemberCode'
    - 'staffMembers'
    - 'coachRoster'
    - 'whatsappNumber'
    - 'phone'
    - 'poolDeskConfig'
    - 'instapayHandle'
    - 'vodafoneCashNumber'
  ) as sanitized_payload,
  created_at,
  updated_at
from public.captenly_facilities;

revoke all on public.captenly_facilities_public from public;
revoke all on public.captenly_facilities_public from anon;
revoke all on public.captenly_facilities_public from authenticated;
grant select on public.captenly_facilities_public to service_role;

-- 3. Remove public direct-PostgREST SELECT on raw `public.captenly_coaches`
drop policy if exists "captenly_coaches_public_select" on public.captenly_coaches;
revoke select on public.captenly_coaches from anon;

-- 4. Scrub residual Google Plus Codes from nested JSONB fields in `captenly_facilities`
update public.captenly_facilities
set
  payload = (
    with step_loc as (
      select
        case
          when jsonb_typeof(payload->'locations') = 'array' then
            jsonb_set(
              payload,
              '{locations}',
              (
                select coalesce(
                  jsonb_agg(
                    case
                      when jsonb_typeof(loc) = 'object' and loc ? 'addressAr' then
                        jsonb_set(
                          loc,
                          '{addressAr}',
                          to_jsonb(
                            coalesce(
                              nullif(
                                trim(
                                  both ' ،,-•/'
                                  from regexp_replace(
                                    coalesce(loc->>'addressAr', ''),
                                    '[02-9CFGHJMPQRVWX]{4,8}\s*\+\s*[02-9CFGHJMPQRVWX]{2,5}',
                                    '',
                                    'gi'
                                  )
                                ),
                                ''
                              ),
                              coalesce(loc->>'city', city)
                            )
                          ),
                          true
                        )
                      else loc
                    end
                  ),
                  '[]'::jsonb
                )
                from jsonb_array_elements(payload->'locations') as loc
              ),
              true
            )
          else payload
        end as p1
    ),
    step_note as (
      select
        case
          when p1 ? 'sourcePublicNoteAr' then
            jsonb_set(
              p1,
              '{sourcePublicNoteAr}',
              to_jsonb(
                trim(
                  both ' ،,-•/'
                  from regexp_replace(
                    coalesce(p1->>'sourcePublicNoteAr', ''),
                    '[02-9CFGHJMPQRVWX]{4,8}\s*\+\s*[02-9CFGHJMPQRVWX]{2,5}',
                    '',
                    'gi'
                  )
                )
              ),
              true
            )
          else p1
        end as p2
      from step_loc
    )
    select
      case
        when p2 ? 'publicDescriptionAr' then
          jsonb_set(
            p2,
            '{publicDescriptionAr}',
            to_jsonb(
              trim(
                both ' ،,-•/'
                from regexp_replace(
                  coalesce(p2->>'publicDescriptionAr', ''),
                  '[02-9CFGHJMPQRVWX]{4,8}\s*\+\s*[02-9CFGHJMPQRVWX]{2,5}',
                  '',
                  'gi'
                )
              )
            ),
            true
          )
        else p2
      end
    from step_note
  ),
  updated_at = now()
where
  coalesce(payload->>'sourcePublicNoteAr', '') ~* '[02-9CFGHJMPQRVWX]{4,8}\s*\+\s*[02-9CFGHJMPQRVWX]{2,5}'
  or coalesce(payload->>'publicDescriptionAr', '') ~* '[02-9CFGHJMPQRVWX]{4,8}\s*\+\s*[02-9CFGHJMPQRVWX]{2,5}'
  or coalesce((payload->'locations')::text, '') ~* '[02-9CFGHJMPQRVWX]{4,8}\s*\+\s*[02-9CFGHJMPQRVWX]{2,5}';

commit;

notify pgrst, 'reload schema';
