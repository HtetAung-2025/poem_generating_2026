begin;

alter table public."ID" add column hanakotaba text;
alter table public.students add column hanakotaba text;
notify pgrst, 'reload schema';

commit;
