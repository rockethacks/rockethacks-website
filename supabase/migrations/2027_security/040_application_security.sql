-- RocketHacks 2027 Security Hardening
-- Migration 040: application INSERT/UPDATE/DELETE protection, completeness fix,
--                RSVP eligibility, stats view security, applications_open flag
--
-- DO NOT EXECUTE without code review. Rollback: supabase/rollbacks/040_rollback.sql
-- Restrictions: no data deletion, no auth account changes.
--
-- IDEMPOTENCY NOTE:
-- This is a one-time migration, not a safely repeatable script.
-- Every CREATE POLICY is preceded by DROP POLICY IF EXISTS, so running it twice
-- will succeed, but re-running it will also re-seed 'applications_open' = false
-- only on first run (ON CONFLICT DO NOTHING preserves any admin-set value).
-- DO NOT run this in an automated migration loop.
--
-- !! DEPLOYMENT ORDER !!
-- Apply the database migration FIRST, then deploy the frontend.
-- Rationale: the DB protection is active immediately; old frontend callers
-- continue to work because the stats view grants are kept for backward
-- compatibility during the transition window.
--
-- 1. Apply THIS migration.
--      applications_open seeds to FALSE — no new INSERTs are accepted.
--      The 316 existing rows are untouched.
--      Old frontend: stats still readable via direct view SELECT (backward compat).
--      Old frontend: apply/upsert path is blocked (apps closed) — correct behaviour.
-- 2. Deploy the updated frontend (apply page, admin page, checkin API route).
-- 3. Enable Cloudflare Turnstile enforcement in Supabase Auth settings.
-- 4. Run E2E smoke tests:
--      - Closed state blocks new application submissions (UI + raw Supabase client)
--      - Accepted applicant RSVP succeeds when applications are closed
--      - Staff check-in succeeds when applications are closed
--      - Admin reads application_stats via get_application_stats() RPC
--      - Checkin reads stats via get_checkin_stats() RPC
--      - CAPTCHA required on signup / login / magic-link / password-reset
-- 5. Only after all tests pass, open applications:
--      UPDATE public.site_config
--      SET value = 'true'::jsonb, updated_at = now(), updated_by = '<admin-uuid>'
--      WHERE key = 'applications_open';
--
-- DATA SAFETY:
--   This migration modifies triggers, policies, views, and functions only.
--   It does NOT DELETE, UPDATE, or ALTER any existing application records.
--   The 316 existing rows are preserved exactly as they are.

begin;

-- ============================================================
-- 1. APPLICATION OPEN/CLOSE CONFIG TABLE
-- ============================================================

create table if not exists public.site_config (
  key         text        primary key,
  value       jsonb       not null default 'null'::jsonb,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid        references auth.users(id)
);

alter table public.site_config enable row level security;

-- Revoke any default or inherited privileges before granting the minimum required.
-- This prevents PUBLIC (which includes anon) from reading or truncating the table.
revoke all on public.site_config from public;
revoke all on public.site_config from anon;
revoke all on public.site_config from authenticated;

-- Authenticated users may read all config keys.
-- Anon users call is_applications_open() (SECURITY DEFINER) instead — no table access.
drop policy if exists "site_config_read_all"           on public.site_config;
drop policy if exists "site_config_read_authenticated" on public.site_config;
create policy "site_config_read_authenticated"
  on public.site_config for select
  to authenticated
  using (true);

-- Only admins may insert, update, or delete config rows.
drop policy if exists "site_config_admin_write" on public.site_config;
create policy "site_config_admin_write"
  on public.site_config for all
  using (public.is_admin())
  with check (public.is_admin());

-- Grant minimum required privileges explicitly.
-- service_role bypasses RLS; explicit grant is belt-and-suspenders for admin tooling.
grant select                            on public.site_config to authenticated;
grant select, insert, update, delete    on public.site_config to service_role;
-- anon intentionally has no grant — they use the is_applications_open() function.

-- Seed: applications start CLOSED. ON CONFLICT DO NOTHING preserves any
-- admin-set value if this migration is re-run.
insert into public.site_config (key, value, description)
values (
  'applications_open',
  'false'::jsonb,
  'Set to true (JSON boolean) to allow new application INSERTs. RSVP and check-in are always allowed regardless of this flag.'
)
on conflict (key) do nothing;

-- Callable by anon and authenticated.
-- SECURITY DEFINER: runs as the function owner, so it can read site_config
-- even when the caller is anon (who has no SELECT grant on the table).
create or replace function public.is_applications_open()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (select (value)::boolean from site_config where key = 'applications_open'),
    false
  );
$$;

-- PostgreSQL grants EXECUTE to PUBLIC by default for new functions.
-- Supabase also injects default grants for anon/authenticated. Revoke explicitly.
revoke execute on function public.is_applications_open() from public;
revoke execute on function public.is_applications_open() from anon;
grant  execute on function public.is_applications_open() to anon, authenticated;

-- ============================================================
-- 2. INSERT POLICY — add open/close gate
--    DELETE — revoked entirely (see note below)
-- ============================================================

-- INSERT: requires applications_open = true in addition to existing checks.
drop policy if exists "applicants_insert_own" on public.applicants;
create policy "applicants_insert_own"
  on public.applicants for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and not public.is_organizer_or_admin()
    and public.is_applications_open()
  );

-- DELETE is revoked from authenticated entirely.
-- No applicant-facing feature (apply page uses upsert, not delete+reinsert)
-- requires DELETE access. Keeping it — even gated by is_applications_open() —
-- would allow a delete-and-resubmit bypass whenever applications reopen,
-- resetting an admission decision from 'accepted' back to 'pending'.
-- admin_purge_user() is SECURITY DEFINER and bypasses RLS; it is unaffected.
drop policy if exists "applicants_delete_own" on public.applicants;
revoke delete on public.applicants from authenticated;

-- ============================================================
-- 3. INSERT LIMITS TRIGGER
-- Runs BEFORE each INSERT on applicants.
-- Forces server-managed fields to safe values regardless of
-- what the client sent in the Supabase upsert payload.
--
-- Upsert compatibility: when upsert(data, { onConflict: 'user_id' }) finds
-- an existing row (UPDATE path), the INSERT trigger still fires for the
-- attempted INSERT, then the ON CONFLICT DO UPDATE takes over. The trigger-
-- generated id and timestamps are not in the client payload so PostgREST does
-- not include them in the conflict-update SET clause; the existing row's id
-- and submitted_at are preserved. The UPDATE trigger then handles the update.
--
-- Trigger name 'e…' fires before 'trigger_update_application_complete' ('t…')
-- alphabetically, so the completeness trigger sees a clean row.
-- ============================================================

create or replace function public.enforce_applicant_insert_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Admins (seed scripts, emergency inserts) are unrestricted.
  if public.is_admin() then
    return new;
  end if;

  -- Force a server-generated ID regardless of any client-supplied UUID.
  -- Prevents ID squatting; gen_random_uuid() collision probability is negligible.
  new.id := gen_random_uuid();

  -- Server-managed timestamps. The apply page never includes these in the payload,
  -- so there is no conflict with the legitimate upsert flow.
  new.submitted_at := now();
  new.updated_at   := now();

  -- Privilege / status fields: always use safe defaults on first INSERT.
  new.status               := 'pending';
  new.application_complete := false;   -- completeness trigger recalculates this below
  new.checked_in           := false;
  new.checked_in_at        := null;
  new.checked_in_by        := null;
  new.rsvp_attending       := false;

  -- password_setup_completed is a UX-only field (not an authorization boundary).
  -- It tracks whether the user registered with a password vs. magic link.
  -- raw_user_meta_data is user-editable, so it is NOT treated as authoritative here.
  -- We preserve the client-supplied value (set by the apply page from the JWT claim)
  -- and default to false when absent. This field has no privilege implications.
  new.password_setup_completed := coalesce(new.password_setup_completed, false);

  return new;
end;
$$;

drop trigger if exists trg_applicant_insert_limits on public.applicants;
create trigger trg_applicant_insert_limits
  before insert on public.applicants
  for each row execute function public.enforce_applicant_insert_limits();

-- ============================================================
-- 4. FIX check_application_completeness STALE-ROW BUG
-- Original function: SELECT * FROM applicants WHERE id = applicant_id
--   → on BEFORE INSERT the row does not yet exist in the table
--   → SELECT returns NOT FOUND → always returns false
-- Fix: accept the full row record as a parameter.
--
-- FIELD COMPARISON vs. original check_application_completeness():
-- All fields checked here match the original function exactly.
-- No fields have been added or removed.
--
-- FIELD DISCREPANCY RESOLVED:
--   The original function required education_level for completeness, but
--   education_level is a separate optional DB column (string | null) that is
--   never submitted by the apply page's applicationData payload. Including it
--   made application_complete permanently false for all new submissions.
--   education_level has been removed from this function.
--   The apply page submits level_of_study (the MLH required field), which
--   IS checked in this function. education_level may be used for other purposes
--   (e.g. a future profile enrichment flow) but is not part of completeness.
--
-- Note: optional fields (linkedin_url, github_url, etc.) are required for
-- application_complete = true, but do NOT block submission — the INSERT/UPDATE
-- itself succeeds regardless. application_complete is an organizer-review flag.
-- ============================================================

create or replace function public.check_application_completeness_row(r public.applicants)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return (
    -- Required MLH fields (mirrors original check_application_completeness)
    r.first_name           is not null and r.first_name           <> '' and
    r.last_name            is not null and r.last_name            <> '' and
    r.age                  is not null and
    r.phone_number         is not null and r.phone_number         <> '' and
    r.email                is not null and r.email                <> '' and
    r.school               is not null and r.school               <> '' and
    r.level_of_study       is not null and r.level_of_study       <> '' and
    r.country_of_residence is not null and r.country_of_residence <> '' and
    r.mlh_code_of_conduct  = true and
    r.mlh_privacy_policy   = true and
    -- Optional-but-expected fields (mirrors original, minus education_level —
    -- see note above: education_level is never submitted by the apply page)
    r.linkedin_url         is not null and r.linkedin_url         <> '' and
    r.github_url           is not null and r.github_url           <> '' and
    r.portfolio_url        is not null and r.portfolio_url        <> '' and
    r.resume_url           is not null and r.resume_url           <> '' and
    r.dietary_restrictions is not null and
    r.gender               is not null and r.gender               <> '' and
    r.pronouns             is not null and r.pronouns             <> '' and
    r.race_ethnicity       is not null and
    r.tshirt_size          is not null and r.tshirt_size          <> '' and
    r.major                is not null and r.major                <> '' and
    r.first_hackathon      is not null and
    r.address_line1        is not null and r.address_line1        <> '' and
    r.city                 is not null and r.city                 <> '' and
    r.state                is not null and r.state                <> '' and
    r.shipping_country     is not null and r.shipping_country     <> '' and
    r.postal_code          is not null and r.postal_code          <> ''
  );
end;
$$;

revoke execute on function public.check_application_completeness_row(public.applicants) from public;
revoke execute on function public.check_application_completeness_row(public.applicants) from anon;
grant  execute on function public.check_application_completeness_row(public.applicants) to authenticated;

-- Rewrite the trigger function to use the row-based helper.
-- This fixes both INSERT (new row not yet committed to table) and UPDATE paths.
create or replace function public.update_application_complete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.application_complete := public.check_application_completeness_row(new);
  return new;
end;
$$;

drop trigger if exists trigger_update_application_complete on public.applicants;
create trigger trigger_update_application_complete
  before insert or update on public.applicants
  for each row execute function public.update_application_complete();

-- ============================================================
-- 5. UPDATE LIMITS TRIGGER — rewrite (replaces migration 023 version)
-- Changes vs. 023:
--   • id is frozen (cannot be changed by participants)
--   • submitted_at is silently frozen (client cannot back-date)
--   • password_setup_completed: NOT re-derived from auth.users
--     (raw_user_meta_data is user-editable; this field is UX-only,
--     not an authorization boundary — allow client-supplied value)
--   • RSVP eligibility check: IS DISTINCT FROM is NULL-safe
--   • Close gate: when applications_open = false, only rsvp_attending and
--     password_setup_completed may change; everything else raises
--   • Admin and organizer branches are unchanged from 023
-- ============================================================

create or replace function public.enforce_applicant_self_update_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Admins: unrestricted.
  if public.is_admin() then
    return new;
  end if;

  -- Organizers: check-in fields only (unchanged from migration 023).
  if public.is_organizer_or_admin() then
    if new.status   is distinct from old.status
       or new.user_id is distinct from old.user_id
    then
      raise exception 'Organizers may only update check-in fields';
    end if;
    if (to_jsonb(new) - 'checked_in' - 'checked_in_at' - 'checked_in_by' - 'updated_at')
       is distinct from
       (to_jsonb(old) - 'checked_in' - 'checked_in_at' - 'checked_in_by' - 'updated_at')
    then
      raise exception 'Organizers may only update check-in fields';
    end if;
    return new;
  end if;

  -- ── Participant section ──────────────────────────────────────────────────

  -- Freeze hard-privilege columns (raise, do not silently fix).
  if new.id is distinct from old.id then
    raise exception 'Cannot change application id';
  end if;
  if new.status is distinct from old.status then
    raise exception 'Cannot change application status';
  end if;
  if new.checked_in    is distinct from old.checked_in
     or new.checked_in_at is distinct from old.checked_in_at
     or new.checked_in_by is distinct from old.checked_in_by
  then
    raise exception 'Cannot change check-in fields';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'Cannot change application user_id';
  end if;

  -- Silently restore server-managed timestamp — do not let the client back-date.
  new.submitted_at := old.submitted_at;

  -- RSVP eligibility.
  -- IS DISTINCT FROM is NULL-safe: NULL IS DISTINCT FROM 'accepted' → true,
  -- so a null-status applicant cannot RSVP.
  if new.rsvp_attending is distinct from old.rsvp_attending then
    if old.status is distinct from 'accepted' then
      raise exception 'RSVP is only available for accepted applicants';
    end if;
  end if;

  -- Close gate: when applications are closed, only the two exempt columns
  -- (rsvp_attending, password_setup_completed) may change.
  -- Also exclude updated_at, submitted_at (server-managed after the freeze above),
  -- and application_complete (recalculated by the completeness trigger downstream).
  if not public.is_applications_open() then
    if (  to_jsonb(new)
          - 'rsvp_attending' - 'password_setup_completed'
          - 'updated_at' - 'submitted_at' - 'application_complete'
       ) is distinct from
       (  to_jsonb(old)
          - 'rsvp_attending' - 'password_setup_completed'
          - 'updated_at' - 'submitted_at' - 'application_complete'
       )
    then
      raise exception 'Applications are currently closed';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_applicant_self_update_limits on public.applicants;
create trigger trg_applicant_self_update_limits
  before update on public.applicants
  for each row execute function public.enforce_applicant_self_update_limits();

-- ============================================================
-- 6. STATS VIEWS — security_invoker + staff-only wrapper RPCs
--
-- security_invoker = true: the view executes with the CALLER's privileges.
-- Combined with applicants_select_own_or_staff, only staff (who can SELECT
-- all rows) will see meaningful aggregate data.
-- An applicant querying the view directly would see only their own row
-- aggregated — not a secret, but meaningless as a full stat.
--
-- BACKWARD COMPATIBILITY: the existing GRANT SELECT … TO authenticated on
-- these views is preserved during the transition window so the old frontend
-- can still read stats while the new frontend is being deployed.
-- After confirming the new frontend is live and using the RPCs, run:
--   REVOKE SELECT ON public.application_stats FROM authenticated;
--   REVOKE SELECT ON public.checkin_stats     FROM authenticated;
-- (this can be a 041 migration or a one-time Supabase SQL editor run)
-- ============================================================

-- NOTE: the original view filtered by education_level = 'High School' / 'Undergraduate' /
-- 'Graduate'. education_level is never populated by the apply page, so those counts were
-- always 0. The view is corrected here to use level_of_study with the actual values from
-- LEVEL_OF_STUDY_OPTIONS that applicants select in the form.
create or replace view public.application_stats
  with (security_invoker = true) as
select
  status,
  count(*)                                                                  as count,
  count(*) filter (where first_hackathon = true)                            as first_time_hackers,
  count(*) filter (where level_of_study in (
    'Less than Secondary / High School',
    'Secondary / High School'
  ))                                                                        as high_school,
  count(*) filter (where level_of_study in (
    'Undergraduate University (2 year - community college or similar)',
    'Undergraduate University (3+ year)'
  ))                                                                        as undergraduate,
  count(*) filter (where level_of_study = 'Graduate University (Masters, Professional, Doctoral, etc)') as graduate,
  count(*) filter (where application_complete = true)                       as complete_applications,
  count(*) filter (where application_complete = false)                      as incomplete_applications
from public.applicants
group by status;

create or replace view public.checkin_stats
  with (security_invoker = true) as
select
  count(*)                                              as total_accepted,
  count(*) filter (where checked_in = true)             as checked_in_count,
  count(*) filter (where checked_in = false)            as not_checked_in_count,
  round(
    100.0 * count(*) filter (where checked_in = true)
    / nullif(count(*), 0),
    2
  )                                                     as checkin_percentage
from public.applicants
where status = 'accepted';

-- Staff-gated wrapper RPCs. SECURITY DEFINER so they can read all rows through
-- the security_invoker view, but only after the explicit is_organizer_or_admin() check.
create or replace function public.get_application_stats()
returns setof public.application_stats
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if not public.is_organizer_or_admin() then
    raise exception 'Access denied: staff only';
  end if;
  return query select * from public.application_stats;
end;
$$;

create or replace function public.get_checkin_stats()
returns setof public.checkin_stats
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if not public.is_organizer_or_admin() then
    raise exception 'Access denied: staff only';
  end if;
  return query select * from public.checkin_stats;
end;
$$;

-- PostgreSQL grants EXECUTE to PUBLIC by default.
-- Supabase injects additional default grants for anon/authenticated roles.
-- Revoke from both PUBLIC and anon explicitly before granting minimum required.
revoke execute on function public.get_application_stats() from public;
revoke execute on function public.get_application_stats() from anon;
revoke execute on function public.get_checkin_stats()     from public;
revoke execute on function public.get_checkin_stats()     from anon;
grant  execute on function public.get_application_stats() to authenticated;
grant  execute on function public.get_checkin_stats()     to authenticated;

-- ============================================================
-- 7. ORGANIZER_PROFILES ESCALATION AUDIT (findings — no SQL changes required)
-- ============================================================
-- INSERT into organizer_profiles:
--   • No INSERT policy exists for non-admins.
--   • The only INSERT paths are "organizer_profiles_admin_all" (is_admin()) and
--     SECURITY DEFINER RPCs (redeem_organizer_invite, redeem_pending_organizer_invite).
--     Both read the role from the invite record, not from user input.
--   • Invite records are protected by "organizer_invites_admin_only" (is_admin()).
--   • Result: a regular user CANNOT insert into organizer_profiles.
--
-- UPDATE / role escalation:
--   • "organizer_profiles_update_own_limited" WITH CHECK freezes role to its
--     current value (via a correlated subquery).
--   • "enforce_organizer_profile_limits" BEFORE UPDATE trigger also raises if a
--     non-admin changes role, user_id, or email.
--   • Result: role self-escalation is blocked at both RLS and trigger layers.
--
-- Conclusion: no escalation path exists. No schema changes needed.

commit;
