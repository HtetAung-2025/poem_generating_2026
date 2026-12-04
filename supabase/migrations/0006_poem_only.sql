begin;

alter table public.visits add column legacy_poem text;

update public.visits
set legacy_poem = jsonb_build_object(
  'studentName', second_chapter::jsonb -> 'studentName',
  'poem', second_chapter::jsonb -> 'poem'
)::text
where second_chapter is not null
  and second_chapter::jsonb -> 'poem' is not null
  and second_chapter::jsonb -> 'poem' <> 'null'::jsonb;

drop index if exists public.visits_finished_at_idx;
alter table public.visits
  drop column genre,
  drop column original,
  drop column encounters,
  drop column current,
  drop column drafts,
  drop column final_story,
  drop column second_chapter,
  drop column finished_at,
  drop column video_status,
  drop column video_job,
  drop column video_started,
  drop column video_key,
  drop column video_type;

commit;
