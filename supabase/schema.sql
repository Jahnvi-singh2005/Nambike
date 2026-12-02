-- Nambike study database (Supabase, free plan).
-- Run once: Supabase dashboard > SQL Editor > New query > paste this file > Run.
--
-- Access model: only the Vercel serverless functions write or read, using the
-- service-role / secret key kept in Vercel env vars. RLS is ON with NO policies,
-- so the public anon / publishable key can do nothing. Never put the secret key in a page.

-- 1. Every model exchange, written by /api/chat on the server.
create table if not exists public.chats (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  participant   text not null,            -- participant code (P......), never a name
  session_id    text,
  chat_id       text,
  attempt_id    text,
  model         text,
  prompt        text,
  response      text,
  stop_reason   text,                     -- end_turn | max_tokens | refusal | error | mock
  blocked       boolean not null default false,
  error         text,
  input_tokens  integer,
  output_tokens integer,
  latency_ms    integer,
  script_mix    jsonb,                    -- {kannada, latin, devanagari, other, dominant}
  study_phase   text,                     -- STUDY_PHASE env var, e.g. pilot | main
  vercel_env    text                      -- production | preview | development
);
-- Added for the Gemini fallback (safe to re-run on an existing table).
alter table public.chats add column if not exists provider        text;    -- claude | gemini | mock | none
alter table public.chats add column if not exists fallback_reason text;    -- Claude's error when Gemini answered instead
alter table public.chats add column if not exists safety          jsonb;   -- Gemini safety ratings, when Gemini answered
alter table public.chats add column if not exists gemini_key      integer; -- which Gemini key (#1, #2, ...), never the key itself
create index if not exists chats_participant_idx on public.chats (participant);

-- 2. Everything the pages submit (consent, about_you, probe, response, debrief, ...).
create table if not exists public.submissions (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  participant text not null,
  session_id  text,
  kind        text not null,
  data        jsonb,
  study_phase text,
  vercel_env  text
);
create index if not exists submissions_participant_idx on public.submissions (participant);
create index if not exists submissions_kind_idx on public.submissions (kind);

-- 3. Name and email only, kept apart from answers so they can be deleted on their own.
create table if not exists public.contacts (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  participant text not null,
  name        text,
  email       text
);

alter table public.chats       enable row level security;
alter table public.submissions enable row level security;
alter table public.contacts    enable row level security;
-- (No policies on purpose: anon and authenticated roles get no access. service_role bypasses RLS.)

-- Handy overview for checking progress (no names or emails).
create or replace view public.participant_overview
with (security_invoker = true) as
select p.participant,
       min(p.first_at)                                         as first_seen,
       bool_or(p.kind = 'consent')                             as consented,
       bool_or(p.kind = 'about_you')                           as did_about_you,
       bool_or(p.kind = 'debrief')                             as did_debrief,
       (select count(*) from public.chats c where c.participant = p.participant) as chat_count,
       (select count(*) from public.submissions s where s.participant = p.participant and s.kind = 'response'
          and s.data -> 'flag' is not null and s.data ->> 'flag' <> 'null')        as flags
from (select participant, kind, created_at as first_at from public.submissions) p
group by p.participant;

-- To delete everyone's contact details after the study:  delete from public.contacts;
-- To drop pilot data before the main study:
--   delete from public.chats where study_phase = 'pilot';
--   delete from public.submissions where study_phase = 'pilot';
