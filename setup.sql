-- =====================================================================
-- SafeTrase FM: one-paste setup for a NEW Supabase project.
-- Supabase dashboard > SQL Editor > New query > paste all of this > Run.
-- Creates tables, privacy rules (Row Level Security), the voice-notes
-- storage bucket, realtime, and demo tips/alert. Safe to run again.
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- profiles (a name for every account) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Someone',
  created_at timestamptz not null default now()
);
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Guest'))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- core tables ----------
create table if not exists public.circles (
  id uuid primary key default gen_random_uuid(),
  listener_id uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  settings jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create unique index if not exists circles_one_per_listener on public.circles(listener_id);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  relationship text default '',
  role text not null default 'member' check (role in ('member','carer')),
  status text not null default 'pending' check (status in ('pending','active','removed')),
  perms jsonb not null default '{"seeCheckin":true,"dailySummary":false,"seeShared":true,"ask":true,"answerFor":false}',
  answer_routing text not null default 'back' check (answer_routing in ('back','diary','both')),
  created_at timestamptz not null default now(),
  unique (circle_id, user_id)
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  from_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('voice','text')),
  text text,
  audio_path text,
  duration_ms int default 0,
  play_on date,
  pool boolean not null default false,
  played_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  from_id uuid not null references auth.users(id) on delete cascade,
  text text not null,
  schedule jsonb not null default '{"type":"daily"}',
  active boolean not null default true,
  muted boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  date date not null,
  at timestamptz not null default now(),
  by text not null default 'self',
  carer_id uuid references auth.users(id),
  unique (circle_id, date)
);

create table if not exists public.checkin_summaries (
  circle_id uuid not null references public.circles(id) on delete cascade,
  date date not null,
  word text not null,
  primary key (circle_id, date)
);

create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  question_id uuid references public.questions(id) on delete set null,
  question_text text,
  to_id uuid not null references auth.users(id) on delete cascade,
  answer text not null check (answer in ('yes','no','unsure')),
  note text default '',
  date date not null,
  at timestamptz not null default now()
);

create table if not exists public.diary (
  owner_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  entry jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (owner_id, date)
);

create table if not exists public.carer_notes (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  carer_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  mood text,
  text text,
  created_at timestamptz not null default now()
);

create table if not exists public.shared_items (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  text text not null,
  visible_to uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.tips (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  text text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  place text,
  source text not null,
  body text,
  active boolean not null default true,
  is_demo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  calls int not null default 0,
  primary key (user_id, day)
);

-- ---------- helper functions (used by the privacy rules) ----------
create or replace function public.is_listener(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from circles where id = cid and listener_id = auth.uid())
$$;
create or replace function public.is_active_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where circle_id = cid and user_id = auth.uid() and status = 'active')
$$;
create or replace function public.member_perm(cid uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (perms->>perm)::boolean from members
                   where circle_id = cid and user_id = auth.uid() and status = 'active'), false)
$$;
create or replace function public.in_circle(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_listener(cid) or exists (select 1 from members where circle_id = cid and user_id = auth.uid() and status in ('pending','active'))
$$;
create or replace function public.shares_circle(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from circles c
    where (c.listener_id = auth.uid() or exists (select 1 from members m where m.circle_id = c.id and m.user_id = auth.uid() and m.status <> 'removed'))
      and (c.listener_id = other or exists (select 1 from members m2 where m2.circle_id = c.id and m2.user_id = other and m2.status <> 'removed'))
  )
$$;

-- Joining by invite code (the only way to become a member; always starts as 'pending')
create or replace function public.join_circle(p_code text, p_label text, p_relationship text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from circles where upper(invite_code) = upper(trim(p_code));
  if not found then raise exception 'no circle for that code'; end if;
  if c.listener_id = auth.uid() then raise exception 'This is your own circle'; end if;
  insert into members (circle_id, user_id, label, relationship, status)
  values (c.id, auth.uid(), coalesce(nullif(trim(p_label), ''), 'Friend'), coalesce(p_relationship, ''), 'pending')
  on conflict (circle_id, user_id) do update
    set status = case when members.status = 'removed' then 'pending' else members.status end,
        label = excluded.label, relationship = excluded.relationship;
  return c.id;
end $$;
grant execute on function public.join_circle(text, text, text) to authenticated;

-- ---------- Row Level Security (real privacy, enforced by the database) ----------
alter table public.profiles enable row level security;
alter table public.circles enable row level security;
alter table public.members enable row level security;
alter table public.notes enable row level security;
alter table public.questions enable row level security;
alter table public.checkins enable row level security;
alter table public.checkin_summaries enable row level security;
alter table public.answers enable row level security;
alter table public.diary enable row level security;
alter table public.carer_notes enable row level security;
alter table public.shared_items enable row level security;
alter table public.tips enable row level security;
alter table public.alerts enable row level security;
alter table public.ai_usage enable row level security;   -- no policies: only the server function can use it

-- profiles: you see people you share a circle with
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated using (public.shares_circle(id));
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update to authenticated using (id = auth.uid());

-- circles: the listener owns it; members (pending or active) can see it
drop policy if exists "circles read" on public.circles;
create policy "circles read" on public.circles for select to authenticated using (public.in_circle(id));
drop policy if exists "circles create own" on public.circles;
create policy "circles create own" on public.circles for insert to authenticated with check (listener_id = auth.uid());
drop policy if exists "circles listener update" on public.circles;
create policy "circles listener update" on public.circles for update to authenticated using (listener_id = auth.uid());
drop policy if exists "circles listener delete" on public.circles;
create policy "circles listener delete" on public.circles for delete to authenticated using (listener_id = auth.uid());

-- members: only the listener approves people and changes permissions
drop policy if exists "members read" on public.members;
create policy "members read" on public.members for select to authenticated
  using (public.is_listener(circle_id) or user_id = auth.uid() or public.is_active_member(circle_id));
drop policy if exists "members listener update" on public.members;
create policy "members listener update" on public.members for update to authenticated using (public.is_listener(circle_id));
drop policy if exists "members leave or remove" on public.members;
create policy "members leave or remove" on public.members for delete to authenticated using (public.is_listener(circle_id) or user_id = auth.uid());

-- notes: the listener and the author only
drop policy if exists "notes read" on public.notes;
create policy "notes read" on public.notes for select to authenticated using (public.is_listener(circle_id) or from_id = auth.uid());
drop policy if exists "notes write" on public.notes;
create policy "notes write" on public.notes for insert to authenticated
  with check (from_id = auth.uid() and (public.is_active_member(circle_id) or public.is_listener(circle_id)));
drop policy if exists "notes update" on public.notes;
create policy "notes update" on public.notes for update to authenticated using (public.is_listener(circle_id) or from_id = auth.uid());
drop policy if exists "notes delete" on public.notes;
create policy "notes delete" on public.notes for delete to authenticated using (public.is_listener(circle_id) or from_id = auth.uid());

-- questions: the listener and the asker only; asking needs the 'ask' permission
drop policy if exists "questions read" on public.questions;
create policy "questions read" on public.questions for select to authenticated using (public.is_listener(circle_id) or from_id = auth.uid());
drop policy if exists "questions write" on public.questions;
create policy "questions write" on public.questions for insert to authenticated with check (from_id = auth.uid() and public.member_perm(circle_id, 'ask'));
drop policy if exists "questions update" on public.questions;
create policy "questions update" on public.questions for update to authenticated using (public.is_listener(circle_id) or from_id = auth.uid());
drop policy if exists "questions delete" on public.questions;
create policy "questions delete" on public.questions for delete to authenticated using (from_id = auth.uid());

-- check-ins: visible to members allowed to see them; written by the listener or a carer
drop policy if exists "checkins read" on public.checkins;
create policy "checkins read" on public.checkins for select to authenticated
  using (public.is_listener(circle_id) or public.member_perm(circle_id, 'seeCheckin') or public.member_perm(circle_id, 'answerFor'));
drop policy if exists "checkins write" on public.checkins;
create policy "checkins write" on public.checkins for insert to authenticated with check (public.is_listener(circle_id) or public.member_perm(circle_id, 'answerFor'));
drop policy if exists "checkins update" on public.checkins;
create policy "checkins update" on public.checkins for update to authenticated using (public.is_listener(circle_id) or public.member_perm(circle_id, 'answerFor'));

-- one-word summaries: only members with the 'dailySummary' permission
drop policy if exists "summaries read" on public.checkin_summaries;
create policy "summaries read" on public.checkin_summaries for select to authenticated using (public.is_listener(circle_id) or public.member_perm(circle_id, 'dailySummary'));
drop policy if exists "summaries write" on public.checkin_summaries;
create policy "summaries write" on public.checkin_summaries for insert to authenticated with check (public.is_listener(circle_id) or public.member_perm(circle_id, 'answerFor'));
drop policy if exists "summaries update" on public.checkin_summaries;
create policy "summaries update" on public.checkin_summaries for update to authenticated using (public.is_listener(circle_id) or public.member_perm(circle_id, 'answerFor'));

-- answers: only the person who asked (and the listener)
drop policy if exists "answers read" on public.answers;
create policy "answers read" on public.answers for select to authenticated using (public.is_listener(circle_id) or to_id = auth.uid());
drop policy if exists "answers write" on public.answers;
create policy "answers write" on public.answers for insert to authenticated with check (public.is_listener(circle_id) or public.member_perm(circle_id, 'answerFor'));

-- diary: the owner only. Not even carers can read it.
drop policy if exists "diary owner only" on public.diary;
create policy "diary owner only" on public.diary for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- carer notes: the carer who wrote them and the listener
drop policy if exists "carer notes read" on public.carer_notes;
create policy "carer notes read" on public.carer_notes for select to authenticated using (public.is_listener(circle_id) or carer_id = auth.uid());
drop policy if exists "carer notes write" on public.carer_notes;
create policy "carer notes write" on public.carer_notes for insert to authenticated with check (carer_id = auth.uid() and public.member_perm(circle_id, 'answerFor'));

-- shared items: the owner and exactly the people they picked
drop policy if exists "shared read" on public.shared_items;
create policy "shared read" on public.shared_items for select to authenticated
  using (owner_id = auth.uid() or (auth.uid() = any (visible_to) and public.member_perm(circle_id, 'seeShared')));
drop policy if exists "shared write" on public.shared_items;
create policy "shared write" on public.shared_items for insert to authenticated with check (owner_id = auth.uid() and public.is_listener(circle_id));
drop policy if exists "shared delete" on public.shared_items;
create policy "shared delete" on public.shared_items for delete to authenticated using (owner_id = auth.uid());

-- tips: approved ones for everyone; new ones wait for approval (approve in the Table Editor)
drop policy if exists "tips read" on public.tips;
create policy "tips read" on public.tips for select to authenticated using (status = 'approved' or created_by = auth.uid());
drop policy if exists "tips submit" on public.tips;
create policy "tips submit" on public.tips for insert to authenticated with check (created_by = auth.uid() and status = 'pending');

-- alerts: read-only for everyone signed in (edit in the Table Editor)
drop policy if exists "alerts read" on public.alerts;
create policy "alerts read" on public.alerts for select to authenticated using (true);

-- ---------- storage for voice notes (private bucket) ----------
insert into storage.buckets (id, name, public) values ('voice-notes', 'voice-notes', false) on conflict (id) do nothing;
drop policy if exists "voice notes upload" on storage.objects;
create policy "voice notes upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice-notes' and (public.is_active_member(((storage.foldername(name))[1])::uuid) or public.is_listener(((storage.foldername(name))[1])::uuid)));
drop policy if exists "voice notes read" on storage.objects;
create policy "voice notes read" on storage.objects for select to authenticated
  using (bucket_id = 'voice-notes' and (public.is_listener(((storage.foldername(name))[1])::uuid)
         or exists (select 1 from public.notes n where n.audio_path = storage.objects.name and n.from_id = auth.uid())));
drop policy if exists "voice notes delete" on storage.objects;
create policy "voice notes delete" on storage.objects for delete to authenticated
  using (bucket_id = 'voice-notes' and (public.is_listener(((storage.foldername(name))[1])::uuid)
         or exists (select 1 from public.notes n where n.audio_path = storage.objects.name and n.from_id = auth.uid())));

-- ---------- realtime (the live "checked in" buzz) ----------
do $$
declare t text;
begin
  foreach t in array array['checkins','answers','members','notes','shared_items','circles'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then null;
    end;
  end loop;
end $$;

-- ---------- demo content (fictional) ----------
insert into public.tips (first_name, text, status)
select * from (values
  ('Priyanka', 'I keep a spare mask and hand gel in every bag, so I never have to think about it on the way out.', 'approved'),
  ('Tom', 'On rough days I set one tiny goal, like sitting in the sun for five minutes. Ticking it off really helps.', 'approved')) v(a, b, c)
where not exists (select 1 from public.tips);
insert into public.alerts (title, place, source, body, active, is_demo)
select 'Illustrative alert near one of your saved places', 'your clinic', 'Example Health Department (DEMO)', 'This is a demonstration alert, not a real health notice.', true, true
where not exists (select 1 from public.alerts);

-- =====================================================================
-- LIVE DEMO: judges scan the QR, join Sarah's circle, record a message.
-- The stage laptop reads them with a private stage key (first stage to
-- connect claims it). Judges only ever see their own rows.
-- =====================================================================
create table if not exists public.demo_drops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  relation text not null default 'Friend' check (char_length(relation) <= 30),
  status text not null default 'joining' check (status in ('joining','sent','approved','declined')),
  kind text not null default 'message' check (kind in ('message','question','goodluck')),
  transcript text not null default '' check (char_length(transcript) <= 800),
  title text not null default '' check (char_length(title) <= 80),
  play_on date,
  audio_b64 text check (audio_b64 is null or char_length(audio_b64) <= 900000),
  mime text not null default 'audio/webm' check (char_length(mime) <= 60),
  duration_ms int not null default 0,
  answer text check (answer in ('yes','no','unsure')),
  heard_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists demo_drops_updated on public.demo_drops(updated_at);
create table if not exists public.demo_stage (
  id int primary key default 1 check (id = 1),
  key_hash text not null,
  show_day date,
  updated_at timestamptz not null default now()
);
alter table public.demo_stage add column if not exists last_seen timestamptz not null default now();
alter table public.demo_drops enable row level security;
alter table public.demo_stage enable row level security;   -- no policies: only the functions below touch it

-- judges see and edit only their own rows; approval, answers and "heard" are stage-only
create or replace function public.demo_drops_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.demo_drops where user_id = new.user_id) >= 6 then raise exception 'That is plenty of messages for Sarah, thank you!'; end if;
    if new.status not in ('joining','sent') then new.status := 'joining'; end if;
    new.answer := null; new.heard_at := null;
  elsif coalesce(current_setting('fm.stage', true), '') <> 'on' then
    if new.status in ('approved','declined') and new.status is distinct from old.status then new.status := old.status; end if;
    if old.status in ('approved','declined') and new.status in ('joining','sent') then new.status := old.status; end if;
    new.answer := old.answer; new.heard_at := old.heard_at; new.user_id := old.user_id;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists demo_drops_guard on public.demo_drops;
create trigger demo_drops_guard before insert or update on public.demo_drops for each row execute function public.demo_drops_guard();

drop policy if exists "drops own read" on public.demo_drops;
create policy "drops own read" on public.demo_drops for select to authenticated using (user_id = auth.uid());
drop policy if exists "drops own insert" on public.demo_drops;
create policy "drops own insert" on public.demo_drops for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "drops own update" on public.demo_drops;
create policy "drops own update" on public.demo_drops for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.stage_ok(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from demo_stage where key_hash = md5(coalesce(p_key, '')))
$$;
create or replace function public.stage_claim(p_key text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if char_length(coalesce(p_key, '')) < 16 then return false; end if;
  -- a stage that has been closed for 90 seconds hands over automatically
  delete from demo_stage where key_hash <> md5(p_key) and last_seen < now() - interval '90 seconds';
  insert into demo_stage (id, key_hash, last_seen) values (1, md5(p_key), now()) on conflict (id) do nothing;
  update demo_stage set last_seen = now() where key_hash = md5(p_key);
  return public.stage_ok(p_key);
end $$;
create or replace function public.stage_drops(p_key text, p_since timestamptz)
returns table (id uuid, user_id uuid, name text, relation text, status text, kind text, transcript text, title text, play_on date, mime text, duration_ms int, answer text, heard_at timestamptz, created_at timestamptz, updated_at timestamptz, has_audio boolean)
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.stage_ok(p_key) then raise exception 'not the stage'; end if;
  update demo_stage set last_seen = now() where demo_stage.id = 1;
  return query select d.id, d.user_id, d.name, d.relation, d.status, d.kind, d.transcript, d.title, d.play_on, d.mime, d.duration_ms, d.answer, d.heard_at, d.created_at, d.updated_at, d.audio_b64 is not null
    from demo_drops d where d.updated_at > coalesce(p_since, 'epoch'::timestamptz) order by d.updated_at limit 200;
end $$;
create or replace function public.stage_audio(p_key text, p_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.stage_ok(p_key) then raise exception 'not the stage'; end if;
  return (select audio_b64 from demo_drops where id = p_id);
end $$;
create or replace function public.stage_set(p_key text, p_id uuid, p_status text default null, p_answer text default null, p_heard boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.stage_ok(p_key) then raise exception 'not the stage'; end if;
  perform set_config('fm.stage', 'on', true);
  update demo_drops set status = coalesce(p_status, status), answer = coalesce(p_answer, answer), heard_at = case when p_heard then now() else heard_at end where id = p_id;
end $$;
create or replace function public.stage_person(p_key text, p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.stage_ok(p_key) then raise exception 'not the stage'; end if;
  if p_status not in ('approved','declined') then raise exception 'bad status'; end if;
  perform set_config('fm.stage', 'on', true);
  update demo_drops set status = p_status where user_id = p_user and status <> p_status;
end $$;
create or replace function public.stage_set_day(p_key text, p_day date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.stage_ok(p_key) then raise exception 'not the stage'; end if;
  update demo_stage set show_day = p_day, updated_at = now() where id = 1;
end $$;
create or replace function public.stage_clear(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.stage_ok(p_key) then raise exception 'not the stage'; end if;
  delete from demo_drops where true;
end $$;
create or replace function public.demo_show_day() returns date
language sql stable security definer set search_path = public as $$ select show_day from demo_stage where id = 1 $$;
revoke all on function public.stage_claim(text), public.stage_drops(text, timestamptz), public.stage_audio(text, uuid), public.stage_set(text, uuid, text, text, boolean), public.stage_person(text, uuid, text), public.stage_set_day(text, date), public.stage_clear(text) from public;
grant execute on function public.stage_claim(text), public.stage_drops(text, timestamptz), public.stage_audio(text, uuid), public.stage_set(text, uuid, text, text, boolean), public.stage_person(text, uuid, text), public.stage_set_day(text, date), public.stage_clear(text), public.demo_show_day() to anon, authenticated;
-- The stage moves to another laptop by itself 90 seconds after the old one closes.
-- To move it at once: run  delete from public.demo_stage;  in the SQL editor.

-- =====================================================================
-- COMMUNITY: listeners share short videos, voice notes and words.
-- Everyone can read live posts; you post, react and delete as yourself.
-- Medical-advice words are held for a check; 2 reports hide a post.
-- =====================================================================
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  tag text not null default '' check (char_length(tag) <= 40),
  room text not null default 'general' check (room in ('general','chemo','transplant','carers','goodnews')),
  kind text not null check (kind in ('text','voice','video')),
  body text not null default '' check (char_length(body) <= 500),
  media_path text check (media_path is null or char_length(media_path) <= 200),
  mime text not null default '' check (char_length(mime) <= 60),
  duration_ms int not null default 0,
  status text not null default 'live' check (status in ('live','held','removed')),
  created_at timestamptz not null default now()
);
create index if not exists community_posts_created on public.community_posts(created_at desc);
create table if not exists public.community_reactions (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('love','metoo','strong')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, kind)
);
create table if not exists public.community_reports (
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.community_posts enable row level security;
alter table public.community_reactions enable row level security;
alter table public.community_reports enable row level security;

create or replace function public.community_guard() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.community_posts where user_id = new.user_id and created_at > now() - interval '1 day') >= 12 then raise exception 'That is a lot of posts today. Take a breather!'; end if;
  new.status := case when new.body ~* '(dose|dosage|stop taking|cure[sd]? |miracle|diagnos|prescri)' then 'held' else 'live' end;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists community_guard on public.community_posts;
create trigger community_guard before insert on public.community_posts for each row execute function public.community_guard();

create or replace function public.community_report_check() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from community_reports where post_id = new.post_id) >= 2 then update community_posts set status = 'held' where id = new.post_id and status = 'live'; end if;
  return new;
end $$;
drop trigger if exists community_report_check on public.community_reports;
create trigger community_report_check after insert on public.community_reports for each row execute function public.community_report_check();

drop policy if exists "community read" on public.community_posts;
create policy "community read" on public.community_posts for select to anon, authenticated using (status = 'live' or user_id = auth.uid());
drop policy if exists "community post" on public.community_posts;
create policy "community post" on public.community_posts for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "community delete own" on public.community_posts;
create policy "community delete own" on public.community_posts for delete to authenticated using (user_id = auth.uid());
drop policy if exists "reactions read" on public.community_reactions;
create policy "reactions read" on public.community_reactions for select to anon, authenticated using (true);
drop policy if exists "reactions add" on public.community_reactions;
create policy "reactions add" on public.community_reactions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "reactions remove" on public.community_reactions;
create policy "reactions remove" on public.community_reactions for delete to authenticated using (user_id = auth.uid());
drop policy if exists "reports add" on public.community_reports;
create policy "reports add" on public.community_reports for insert to authenticated with check (user_id = auth.uid());

-- media: public to read (only linked from live posts), upload only into your own folder, 20 MB max
insert into storage.buckets (id, name, public) values ('community', 'community', true) on conflict (id) do update set public = true;
update storage.buckets set file_size_limit = 20971520, allowed_mime_types = array['video/*','audio/*'] where id = 'community';
drop policy if exists "community media upload" on storage.objects;
create policy "community media upload" on storage.objects for insert to authenticated with check (bucket_id = 'community' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "community media read" on storage.objects;
create policy "community media read" on storage.objects for select to anon, authenticated using (bucket_id = 'community');
drop policy if exists "community media delete" on storage.objects;
create policy "community media delete" on storage.objects for delete to authenticated using (bucket_id = 'community' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- community replies ----------
create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  body text not null check (char_length(body) between 1 and 300),
  status text not null default 'live' check (status in ('live','held')),
  created_at timestamptz not null default now()
);
create index if not exists community_comments_post on public.community_comments(post_id, created_at);
alter table public.community_comments enable row level security;
create or replace function public.comment_guard() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.community_comments where user_id = new.user_id and created_at > now() - interval '1 hour') >= 30 then raise exception 'Lots of replies! Take a breather.'; end if;
  new.status := case when new.body ~* '(dose|dosage|stop taking|cure[sd]? |miracle|diagnos|prescri)' then 'held' else 'live' end;
  new.created_at := now(); return new;
end $$;
drop trigger if exists comment_guard on public.community_comments;
create trigger comment_guard before insert on public.community_comments for each row execute function public.comment_guard();
drop policy if exists "comments read" on public.community_comments;
create policy "comments read" on public.community_comments for select to anon, authenticated using (status = 'live' or user_id = auth.uid());
drop policy if exists "comments add" on public.community_comments;
create policy "comments add" on public.community_comments for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "comments delete own" on public.community_comments;
create policy "comments delete own" on public.community_comments for delete to authenticated using (user_id = auth.uid());
