-- RocketHacks 2027 Security Hardening — ROLLBACK for 040_application_security.sql
-- Location: supabase/rollbacks/040_rollback.sql
-- Kept OUTSIDE supabase/migrations/ to prevent accidental execution by
-- automated migration tools (supabase db push, supabase migrate up, etc.).
--
-- !! WARNING — READ BEFORE RUNNING !!
--
-- 1. MANUAL REVOCATIONS: This rollback restores the state captured in migration
--    023 (organizer_cutover). If additional manual privilege changes were applied
--    to production outside of these migration files, those changes are NOT
--    restored here and must be re-applied manually after running this rollback.
--
-- 2. STATS VIEW GRANTS: This script re-grants SELECT on application_stats and
--    checkin_stats to 'authenticated'. If production had these grants revoked
--    manually before migration 040 was applied, this rollback will re-grant them.
--    Verify after rollback if that matters.
--    NOTE: security_invoker = true is PRESERVED during this rollback (see note 6).
--
-- 3. COMPLETENESS BUG: Restoring update_application_complete to the pre-040 version
--    re-introduces the stale-row bug (application_complete always false on INSERT).
--
-- 4. SITE_CONFIG TABLE: The table and all its rows are DROPPED. Any config keys
--    added after 040 was applied (not just 'applications_open') will be permanently
--    lost. Export them first if needed.
--
-- 5. OPEN APPLICATIONS / DELETE RESTORED: After running this rollback,
--    the applicants_insert_own policy no longer checks is_applications_open().
--    Applications become unconditionally open to any authenticated non-staff user.
--    DELETE privilege is re-granted to 'authenticated' and applicants_delete_own
--    is recreated without an open/close gate, restoring the pre-040 state.
--    Close via other means if the event is not accepting applications.
--
-- 6. SECURITY_INVOKER ON VIEWS: security_invoker = true is intentionally kept on
--    both stats views during this rollback. Rolling it back would cause the views
--    to run with the view owner's (superuser) privileges, bypassing RLS entirely —
--    a net security regression. The only thing reverted for the views is the grant
--    of direct SELECT access to 'authenticated' (restoring pre-040 access level)
--    and the removal of the wrapper RPCs.

begin;

-- ============================================================
-- Reverse: stats wrapper RPCs
-- Keep security_invoker = true on the views (see note 6 above).
-- Only remove the RPCs and restore direct SELECT grant.
-- ============================================================

drop function if exists public.get_application_stats();
drop function if exists public.get_checkin_stats();

-- WARNING (see note 2 above): this re-grants access that 040 inherited from
-- add_organizer_and_checkin_features.sql. Verify if production had these revoked.
-- security_invoker = true is kept — do NOT recreate the views without it.
-- The view body is NOT restored to the original broken form: the stats columns
-- (high_school, undergraduate, graduate) now correctly use level_of_study instead
-- of the never-populated education_level column. This correction is kept during
-- rollback because reverting it would make those counts permanently 0 again.
grant select on public.application_stats to authenticated;
grant select on public.checkin_stats     to authenticated;

-- ============================================================
-- Reverse: enforce_applicant_self_update_limits
-- Restores the migration 023 body:
--   no id freeze, no RSVP check, no close gate, no submitted_at freeze.
-- ============================================================

create or replace function public.enforce_applicant_self_update_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return new;
  end if;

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

  return new;
end;
$$;

drop trigger if exists trg_applicant_self_update_limits on public.applicants;
create trigger trg_applicant_self_update_limits
  before update on public.applicants
  for each row execute function public.enforce_applicant_self_update_limits();

-- ============================================================
-- Reverse: completeness bug fix
-- WARNING (see note 3 above): restores the stale-row bug.
-- ============================================================

drop function if exists public.check_application_completeness_row(public.applicants);

create or replace function public.update_application_complete()
returns trigger
language plpgsql
as $$
begin
  new.application_complete := check_application_completeness(new.id);
  return new;
end;
$$;

drop trigger if exists trigger_update_application_complete on public.applicants;
create trigger trigger_update_application_complete
  before insert or update on public.applicants
  for each row execute function public.update_application_complete();

-- ============================================================
-- Reverse: INSERT limits trigger
-- ============================================================

drop trigger if exists trg_applicant_insert_limits on public.applicants;
drop function if exists public.enforce_applicant_insert_limits();

-- ============================================================
-- Reverse: INSERT policy (remove open/close gate)
-- Reverse: DELETE revoke — re-grant and recreate pre-040 policy
-- WARNING (see note 5 above): applications become unconditionally open after this.
-- ============================================================

drop policy if exists "applicants_insert_own" on public.applicants;
create policy "applicants_insert_own"
  on public.applicants for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and not public.is_organizer_or_admin()
  );

-- Migration 040 revoked DELETE from authenticated entirely.
-- Restore the privilege and the pre-040 policy (no open/close gate).
grant delete on public.applicants to authenticated;

drop policy if exists "applicants_delete_own" on public.applicants;
create policy "applicants_delete_own"
  on public.applicants for delete
  to authenticated
  using (
    auth.uid() = user_id
    and not public.is_organizer_or_admin()
  );

-- ============================================================
-- Reverse: applications_open flag and site_config table
-- WARNING (see note 4 above): the entire table and all its rows are dropped.
-- ============================================================

drop function if exists public.is_applications_open();

drop policy if exists "site_config_admin_write"        on public.site_config;
drop policy if exists "site_config_read_authenticated" on public.site_config;
drop policy if exists "site_config_read_all"           on public.site_config;

revoke all on public.site_config from public;
revoke all on public.site_config from anon;
revoke all on public.site_config from authenticated;
revoke all on public.site_config from service_role;

-- WARNING: drops all rows including 'applications_open' and any others added after 040.
drop table if exists public.site_config;

commit;
