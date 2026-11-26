insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('novel-images', 'novel-images', false, 8388608, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = 8388608,
    allowed_mime_types = array['image/jpeg'];
