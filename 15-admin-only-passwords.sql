-- Run this once in Supabase: SQL Editor > New query > paste > Run.
-- Only the real administrator can read stored passwords (the principal can no longer see them).
drop policy if exists lbps_pwv_read on public.password_vault;
create policy lbps_pwv_read on public.password_vault for select to authenticated
  using (public.app_real_role() = 'admin');
