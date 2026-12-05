-- Migration 046: free trial is 7 days (was 14 in migration_045).
-- Affects new signups only. Existing trial accounts keep their current expiry.
alter table public.profiles
  alter column subscription_expires_at
  set default (now() + interval '7 days');
