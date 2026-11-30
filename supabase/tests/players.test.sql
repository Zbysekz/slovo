-- Nicknames (public.profiles) and the statistics of all players (game_stats,
-- player_ranking). Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, aud, role, email) values
  ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'b@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'authenticated', 'authenticated', 'c@test.local');

-- Word p1: B solved in 2 guesses (nickname "Béčko"), C solved in 3 (no nickname),
-- A played and has not solved it. Word p2: C solved it, B gave up.
insert into public.profiles (user_id, nickname) values ('22222222-2222-2222-2222-222222222222', 'Béčko');
insert into public.progress (user_id, game, guesses, solved_at, gave_up_at) values
  ('22222222-2222-2222-2222-222222222222', 'p1',
   '[{"w":"vlk","r":5,"t":"t1"},{"w":"pes","r":1,"t":"t2"}]', '2026-12-01T08:00:00Z', null),
  ('33333333-3333-3333-3333-333333333333', 'p1',
   '[{"w":"auto","r":900,"t":"t1"},{"w":"vlk","r":5,"t":"t2"},{"w":"pes","r":1,"t":"t3"}]', '2026-12-01T09:00:00Z', null),
  ('11111111-1111-1111-1111-111111111111', 'p1', '[{"w":"auto","r":900,"t":"t1"}]', null, null),
  ('33333333-3333-3333-3333-333333333333', 'p2', '[{"w":"strom","r":1,"t":"t1"}]', '2026-12-01T10:00:00Z', null),
  ('22222222-2222-2222-2222-222222222222', 'p2', '[{"w":"les","r":40,"t":"t1"}]', null, '2026-12-01T11:00:00Z');

-- Act as player A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select is((select count(*) from public.profiles)::int, 0, 'A does not see the nickname row of B');
select lives_ok($$ insert into public.profiles (nickname) values ('Áčko 1') $$, 'A can set a nickname');
select lives_ok($$ update public.profiles set nickname = 'Áčko_2' $$, 'A can change its nickname');
select throws_ok(
  $$ insert into public.profiles (user_id, nickname) values ('33333333-3333-3333-3333-333333333333', 'Cizí') $$,
  '42501', null, 'A cannot set a nickname for C'
);
select is_empty(
  $$ update public.profiles set nickname = 'Ukradeno' where user_id = '22222222-2222-2222-2222-222222222222' returning 1 $$,
  'A cannot change the nickname of B'
);
select throws_ok($$ update public.profiles set nickname = 'béČKO' $$, '23505', null, 'a nickname is unique, whatever the case');
select throws_ok($$ update public.profiles set nickname = 'ab' $$, '23514', null, 'a nickname has at least 3 characters');
select throws_ok($$ update public.profiles set nickname = ' Áčko' $$, '23514', null, 'a nickname does not start with a space');
select throws_ok($$ update public.profiles set nickname = '<b>x</b>' $$, '23514', null, 'a nickname has no markup');

select is((public.game_stats('p1') ->> 'players')::int, 3, 'game_stats counts every player who played');
select is((public.game_stats('p1') ->> 'solved')::int, 2, 'game_stats counts the players who solved');
select is((public.game_stats('p1') ->> 'averageGuesses')::numeric, 2.5, 'game_stats gives the average of the solvers');
select is(
  public.game_stats('p1') -> 'top',
  '[{"nickname":"Béčko","guesses":2,"place":1,"me":false},{"nickname":"Anonymní hráč","guesses":3,"place":2,"me":false}]'::jsonb,
  'the top list has nicknames and guess counts only, no ids or e-mails'
);
select is(public.game_stats('p1') -> 'me', 'null'::jsonb, 'A has no place before solving');
select is((public.game_stats('p2') ->> 'gaveUp')::int, 1, 'game_stats counts the players who gave up');
select is(
  public.player_ranking() -> 'top',
  '[{"nickname":"Anonymní hráč","solved":2,"place":1,"me":false},{"nickname":"Béčko","solved":1,"place":2,"me":false}]'::jsonb,
  'player_ranking counts solved words; a word given up does not count'
);
select is((public.player_ranking() ->> 'players')::int, 2, 'player_ranking counts the players with a solved word');

-- Act as a visitor without a session.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read nicknames');
select throws_ok($$ select public.game_stats('p1') $$, '42501', null, 'anon cannot call game_stats');

select * from finish();
rollback;
