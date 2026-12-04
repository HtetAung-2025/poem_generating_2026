begin;

create table public.poems (
  visit_id uuid primary key references public.visits(id),
  revision integer not null default 0,
  poem_work text,
  legacy_poem text
);

insert into public.poems (visit_id, revision, poem_work, legacy_poem)
select id, revision, poem_work, legacy_poem from public.visits;

alter table public.visits drop column poem_work, drop column legacy_poem;
alter table public.poems enable row level security;
revoke all on public.poems from anon, authenticated;
grant all on public.poems to service_role;

commit;
