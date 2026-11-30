-- Row level security and checks of public.progress. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, aud, role, email) values
  ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'b@test.local');

insert into public.progress (user_id, game, guesses) values
  ('22222222-2222-2222-2222-222222222222', 'p1', '[{"w":"pes","r":1,"t":"2026-12-01T08:00:00Z"}]');

-- Act as player A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select is((select count(*) from public.progress)::int, 0, 'A does not see the rows of B');

select lives_ok(
  $$ insert into public.progress (game, guesses) values ('p1', '[]') $$,
  'A can insert a row; user_id defaults to A'
);
select is((select count(*) from public.progress)::int, 1, 'A sees its own row');

select lives_ok(
  $$ insert into public.progress (user_id, game, guesses)
     values ('11111111-1111-1111-1111-111111111111', 'p1', '[{"w":"vlk","r":3,"t":"x"}]')
     on conflict (user_id, game) do update set guesses = excluded.guesses $$,
  'A can upsert its own row'
);

select throws_ok(
  $$ insert into public.progress (user_id, game) values ('22222222-2222-2222-2222-222222222222', 'p2') $$,
  '42501', null, 'A cannot insert a row for B'
);

select is_empty(
  $$ update public.progress set guesses = '[]' where user_id = '22222222-2222-2222-2222-222222222222' returning 1 $$,
  'A cannot update the rows of B'
);

select is_empty(
  $$ delete from public.progress where user_id = '22222222-2222-2222-2222-222222222222' returning 1 $$,
  'A cannot delete the rows of B'
);

select throws_ok(
  $$ update public.progress set user_id = '22222222-2222-2222-2222-222222222222'
     where user_id = '11111111-1111-1111-1111-111111111111' $$,
  '42501', null, 'A cannot hand its row to B'
);

select throws_ok(
  $$ insert into public.progress (game, guesses) values ('p3', '{"w":"pes"}') $$,
  '23514', null, 'guesses must be a JSON array'
);

select throws_ok(
  $$ insert into public.progress (game) values ('2026-12-01') $$,
  '23514', null, 'a game id is p<n> or w<date>, not a bare date'
);
select lives_ok(
  $$ insert into public.progress (game, gave_up_at) values ('w2026-11-30', now()) $$,
  'A can store a mega word game it gave up'
);

-- Act as a visitor without a session.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok($$ select * from public.progress $$, '42501', null, 'anon cannot read progress');
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'anon cannot call delete_my_account');
select is(public.ping(), 1, 'anon can call ping (the nightly keep-alive)');

-- Player A deletes its account.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select lives_ok($$ select public.delete_my_account() $$, 'A can delete its own account');

reset role;
select is(
  (select count(*) from auth.users where id = '11111111-1111-1111-1111-111111111111')::int, 0,
  'the user A is gone'
);
select is(
  (select count(*) from public.progress where user_id = '11111111-1111-1111-1111-111111111111')::int, 0,
  'the rows of A are gone with it'
);
select is(
  (select count(*) from public.progress where user_id = '22222222-2222-2222-2222-222222222222')::int, 1,
  'the rows of B stay'
);

select * from finish();
rollback;
