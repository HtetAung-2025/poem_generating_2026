begin;

alter table public."ID" add column flowers text;
alter table public.students add column flowers text;
notify pgrst, 'reload schema';

commit;
