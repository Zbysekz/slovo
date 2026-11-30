-- Player progress: one row per player and game day. The browser writes it directly with
-- the publishable key, so row level security is the only guard. Each player sees and
-- changes only their own rows.

create table public.progress (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_date  date not null
             constraint progress_game_date_range check (game_date >= date '2026-01-01'),
  guesses    jsonb not null default '[]'::jsonb
             constraint progress_guesses_is_array check (jsonb_typeof(guesses) = 'array')
             constraint progress_guesses_size check (pg_column_size(guesses) < 65536),
  solved_at  timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_date)
);

comment on table public.progress is 'Guesses of one player on one game day (Europe/Prague date).';
comment on column public.progress.guesses is 'JSON array of {w: lemma, r: rank, t: ISO time}, in order of entry.';

alter table public.progress enable row level security;

-- Supabase grants every new table to anon and authenticated by default. Take that back:
-- anon gets nothing, authenticated (anonymous players included) gets plain row access.
revoke all on table public.progress from anon, public;
revoke all on table public.progress from authenticated;
grant select, insert, update, delete on table public.progress to authenticated;

create policy progress_select_own on public.progress
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy progress_insert_own on public.progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy progress_update_own on public.progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy progress_delete_own on public.progress
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- updated_at follows every change.
create function public.progress_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.progress_set_updated_at() from public, anon, authenticated;

create trigger progress_updated_at
  before update on public.progress
  for each row execute function public.progress_set_updated_at();

-- Lets a player delete their own account. The rows go with it (on delete cascade).
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- A free project pauses after 7 days without traffic. The nightly deploy calls this to
-- keep it awake. It reads no data, so anon may call it.
create function public.ping()
returns integer
language sql
stable
set search_path = ''
as $$ select 1 $$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
