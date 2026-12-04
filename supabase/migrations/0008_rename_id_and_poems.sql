begin;

alter table public.visits rename to "ID";
alter table public.poems rename to "generated-poems";
notify pgrst, 'reload schema';

commit;
