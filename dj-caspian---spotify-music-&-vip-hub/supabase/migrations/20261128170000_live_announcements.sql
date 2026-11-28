-- DJ Caspian live announcements. Additive migration; does not modify existing catalog or release tables.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 2 and 120),
  body text not null check (char_length(trim(body)) between 2 and 3000),
  target text not null default 'all' check (target in ('all','web','android')),
  severity text not null default 'info' check (severity in ('info','success','warning','urgent')),
  is_published boolean not null default false,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint announcements_expiry_after_start check (expires_at is null or expires_at > starts_at)
);
create index if not exists announcements_active_idx
  on public.announcements (is_published, starts_at desc, expires_at);
alter table public.announcements enable row level security;
drop policy if exists "Public can read active announcements" on public.announcements;
create policy "Public can read active announcements"
  on public.announcements for select to anon, authenticated
  using (is_published = true and starts_at <= now() and (expires_at is null or expires_at > now()));
drop policy if exists "Admins manage announcements" on public.announcements;
create policy "Admins manage announcements"
  on public.announcements for all to authenticated
  using (exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'admin'))
  with check (exists (select 1 from public.user_roles ur where ur.user_id = (select auth.uid()) and ur.role = 'admin'));
grant select on public.announcements to anon, authenticated;
grant insert, update, delete on public.announcements to authenticated;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'announcements'
  ) then
    alter publication supabase_realtime add table public.announcements;
  end if;
end $$;
