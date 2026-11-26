create table if not exists public.genres (
  id text primary key,
  label text not null,
  description text not null
);

create table if not exists public.genre_backgrounds (
  genre_id text not null references public.genres (id) on delete cascade,
  image_number smallint not null check (image_number between 1 and 20),
  storage_path text not null unique,
  primary key (genre_id, image_number)
);

alter table public.genres enable row level security;
alter table public.genre_backgrounds enable row level security;

revoke all on public.genres, public.genre_backgrounds from anon, authenticated;
grant select on public.genres, public.genre_backgrounds to service_role;

insert into public.genres (id, label, description) values
  ('mystery', '日常ミステリー', '日常に隠された謎'),
  ('adventure', '冒険ファンタジー', '未知の世界への冒険'),
  ('human', 'ヒューマンドラマ', '人間関係と感情'),
  ('youth', '青春・恋愛小説', '出会い、成長、恋愛'),
  ('science', 'SF（近未来小説）', '技術と未来'),
  ('suspense', '心理サスペンス', '心理、秘密、疑問'),
  ('historical', '歴史小説', '歴史と文化'),
  ('magical', '幻想文学', '現実と幻想の融合'),
  ('horror', 'ホラー小説', '恐怖と不思議な現象'),
  ('philosophy', '哲学・思索小説', '人生や存在への問い'),
  ('slice', '日常・癒やし小説', '日常の小さな幸せ'),
  ('surreal', 'シュール・不思議小説', '常識がひっくり返る不思議な世界')
on conflict (id) do update
set label = excluded.label,
    description = excluded.description;

insert into public.genre_backgrounds (genre_id, image_number, storage_path)
select genre.id, image_number, 'genres/' || genre.id || '/' || lpad(image_number::text, 2, '0') || '.webp'
from public.genres as genre
cross join generate_series(1, 20) as numbers(image_number)
on conflict (genre_id, image_number) do update
set storage_path = excluded.storage_path;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('genre-backgrounds', 'genre-backgrounds', true, 8388608, array['image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = 8388608,
    allowed_mime_types = array['image/webp'];
