create table if not exists public.students (
  code text primary key,
  booth text not null unique,
  data jsonb not null
);

create table if not exists public.visits (
  id uuid primary key,
  code text not null unique,
  creation_key uuid not null unique,
  selections text not null,
  genre text not null default '',
  original text not null default 'null',
  encounters text not null default '[]',
  current text not null default 'null',
  revision integer not null default 0,
  final_story text,
  visitor_name text not null default '来場者',
  drafts text not null default '[]',
  finished_at bigint,
  video_status text not null default 'idle',
  video_job text,
  video_started bigint,
  video_key text,
  video_type text,
  created_at timestamptz not null default now()
);

create index if not exists visits_finished_at_idx
  on public.visits (finished_at desc)
  where final_story is not null;

alter table public.students enable row level security;
alter table public.visits enable row level security;

revoke all on public.students, public.visits from anon, authenticated;
grant all on public.students, public.visits to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('novel-videos', 'novel-videos', false, 25165824, array['video/mp4'])
on conflict (id) do update
set public = false,
    file_size_limit = 25165824,
    allowed_mime_types = array['video/mp4'];
