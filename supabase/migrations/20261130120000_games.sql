-- Data format 2: progress per game instead of per day, nicknames, and the statistics of
-- all players. See docs/DATA-FORMAT.md.
--
-- The first version keyed progress by date. No player data existed when this ran, so
-- the table is dropped and made again with the new key.

drop table public.progress;

create table public.progress (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game       text not null
             constraint progress_game_id check (game ~ '^(p[1-9][0-9]{0,5}|w[0-9]{4}-[0-9]{2}-[0-9]{2})$'),
  guesses    jsonb not null default '[]'::jsonb
             constraint progress_guesses_is_array check (jsonb_typeof(guesses) = 'array')
             constraint progress_guesses_size check (pg_column_size(guesses) < 65536),
  solved_at  timestamptz,
  gave_up_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, game)
);

comment on table public.progress is 'Guesses of one player in one game (p<n> word or w<monday> mega word).';
comment on column public.progress.guesses is 'JSON array of {w: base word, r: rank, t: ISO time}, in order of entry.';

alter table public.progress enable row level security;

-- Supabase grants every new table to anon and authenticated by default. Take that back.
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

create trigger progress_updated_at
  before update on public.progress
  for each row execute function public.progress_set_updated_at();

-- Nicknames. Other players see only the nickname, never the e-mail or the user id.

create table public.profiles (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nickname   text not null
             constraint profiles_nickname_format
             check (nickname ~ '^[0-9A-Za-záčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ_.-][0-9A-Za-záčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ _.-]{1,18}[0-9A-Za-záčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ_.-]$'),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Public nickname of a player. Shown in the statistics of all players.';

-- Two players cannot share a nickname, whatever the case of the letters.
create unique index profiles_nickname_unique on public.profiles (lower(nickname));

alter table public.profiles enable row level security;

revoke all on table public.profiles from anon, public;
revoke all on table public.profiles from authenticated;
grant select, insert, update, delete on table public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy profiles_delete_own on public.profiles
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.progress_set_updated_at();

-- Statistics of one game over all players.
--
-- It runs as the owner, so it can read every row, but it returns only totals and, for
-- the top 10, the nickname and the number of guesses. The result never holds a guessed
-- word, a user id or an e-mail.
--
-- The number of guesses is counted up to the first guess with rank 1. The browser
-- computes the ranks, so a player can fake a result; the statistics are for fun.
create function public.game_stats(p_game text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with played as (
    select
      p.user_id,
      p.solved_at,
      p.gave_up_at,
      (
        select min(e.i)
        from jsonb_array_elements(p.guesses) with ordinality as e (g, i)
        where jsonb_typeof(e.g) = 'object' and e.g ->> 'r' = '1'
      )::int as win_at
    from public.progress p
    where p.game = p_game and (jsonb_array_length(p.guesses) > 0 or p.gave_up_at is not null)
  ),
  solved as (
    select user_id, win_at as guesses, solved_at, rank() over (order by win_at) as place
    from played
    where win_at is not null and gave_up_at is null
  ),
  top as (
    select
      coalesce(pr.nickname, 'Anonymní hráč') as nickname,
      s.guesses,
      s.place,
      s.user_id = (select auth.uid()) as me
    from solved s
    left join public.profiles pr on pr.user_id = s.user_id
    order by s.guesses, s.solved_at nulls last
    limit 10
  )
  select jsonb_build_object(
    'game', p_game,
    'players', (select count(*) from played),
    'solved', (select count(*) from solved),
    'gaveUp', (select count(*) from played where gave_up_at is not null),
    'averageGuesses', (select round(avg(guesses), 1) from solved),
    'buckets', jsonb_build_array(
      (select count(*) from solved where guesses <= 10),
      (select count(*) from solved where guesses between 11 and 25),
      (select count(*) from solved where guesses between 26 and 50),
      (select count(*) from solved where guesses between 51 and 100),
      (select count(*) from solved where guesses > 100)
    ),
    'top', coalesce(
      (select jsonb_agg(jsonb_build_object('nickname', nickname, 'guesses', guesses, 'place', place, 'me', me)
                        order by guesses, place)
       from top),
      '[]'::jsonb
    ),
    'me', (
      select jsonb_build_object('guesses', guesses, 'place', place)
      from solved
      where user_id = (select auth.uid())
    )
  );
$$;

-- Words (p… games) solved per player, over all time. Same rules as game_stats.
create function public.player_ranking()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with counts as (
    select p.user_id, count(*)::int as solved
    from public.progress p
    where p.game like 'p%' and p.solved_at is not null and p.gave_up_at is null
    group by p.user_id
  ),
  ranked as (
    select user_id, solved, rank() over (order by solved desc) as place
    from counts
  ),
  top as (
    select
      coalesce(pr.nickname, 'Anonymní hráč') as nickname,
      r.solved,
      r.place,
      r.user_id = (select auth.uid()) as me
    from ranked r
    left join public.profiles pr on pr.user_id = r.user_id
    order by r.place, pr.nickname nulls last
    limit 10
  )
  select jsonb_build_object(
    'players', (select count(*) from counts),
    'top', coalesce(
      (select jsonb_agg(jsonb_build_object('nickname', nickname, 'solved', solved, 'place', place, 'me', me)
                        order by place, nickname)
       from top),
      '[]'::jsonb
    ),
    'me', (
      select jsonb_build_object('solved', solved, 'place', place)
      from ranked
      where user_id = (select auth.uid())
    )
  );
$$;

revoke all on function public.game_stats(text) from public, anon;
grant execute on function public.game_stats(text) to authenticated;
revoke all on function public.player_ranking() from public, anon;
grant execute on function public.player_ranking() to authenticated;
