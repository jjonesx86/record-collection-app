-- (pg_trgm and its indexes below were for the SMS lookup; dropped Nov 2026,
--  see "Performance tidy-up" at the end.)

create table if not exists records (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references auth.users(id) on delete cascade,
  artist         text not null,
  album          text not null,
  genre          text,
  album_art_url  text,
  discogs_id     text,
  year           integer,
  label          text,
  is_wishlist    boolean not null default false,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now()
);


-- Per-user unique constraint for duplicate detection (includes is_wishlist so same album can exist in both)
create unique index if not exists records_user_artist_album_wishlist_unique
  on records (user_id, lower(artist), lower(album), is_wishlist);

-- Auto-update updated_at on row changes
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create or replace trigger records_updated_at
  before update on records
  for each row execute function update_updated_at();

-- RLS: per-user policies
alter table records enable row level security;
create policy "select own records" on records for select using (auth.uid() = user_id);
create policy "insert own records" on records for insert with check (auth.uid() = user_id);
create policy "update own records" on records for update using (auth.uid() = user_id);
create policy "delete own records" on records for delete using (auth.uid() = user_id);

-- User profiles table
create table if not exists user_profiles (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  collection_name    text not null default 'My Record Collection',
  profile_image_url  text,
  created_at         timestamptz default now(),
  updated_at         timestamptz default now()
);

alter table user_profiles enable row level security;
create policy "select own profile" on user_profiles for select using (auth.uid() = user_id);
create policy "insert own profile" on user_profiles for insert with check (auth.uid() = user_id);
create policy "update own profile" on user_profiles for update using (auth.uid() = user_id);

-- ── Migration: add wish list support (run in Supabase SQL Editor on existing DB) ──
-- ALTER TABLE records ADD COLUMN IF NOT EXISTS is_wishlist BOOLEAN NOT NULL DEFAULT false;
-- DROP INDEX IF EXISTS records_user_artist_album_unique;
-- CREATE UNIQUE INDEX IF NOT EXISTS records_user_artist_album_wishlist_unique
--   ON records (user_id, lower(artist), lower(album), is_wishlist);

-- ── Changes applied in March 2026 (Supabase migrations, never committed until Nov 2026) ──
-- Recorded from the live database. The policies below REPLACE the
-- "select own records" / "select own profile" policies above.

-- Public sharing: a collection is public at vinyly.ai/c?u=<url_slug> when url_slug is set.
alter table user_profiles add column if not exists url_slug text;
create unique index if not exists user_profiles_url_slug_idx
  on user_profiles (lower(url_slug)) where url_slug is not null;

-- Record condition grading (feature since removed from the app; column kept).
alter table records add column if not exists condition text;

-- Signed-in users can read everyone's records/profiles (Explore/social page).
create policy "select records" on records for select using (auth.uid() is not null);
create policy "select profiles" on user_profiles for select using (auth.uid() is not null);

-- Signed-out (anon) visitors can read ALL records/profiles. Needed for the public
-- page, but note this exposes every collection via the API, not only shared ones.
create policy "public read all records" on records for select to anon using (true);
create policy "public read profiles" on user_profiles for select to anon using (true);

-- Live update policy also allows rows with no owner (left from the multi-user migration):
--   using ((auth.uid() = user_id) or (user_id is null)) with check (auth.uid() = user_id)

-- ── Nov 2026 ──
-- Hidden profiles (the automated test account) are left off the social/Explore list.
alter table user_profiles add column if not exists hidden boolean not null default false;

-- Album covers copied into our own storage by the cache-cover edge function.
-- Public read; no user write policies (only the function, as service role, writes).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('album-covers', 'album-covers', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ── Automatic cover sync (Nov 2026) ──
-- pg_cron runs the sync-covers edge function every minute. The function copies
-- outside-hosted covers into album-covers. Auth: header x-sync-secret must
-- match the Vault secret 'cover_sync_secret' (created with
-- vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cover_sync_secret')).
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.cover_sync_failures (
  record_id  uuid primary key references public.records(id) on delete cascade,
  source_url text not null,
  tries      int  not null default 1,
  last_error text,
  updated_at timestamptz not null default now()
);
alter table public.cover_sync_failures enable row level security;

create or replace function public.cover_sync_secret_matches(candidate text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets
                 where name = 'cover_sync_secret' and decrypted_secret = candidate);
$$;
revoke all on function public.cover_sync_secret_matches(text) from public, anon, authenticated;
grant execute on function public.cover_sync_secret_matches(text) to service_role;

select cron.schedule('sync-covers', '* * * * *', $$
  select net.http_post(
    url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/sync-covers',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
$$);

-- MusicBrainz fallback and tracklists (Nov 2026)
alter table public.records add column if not exists musicbrainz_id text;  -- release-group id
alter table public.records add column if not exists tracklist jsonb;      -- [{position,title,duration}], [] = none found

-- ── Fill in missing details (Nov 2026) ──
create table if not exists public.record_enrichment (
  record_id  uuid primary key references public.records(id) on delete cascade,
  status     text not null check (status in ('filled', 'suggested', 'accepted', 'dismissed', 'no_match', 'error')),
  source     text,
  filled     text[],
  suggestion jsonb,
  tries      int not null default 0,
  last_error text,
  checked_at timestamptz not null default now()
);
create index if not exists record_enrichment_status_idx on public.record_enrichment (status);
alter table public.record_enrichment enable row level security;
create policy "read own enrichment" on public.record_enrichment for select
  using (exists (select 1 from public.records r where r.id = record_id and r.user_id = auth.uid()));
create policy "decide own suggestions" on public.record_enrichment for update
  using (exists (select 1 from public.records r where r.id = record_id and r.user_id = auth.uid()))
  with check (status in ('accepted', 'dismissed'));

-- Discogs token for server-side lookups lives in Vault (secret 'discogs_token').
create or replace function public.get_discogs_token()
returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'discogs_token';
$$;
revoke all on function public.get_discogs_token() from public, anon, authenticated;
grant execute on function public.get_discogs_token() to service_role;

select cron.schedule('enrich-records', '* * * * *', $$
  select net.http_post(
    url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/enrich-records',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 150000);
$$);

-- Owners can upload their own photo as an album cover, only in their own folder.
create policy "upload own album covers" on storage.objects for insert to authenticated
  with check (bucket_id = 'album-covers' and (auth.uid())::text = (storage.foldername(name))[1]);
create policy "replace own album covers" on storage.objects for update to authenticated
  using (bucket_id = 'album-covers' and (auth.uid())::text = (storage.foldername(name))[1]);
create policy "see own album covers" on storage.objects for select to authenticated
  using (bucket_id = 'album-covers' and (auth.uid())::text = (storage.foldername(name))[1]);

-- Tracklists filled by the enrich-records job; re-looked-up after identity edits (Nov 2026)
alter table public.records add column if not exists tracklist_tries smallint not null default 0;

create or replace function public.reset_tracklist_on_identity_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if lower(new.artist) is distinct from lower(old.artist)
     or lower(new.album) is distinct from lower(old.album) then
    new.tracklist := null;
    new.tracklist_tries := 0;
    -- the MusicBrainz id was matched on the old name
    if new.musicbrainz_id is not distinct from old.musicbrainz_id then
      new.musicbrainz_id := null;
    end if;
  elsif new.discogs_id is distinct from old.discogs_id
     and new.tracklist is not distinct from old.tracklist then
    new.tracklist := null;
    new.tracklist_tries := 0;
  end if;
  return new;
end $$;

drop trigger if exists reset_tracklist_on_identity_change on public.records;
create trigger reset_tracklist_on_identity_change
  before update of artist, album, discogs_id on public.records
  for each row execute function public.reset_tracklist_on_identity_change();

-- Sharing is the single visibility switch (Nov 2026): url_slug set = shared
-- (public page + Explore); otherwise only the owner can read the collection.
-- (One-off when introduced: every non-hidden profile without a slug got one
-- from its collection name, so Explore didn't change for existing users.)
create or replace function public.is_shared_collection(owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_profiles where user_id = owner and url_slug is not null);
$$;
revoke all on function public.is_shared_collection(uuid) from public;
grant execute on function public.is_shared_collection(uuid) to anon, authenticated;

drop policy if exists "public read all records" on public.records;
drop policy if exists "select records" on public.records;
create policy "read own or shared records" on public.records
  for select to anon, authenticated
  using ((select auth.uid()) = user_id or public.is_shared_collection(user_id));

drop policy if exists "public read profiles" on public.user_profiles;
drop policy if exists "select profiles" on public.user_profiles;
create policy "read own or shared profiles" on public.user_profiles
  for select to anon, authenticated
  using ((select auth.uid()) = user_id or url_slug is not null);

-- One-request reads for Explore and the public page (Nov 2026). security
-- invoker: RLS still decides what the caller can see.
create or replace function public.shared_collections()
returns table (user_id uuid, slug text, collection_name text, profile_image_url text,
               albums int, wishlist int, covers text[])
language sql stable security invoker set search_path = '' as $$
  select p.user_id, p.url_slug, p.collection_name, p.profile_image_url,
         count(r.id) filter (where not coalesce(r.is_wishlist, false))::int,
         count(r.id) filter (where r.is_wishlist)::int,
         (array_agg(r.album_art_url order by r.created_at desc)
            filter (where not coalesce(r.is_wishlist, false) and r.album_art_url like 'https://%'))[1:4]
  from public.user_profiles p
  left join public.records r on r.user_id = p.user_id
  where p.url_slug is not null and not p.hidden
  group by p.user_id, p.url_slug, p.collection_name, p.profile_image_url
  order by p.collection_name;
$$;
grant execute on function public.shared_collections() to anon, authenticated;

create or replace function public.public_collection(slug text)
returns json
language sql stable security invoker set search_path = '' as $$
  select json_build_object(
    'collection_name', p.collection_name,
    'profile_image_url', p.profile_image_url,
    'records', coalesce((
      select json_agg(json_build_object(
        'id', r.id, 'artist', r.artist, 'album', r.album, 'genre', r.genre,
        'album_art_url', r.album_art_url, 'year', r.year, 'label', r.label,
        'is_wishlist', r.is_wishlist, 'created_at', r.created_at,
        'discogs_id', r.discogs_id,
        'has_tracklist', coalesce(jsonb_array_length(r.tracklist) > 0, false)
      ) order by r.artist)
      from public.records r where r.user_id = p.user_id), '[]'::json)
  )
  from public.user_profiles p
  where lower(p.url_slug) = lower(public_collection.slug);
$$;
grant execute on function public.public_collection(text) to anon, authenticated;

-- Free thumbnails (Nov 2026): job make-thumbs stores <path>.<version>.thumb.jpg
-- next to each image used by a record/profile. No paid image transformations.
create table if not exists public.thumb_failures (
  bucket_id text not null,
  name text not null,
  tries int not null default 1,
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (bucket_id, name)
);
alter table public.thumb_failures enable row level security; -- service role only

create or replace function public.thumbs_todo(max_rows int default 10)
returns table (bucket_id text, name text, thumb_name text)
language sql stable security definer set search_path = '' as $$
  with urls as (
    select album_art_url as u from public.records
      where album_art_url like '%/storage/v1/object/public/album-covers/%'
    union
    select profile_image_url from public.user_profiles
      where profile_image_url like '%/storage/v1/object/public/profile-images/%'
  ), parsed as (
    select split_part(split_part(split_part(u, '?', 1), '/storage/v1/object/public/', 2), '/', 1) as bucket_id,
           regexp_replace(split_part(split_part(u, '?', 1), '/storage/v1/object/public/', 2), '^[^/]+/', '') as name,
           coalesce(substring(u from '[?&][vt]=([0-9]+)'), '0') as ver
    from urls
  )
  select p.bucket_id, p.name, regexp_replace(p.name, '\.[A-Za-z0-9]+$', '') || '.' || p.ver || '.thumb.jpg'
  from parsed p
  where exists (select 1 from storage.objects o where o.bucket_id = p.bucket_id and o.name = p.name)
    and not exists (select 1 from storage.objects t where t.bucket_id = p.bucket_id
                    and t.name = regexp_replace(p.name, '\.[A-Za-z0-9]+$', '') || '.' || p.ver || '.thumb.jpg')
    and not exists (select 1 from public.thumb_failures f
                    where f.bucket_id = p.bucket_id and f.name = p.name and f.tries >= 3)
  order by p.bucket_id desc  -- profile photos first (few, shown everywhere)
  limit max_rows;
$$;
revoke all on function public.thumbs_todo(int) from public, anon, authenticated;
grant execute on function public.thumbs_todo(int) to service_role;

-- pg_cron (same pattern as sync-covers):
-- select cron.schedule('make-thumbs', '* * * * *', $$ select net.http_post(
--   url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/make-thumbs',
--   headers := jsonb_build_object('Content-Type','application/json','x-sync-secret',
--     (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
--   body := '{}'::jsonb, timeout_milliseconds := 150000); $$);

-- Explore "Recently Added" and "who has it" (Nov 2026)
create or replace function public.recent_activity(max_rows int default 40)
returns table (record_id uuid, user_id uuid, artist text, album text, album_art_url text,
               is_wishlist boolean, created_at timestamptz, collection_name text, slug text,
               profile_image_url text)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.user_id, r.artist, r.album, r.album_art_url, coalesce(r.is_wishlist, false),
         r.created_at, p.collection_name, p.url_slug, p.profile_image_url
  from public.records r
  join public.user_profiles p on p.user_id = r.user_id
  where (p.url_slug is not null and not p.hidden) or p.user_id = (select auth.uid())
  order by r.created_at desc
  limit least(greatest(max_rows, 1), 200);
$$;
grant execute on function public.recent_activity(int) to authenticated;

create or replace function public.norm_music(s text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(lower(coalesce(s, '')), '^\s*the\s+', ''), '[^a-z0-9]+', '', 'g');
$$;

create or replace function public.who_has(p_artist text, p_album text, p_exclude_user uuid)
returns table (user_id uuid, collection_name text, slug text, is_wishlist boolean)
language sql stable security invoker set search_path = '' as $$
  select distinct on (p.user_id, coalesce(r.is_wishlist, false))
         p.user_id, p.collection_name, p.url_slug, coalesce(r.is_wishlist, false)
  from public.records r
  join public.user_profiles p on p.user_id = r.user_id
  where r.user_id <> p_exclude_user
    and ((p.url_slug is not null and not p.hidden) or p.user_id = (select auth.uid()))
    and public.norm_music(r.album) = public.norm_music(p_album)
    and public.norm_music(r.artist) = public.norm_music(p_artist)
  order by p.user_id, coalesce(r.is_wishlist, false);
$$;
grant execute on function public.who_has(text, text, uuid) to anon, authenticated;

-- public_collection now also returns 'user_id' (the owner), first key of the json.

-- Family Leaderboard (Nov 2026)
alter table public.records add column if not exists moved_from_wishlist_at timestamptz;

create or replace function public.track_wishlist_move()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(old.is_wishlist, false) and not coalesce(new.is_wishlist, false) then
    new.moved_from_wishlist_at := now();
  elsif coalesce(new.is_wishlist, false) then
    new.moved_from_wishlist_at := null;
  end if;
  return new;
end $$;
drop trigger if exists track_wishlist_move on public.records;
create trigger track_wishlist_move before update of is_wishlist on public.records
  for each row execute function public.track_wishlist_move();

create or replace function public.family_events()
returns table (record_id uuid, user_id uuid, collection_name text, slug text, profile_image_url text,
               artist text, album text, album_art_url text, is_wishlist boolean,
               created_at timestamptz, moved_from_wishlist_at timestamptz, match_key text)
language sql stable security invoker set search_path = '' as $$
  select r.id, r.user_id, p.collection_name, p.url_slug, p.profile_image_url,
         r.artist, r.album, r.album_art_url, coalesce(r.is_wishlist, false),
         r.created_at, r.moved_from_wishlist_at,
         public.norm_music(r.artist) || '|' || public.norm_music(r.album)
  from public.records r
  join public.user_profiles p on p.user_id = r.user_id
  where (p.url_slug is not null and not p.hidden) or p.user_id = (select auth.uid())
  order by r.created_at;
$$;
grant execute on function public.family_events() to authenticated;

-- Sign-in page cover wall (Nov 2026): random covers from shared collections,
-- round-robin across collections. Anonymous visitors may call it.
create or replace function public.cover_wall(max_rows int default 36)
returns table (album_art_url text)
language sql volatile security invoker set search_path = '' as $$
  with covers as (
    select distinct on (r.album_art_url) r.album_art_url as u, r.user_id
    from public.records r
    join public.user_profiles p on p.user_id = r.user_id
    where p.url_slug is not null and not p.hidden
      and r.album_art_url like '%/storage/v1/object/public/album-covers/%'
  ), ranked as (
    select u, row_number() over (partition by user_id order by random()) as turn
    from covers
  )
  select u from ranked
  order by turn, random()
  limit least(greatest(max_rows, 1), 60);
$$;
grant execute on function public.cover_wall(int) to anon, authenticated;

-- thumbs_todo (Nov 2026): an image needs work when either its .thumb.jpg or
-- its .sm.jpg (half-size copy) is missing. make-thumbs writes both.
create or replace function public.thumbs_todo(max_rows int default 10)
returns table (bucket_id text, name text, thumb_name text)
language sql stable security definer set search_path = '' as $$
  with urls as (
    select album_art_url as u from public.records
      where album_art_url like '%/storage/v1/object/public/album-covers/%'
    union
    select profile_image_url from public.user_profiles
      where profile_image_url like '%/storage/v1/object/public/profile-images/%'
  ), parsed as (
    select split_part(split_part(split_part(u, '?', 1), '/storage/v1/object/public/', 2), '/', 1) as bucket_id,
           regexp_replace(split_part(split_part(u, '?', 1), '/storage/v1/object/public/', 2), '^[^/]+/', '') as name,
           coalesce(substring(u from '[?&][vt]=([0-9]+)'), '0') as ver
    from urls
  ), named as (
    select p.*, regexp_replace(p.name, '\.[A-Za-z0-9]+$', '') || '.' || p.ver as base from parsed p
  )
  select n.bucket_id, n.name, n.base || '.thumb.jpg'
  from named n
  where exists (select 1 from storage.objects o where o.bucket_id = n.bucket_id and o.name = n.name)
    and (
      not exists (select 1 from storage.objects t where t.bucket_id = n.bucket_id and t.name = n.base || '.thumb.jpg')
      or not exists (select 1 from storage.objects t where t.bucket_id = n.bucket_id and t.name = n.base || '.sm.jpg')
    )
    and not exists (select 1 from public.thumb_failures f
                    where f.bucket_id = n.bucket_id and f.name = n.name and f.tries >= 3)
  order by n.bucket_id desc
  limit max_rows;
$$;
revoke all on function public.thumbs_todo(int) from public, anon, authenticated;
grant execute on function public.thumbs_todo(int) to service_role;

-- ── Performance tidy-up (Nov 2026, applied live) ─────────────────────────────
-- Supersedes the earlier policy and cron.schedule statements above.
-- 1. Row security: evaluate auth.uid() once per query, not once per row.
alter policy "insert own records" on public.records with check ((select auth.uid()) = user_id);
alter policy "delete own records" on public.records using ((select auth.uid()) = user_id);
-- (The old "OR user_id IS NULL" let anyone claim ownerless rows; there are none.)
alter policy "update own records" on public.records using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "insert own profile" on public.user_profiles with check ((select auth.uid()) = user_id);
alter policy "update own profile" on public.user_profiles using ((select auth.uid()) = user_id);
alter policy "read own enrichment" on public.record_enrichment
  using (exists (select 1 from public.records r where r.id = record_enrichment.record_id and r.user_id = (select auth.uid())));
alter policy "decide own suggestions" on public.record_enrichment
  using (exists (select 1 from public.records r where r.id = record_enrichment.record_id and r.user_id = (select auth.uid())));

-- 2. Fuzzy-search indexes only the removed SMS lookup used.
drop index if exists public.records_artist_trgm;
drop index if exists public.records_album_trgm;
drop index if exists public.records_genre_trgm;
drop extension if exists pg_trgm;

-- 3. Fixed search_path for the updated_at trigger function.
alter function public.update_updated_at() set search_path = public;

-- 4. Background jobs: every minute, but only call the edge function when
--    there is work (same conditions the functions use to pick records).
select cron.schedule('sync-covers', '* * * * *', $job$
  select net.http_post(
    url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/sync-covers',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
  where exists (
    select 1 from public.records r
    where r.album_art_url like 'https://%'
      and r.album_art_url not like '%/storage/v1/object/public/album-covers/%'
      and not exists (select 1 from public.cover_sync_failures f
                      where f.record_id = r.id and f.source_url = r.album_art_url and f.tries >= 3));
$job$);

select cron.schedule('enrich-records', '* * * * *', $job$
  select net.http_post(
    url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/enrich-records',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 150000)
  where exists (
    select 1 from public.records r
    where (r.year is null or r.label is null or r.label = '' or r.genre is null or r.genre = ''
           or r.album_art_url is null or r.album_art_url not like 'https://%')
      and not exists (select 1 from public.record_enrichment e
                      where e.record_id = r.id and (e.status <> 'error' or e.tries >= 3)))
  or exists (select 1 from public.records where tracklist is null and tracklist_tries < 3);
$job$);

select cron.schedule('make-thumbs', '* * * * *', $job$
  select net.http_post(
    url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/make-thumbs',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 150000)
  where exists (select 1 from public.thumbs_todo(1));
$job$);

-- 5. Keep a week of job history (it grew ~4,300 rows a day forever).
select cron.schedule('cleanup-job-log', '17 3 * * *', $job$
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$job$);


-- ════════════════════════════════════════════════════════════════════════════
-- GROUPS (Nov 2026, applied live). Replaces the "shared = url_slug set" model
-- above: is_shared_collection, the "read own or shared …" policies and
-- recent_activity are gone; who sees what is now your group.
-- ════════════════════════════════════════════════════════════════════════════
-- ── Groups (Nov 2026) ───────────────────────────────────────────────────────
-- Private by default; you see the collections (and wish lists) of people in
-- your group. One group per person for now (constraint one_group_per_person;
-- drop it to allow several). Group changes go through the functions below
-- only (no write policies on these tables).

create or replace function public.new_invite_code()
returns text language sql volatile set search_path = '' as $$
  -- 10 characters, no look-alikes (0/O, 1/I/L).
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 31), 1), '')
  from (select extensions.gen_random_bytes(10) as b) x, generate_series(0, 9) as i;
$$;

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  owner_id uuid references auth.users(id) on delete set null,
  invite_code text not null unique default public.new_invite_code(),
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id),
  constraint one_group_per_person unique (user_id)
);
create index if not exists group_members_group_idx on public.group_members (group_id);

alter table public.groups enable row level security;
alter table public.group_members enable row level security;

-- You + everyone in your group (just you when you have no group).
create or replace function public.my_group_user_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) where (select auth.uid()) is not null
  union
  select b.user_id
  from public.group_members a
  join public.group_members b on b.group_id = a.group_id
  where a.user_id = (select auth.uid());
$$;

create or replace function public.my_group_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select group_id from public.group_members where user_id = (select auth.uid());
$$;

drop policy if exists "read my group" on public.groups;
create policy "read my group" on public.groups for select to authenticated
  using (id = (select public.my_group_id()));
drop policy if exists "read my group members" on public.group_members;
create policy "read my group members" on public.group_members for select to authenticated
  using (group_id = (select public.my_group_id()));

-- ── Visibility: own + same group (public pages go through public_collection) ──
drop policy if exists "read own or shared records" on public.records;
drop policy if exists "read own or group records" on public.records;
create policy "read own or group records" on public.records for select to authenticated
  using (user_id in (select public.my_group_user_ids()));

drop policy if exists "read own or shared profiles" on public.user_profiles;
drop policy if exists "read own or group profiles" on public.user_profiles;
create policy "read own or group profiles" on public.user_profiles for select to authenticated
  using (user_id in (select public.my_group_user_ids()));

drop function if exists public.is_shared_collection(uuid);
drop function if exists public.recent_activity(integer);  -- unused since the Leaderboard feed

-- Explore: everyone in your group (you included).
create or replace function public.shared_collections()
returns table (user_id uuid, slug text, collection_name text, profile_image_url text, albums integer, wishlist integer, covers text[])
language sql stable set search_path = '' as $$
  select p.user_id, p.url_slug, p.collection_name, p.profile_image_url,
         count(r.id) filter (where not coalesce(r.is_wishlist, false))::int,
         count(r.id) filter (where r.is_wishlist)::int,
         (array_agg(r.album_art_url order by r.created_at desc)
            filter (where not coalesce(r.is_wishlist, false) and r.album_art_url like 'https://%'))[1:4]
  from public.user_profiles p
  left join public.records r on r.user_id = p.user_id
  where p.user_id in (select public.my_group_user_ids())
  group by p.user_id, p.url_slug, p.collection_name, p.profile_image_url
  order by p.collection_name;
$$;

-- Leaderboard, Recent Activity, Shop list: your group's albums.
create or replace function public.family_events()
returns table (record_id uuid, user_id uuid, collection_name text, slug text, profile_image_url text,
               artist text, album text, album_art_url text, is_wishlist boolean,
               created_at timestamptz, moved_from_wishlist_at timestamptz, match_key text)
language sql stable set search_path = '' as $$
  select r.id, r.user_id, p.collection_name, p.url_slug, p.profile_image_url,
         r.artist, r.album, r.album_art_url, coalesce(r.is_wishlist, false),
         r.created_at, r.moved_from_wishlist_at,
         public.norm_music(r.artist) || '|' || public.norm_music(r.album)
  from public.records r
  join public.user_profiles p on p.user_id = r.user_id
  where r.user_id in (select public.my_group_user_ids())
  order by r.created_at;
$$;

-- "Who has it": others in your group with the same album.
create or replace function public.who_has(p_artist text, p_album text, p_exclude_user uuid)
returns table (user_id uuid, collection_name text, slug text, is_wishlist boolean)
language sql stable set search_path = '' as $$
  select distinct on (p.user_id, coalesce(r.is_wishlist, false))
         p.user_id, p.collection_name, p.url_slug, coalesce(r.is_wishlist, false)
  from public.records r
  join public.user_profiles p on p.user_id = r.user_id
  where r.user_id <> p_exclude_user
    and r.user_id in (select public.my_group_user_ids())
    and public.norm_music(r.album) = public.norm_music(p_album)
    and public.norm_music(r.artist) = public.norm_music(p_artist)
  order by p.user_id, coalesce(r.is_wishlist, false);
$$;

-- One collection as JSON (no tracklists). Internal: called by the two below.
create or replace function public.collection_json(p_user uuid)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'user_id', p.user_id,
    'collection_name', p.collection_name,
    'profile_image_url', p.profile_image_url,
    'records', coalesce((
      select json_agg(json_build_object(
        'id', r.id, 'artist', r.artist, 'album', r.album, 'genre', r.genre,
        'album_art_url', r.album_art_url, 'year', r.year, 'label', r.label,
        'is_wishlist', r.is_wishlist, 'created_at', r.created_at,
        'discogs_id', r.discogs_id,
        'has_tracklist', coalesce(jsonb_array_length(r.tracklist) > 0, false)
      ) order by r.artist)
      from public.records r where r.user_id = p.user_id), '[]'::json)
  )
  from public.user_profiles p where p.user_id = p_user;
$$;
revoke execute on function public.collection_json(uuid) from public, anon, authenticated;

-- Public link: anyone (signed out too) with the exact link name.
create or replace function public.public_collection(slug text)
returns json language sql stable security definer set search_path = '' as $$
  select public.collection_json(p.user_id)
  from public.user_profiles p
  where p.url_slug is not null and lower(p.url_slug) = lower(public_collection.slug);
$$;
grant execute on function public.public_collection(text) to anon, authenticated;

-- A group member's collection (in the app: /c?id=<user id>).
create or replace function public.member_collection(p_user uuid)
returns json language sql stable security definer set search_path = '' as $$
  select public.collection_json(p_user)
  where p_user in (select public.my_group_user_ids());
$$;
revoke execute on function public.member_collection(uuid) from public, anon;
grant execute on function public.member_collection(uuid) to authenticated;

-- One album's tracklist for the album sheet: your group's, or a collection
-- with a public link (signed-out visitors can't read records directly).
create or replace function public.collection_tracklist(p_record uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select r.tracklist from public.records r
  where r.id = p_record
    and (r.user_id in (select public.my_group_user_ids())
         or exists (select 1 from public.user_profiles p where p.user_id = r.user_id and p.url_slug is not null));
$$;
grant execute on function public.collection_tracklist(uuid) to anon, authenticated;

-- Sign-in page cover wall: only collections with a public link (opted in).
create or replace function public.cover_wall(max_rows int default 36)
returns table (album_art_url text)
language sql volatile security definer set search_path = '' as $$
  with covers as (
    select distinct on (r.album_art_url) r.album_art_url as u, r.user_id
    from public.records r
    join public.user_profiles p on p.user_id = r.user_id
    where p.url_slug is not null and not p.hidden
      and r.album_art_url like '%/storage/v1/object/public/album-covers/%'
  ), ranked as (
    select u, row_number() over (partition by user_id order by random()) as turn
    from covers
  )
  select u from ranked
  order by turn, random()
  limit least(greatest(max_rows, 1), 60);
$$;
grant execute on function public.cover_wall(int) to anon, authenticated;

-- ── Group actions ────────────────────────────────────────────────────────────
create or replace function public.my_group()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'id', g.id, 'name', g.name, 'owner_id', g.owner_id, 'invite_code', g.invite_code,
    'members', coalesce((
      select json_agg(json_build_object(
        'user_id', m.user_id,
        'collection_name', coalesce(p.collection_name, 'Record collection'),
        'profile_image_url', p.profile_image_url,
        'joined_at', m.joined_at,
        'albums', (select count(*) from public.records r where r.user_id = m.user_id and not coalesce(r.is_wishlist, false))
      ) order by m.joined_at)
      from public.group_members m left join public.user_profiles p on p.user_id = m.user_id
      where m.group_id = g.id), '[]'::json))
  from public.groups g where g.id = public.my_group_id();
$$;

-- What an invite link is for (shown on the join page, signed out too).
create or replace function public.group_preview(p_code text)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('name', g.name,
    'members', (select count(*) from public.group_members m where m.group_id = g.id))
  from public.groups g where g.invite_code = upper(btrim(p_code));
$$;

create or replace function public.leave_group_for(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare gid uuid; was_owner boolean; next_owner uuid;
begin
  select m.group_id, g.owner_id = p_user into gid, was_owner
  from public.group_members m join public.groups g on g.id = m.group_id where m.user_id = p_user;
  if gid is null then return; end if;
  delete from public.group_members where group_id = gid and user_id = p_user;
  select user_id into next_owner from public.group_members where group_id = gid order by joined_at limit 1;
  if next_owner is null then
    delete from public.groups where id = gid;              -- last one out
  elsif was_owner then
    update public.groups set owner_id = next_owner where id = gid;  -- longest-standing member
  end if;
end $$;
revoke execute on function public.leave_group_for(uuid) from public, anon, authenticated;

create or replace function public.create_group(p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); gid uuid;
begin
  if me is null then raise exception 'Please sign in.'; end if;
  if exists (select 1 from public.group_members where user_id = me) then
    raise exception 'You are already in a group. Leave it first.';
  end if;
  insert into public.groups (name, owner_id) values (btrim(p_name), me) returning id into gid;
  insert into public.group_members (group_id, user_id) values (gid, me);
  return public.my_group();
end $$;

-- Join by invite code. Already in another group: fails with
-- 'ALREADY_IN_GROUP:<name>' unless p_switch (then you leave it first).
create or replace function public.join_group(p_code text, p_switch boolean default false)
returns json language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); target public.groups; current_gid uuid; current_name text;
begin
  if me is null then raise exception 'Please sign in.'; end if;
  select * into target from public.groups where invite_code = upper(btrim(p_code));
  if target.id is null then
    raise exception 'This invite link isn''t valid any more. Ask for a new one.';
  end if;
  select m.group_id, g.name into current_gid, current_name
  from public.group_members m join public.groups g on g.id = m.group_id where m.user_id = me;
  if current_gid = target.id then return public.my_group(); end if;
  if current_gid is not null then
    if not p_switch then raise exception 'ALREADY_IN_GROUP:%', current_name; end if;
    perform public.leave_group_for(me);
  end if;
  insert into public.group_members (group_id, user_id) values (target.id, me);
  return public.my_group();
end $$;

create or replace function public.leave_group()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  perform public.leave_group_for(auth.uid());
end $$;

-- Owner-only helpers.
create or replace function public.owned_group_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.groups where id = public.my_group_id() and owner_id = (select auth.uid());
$$;
revoke execute on function public.owned_group_id() from public, anon, authenticated;

create or replace function public.remove_group_member(p_user uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare gid uuid := public.owned_group_id();
begin
  if gid is null then raise exception 'Only the group''s owner can remove people.'; end if;
  if p_user = auth.uid() then raise exception 'Use Leave group to leave.'; end if;
  delete from public.group_members where group_id = gid and user_id = p_user;
  return public.my_group();
end $$;

create or replace function public.rename_group(p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare gid uuid := public.owned_group_id();
begin
  if gid is null then raise exception 'Only the group''s owner can rename it.'; end if;
  update public.groups set name = btrim(p_name) where id = gid;
  return public.my_group();
end $$;

create or replace function public.reset_group_invite()
returns json language plpgsql security definer set search_path = '' as $$
declare gid uuid := public.owned_group_id();
begin
  if gid is null then raise exception 'Only the group''s owner can reset the invite link.'; end if;
  update public.groups set invite_code = public.new_invite_code() where id = gid;
  return public.my_group();
end $$;

create or replace function public.transfer_group_ownership(p_user uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare gid uuid := public.owned_group_id();
begin
  if gid is null then raise exception 'Only the group''s owner can do that.'; end if;
  if not exists (select 1 from public.group_members where group_id = gid and user_id = p_user) then
    raise exception 'That person isn''t in your group.';
  end if;
  update public.groups set owner_id = p_user where id = gid;
  return public.my_group();
end $$;

create or replace function public.delete_group()
returns void language plpgsql security definer set search_path = '' as $$
declare gid uuid := public.owned_group_id();
begin
  if gid is null then raise exception 'Only the group''s owner can delete it.'; end if;
  delete from public.groups where id = gid;
end $$;

revoke execute on function public.my_group(), public.create_group(text), public.join_group(text, boolean),
  public.leave_group(), public.remove_group_member(uuid), public.rename_group(text),
  public.reset_group_invite(), public.transfer_group_ownership(uuid), public.delete_group()
  from public, anon;
grant execute on function public.my_group(), public.create_group(text), public.join_group(text, boolean),
  public.leave_group(), public.remove_group_member(uuid), public.rename_group(text),
  public.reset_group_invite(), public.transfer_group_ownership(uuid), public.delete_group()
  to authenticated;
grant execute on function public.group_preview(text) to anon, authenticated;
-- Harmless for signed-out visitors (empty), and who_has on public pages calls it.
grant execute on function public.my_group_user_ids(), public.my_group_id() to anon, authenticated;

-- ── Move everyone in (Nov 2026) ──────────────────────────────────────────────
-- Everyone in the database to date joins "Jones Family & Friends", owned by
-- the Jones Family Collection account; members are ordered by sign-up date.
-- The automated test account gets its own test group instead.
do $$
declare v_owner uuid; gid uuid; tester uuid; tgid uuid;
begin
  select user_id into v_owner from public.user_profiles where url_slug = 'jonesfamilycollection';
  select id into tester from auth.users where email = 'vinyly-test@example.com';
  if v_owner is null then raise exception 'owner not found'; end if;
  if not exists (select 1 from public.groups where name = 'Jones Family & Friends') then
    insert into public.groups (name, owner_id) values ('Jones Family & Friends', v_owner) returning id into gid;
    insert into public.group_members (group_id, user_id, joined_at)
      select gid, u.id, u.created_at from auth.users u
      where u.id is distinct from tester
      on conflict do nothing;
  end if;
  if tester is not null and not exists (select 1 from public.group_members where user_id = tester) then
    insert into public.groups (name, owner_id) values ('Vinyly Test Group', tester) returning id into tgid;
    insert into public.group_members (group_id, user_id) values (tgid, tester);
  end if;
end $$;

-- ── Step 2 of groups (Nov 2026, applied live) ────────────────────────────────
-- The delete-account edge function (service role) leaves the user's group
-- first, so ownership passes on before the account is deleted.
grant execute on function public.leave_group_for(uuid) to service_role;

-- Every new account gets its profile row in the database, even when email
-- confirmation is on (the app can't insert it before the user is signed in).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Sign-up captcha via edge function `sign-up` (Dec 2026) ────────────────
-- Supabase's captcha setting is OFF (it would cover sign-in too). The sign-up
-- function checks Turnstile, stores a one-time ticket here and passes it in
-- the new user's metadata; Auth hook "Before User Created" (Dashboard →
-- Authentication → Hooks → Postgres function hook_require_signup_ticket)
-- refuses any new user without a valid ticket, so /auth/v1/signup can't be
-- called directly. NOTE: with the hook on, "Add user" / "Invite user" in the
-- dashboard are refused too; switch the hook off briefly for those.
create table if not exists public.signup_tickets (
  ticket text primary key,
  email text not null,
  created_at timestamptz not null default now()
);
alter table public.signup_tickets enable row level security;
revoke all on public.signup_tickets from anon, authenticated, public;
grant usage on schema public to supabase_auth_admin;
grant select, delete on public.signup_tickets to supabase_auth_admin;
drop policy if exists "auth hook reads tickets" on public.signup_tickets;
create policy "auth hook reads tickets" on public.signup_tickets
  for all to supabase_auth_admin using (true) with check (true);

create or replace function public.hook_require_signup_ticket(event jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  t text := event->'user'->'user_metadata'->>'signup_ticket';
  e text := lower(event->'user'->>'email');
  ok boolean;
begin
  delete from public.signup_tickets where created_at < now() - interval '1 hour';
  if t is not null then
    delete from public.signup_tickets where ticket = t and email = e returning true into ok;
  end if;
  if coalesce(ok, false) then return '{}'::jsonb; end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Please create your account on vinyly.ai.'));
end $$;
revoke execute on function public.hook_require_signup_ticket(jsonb) from public, anon, authenticated;
grant execute on function public.hook_require_signup_ticket(jsonb) to supabase_auth_admin;

-- ── Admin tools (Dec 2026) ────────────────────────────────────────────────
-- Applied live with the Supabase connector (Dec 2026); safe to re-run.
--
-- Who: public.app_admins (the owner's account only; add or remove rows by
-- SQL). How: every admin_* function calls require_admin(), which needs
--   1. the signed-in user to be in app_admins, AND
--   2. a session that entered an authenticator-app code (TOTP, aal2) within
--      the last hour (the "totp" entry in the JWT's amr claim).
-- Signing in with just the password (the shared family login) gives no admin
-- access. Every change is written to public.admin_log.
-- Account-level actions (delete user, block, emails) are in edge function
-- `admin`, which calls admin_whoami() with the caller's token first.

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated, public;

create table if not exists public.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_id uuid,
  action text not null,
  target_user uuid,
  target_group uuid,
  details jsonb not null default '{}'::jsonb
);
alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated, public;
create index if not exists admin_log_at on public.admin_log (at desc);

-- When this session's admin unlock ends (null = no code entered).
create or replace function public.admin_unlocked_until()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select to_timestamp(max((e->>'timestamp')::bigint)) + interval '1 hour'
  from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) e
  where e->>'method' = 'totp' and auth.jwt()->>'aal' = 'aal2';
$$;

create or replace function public.require_admin()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); until timestamptz;
begin
  if me is null or not exists (select 1 from public.app_admins where user_id = me) then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  until := public.admin_unlocked_until();
  if until is null or until < now() then
    raise exception 'admin-locked: enter the code from your authenticator app.' using errcode = '42501';
  end if;
  return me;
end $$;

-- For the app: show the Admin row? unlocked until when?
create or replace function public.admin_status()
returns json language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.app_admins where user_id = auth.uid())
      then json_build_object('admin', true, 'unlocked_until',
        (select u from (select public.admin_unlocked_until() u) x where u > now()))
    else json_build_object('admin', false)
  end;
$$;

create or replace function public.admin_whoami()
returns uuid language sql stable security definer set search_path = '' as $$
  select public.require_admin();
$$;

create or replace function public.admin_note(p_action text, p_user uuid, p_group uuid, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_log (admin_id, action, target_user, target_group, details)
  values (auth.uid(), p_action, p_user, p_group, coalesce(p_details, '{}'::jsonb));
$$;

-- ── Read ────────────────────────────────────────────────────────────────
create or replace function public.admin_overview()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return json_build_object(
    'users', (select count(*) from auth.users),
    'confirmed', (select count(*) from auth.users where email_confirmed_at is not null),
    'unconfirmed', (select count(*) from auth.users where email_confirmed_at is null),
    'unconfirmed_old', (select count(*) from auth.users where email_confirmed_at is null and created_at < now() - interval '2 days'),
    'blocked', (select count(*) from auth.users where banned_until > now()),
    'signups_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'signups_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'groups', (select count(*) from public.groups),
    'no_group', (select count(*) from auth.users u where not exists (select 1 from public.group_members m where m.user_id = u.id)),
    'albums', (select count(*) from public.records where not is_wishlist),
    'wishlist', (select count(*) from public.records where is_wishlist),
    'public_links', (select count(*) from public.user_profiles where url_slug is not null),
    'signups_by_week', (
      select coalesce(json_agg(json_build_object('week', w, 'n', n) order by w), '[]'::json) from (
        select gs::date w, (select count(*) from auth.users u where u.created_at >= gs and u.created_at < gs + interval '7 days') n
        from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') gs
      ) x)
  );
end $$;

create or replace function public.admin_users(p_search text default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_admin();
  return (
    select coalesce(json_agg(row_to_json(x) order by x.created_at desc), '[]'::json) from (
      select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.banned_until,
             p.collection_name, p.url_slug, g.id as group_id, g.name as group_name,
             (g.owner_id = u.id) as group_owner,
             (select count(*) from public.records r where r.user_id = u.id and not r.is_wishlist) as albums,
             (select count(*) from public.records r where r.user_id = u.id and r.is_wishlist) as wishlist,
             exists (select 1 from public.app_admins a where a.user_id = u.id) as is_admin
      from auth.users u
      left join public.user_profiles p on p.user_id = u.id
      left join public.group_members m on m.user_id = u.id
      left join public.groups g on g.id = m.group_id
      where q is null or u.email ilike '%' || q || '%' or p.collection_name ilike '%' || q || '%'
         or g.name ilike '%' || q || '%'
      limit 1000
    ) x);
end $$;

create or replace function public.admin_user(p_user uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return json_build_object(
    'user', (
      select row_to_json(x) from (
        select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.banned_until,
               p.collection_name, p.url_slug, p.profile_image_url, g.id as group_id, g.name as group_name,
               (g.owner_id = u.id) as group_owner,
               exists (select 1 from public.app_admins a where a.user_id = u.id) as is_admin
        from auth.users u
        left join public.user_profiles p on p.user_id = u.id
        left join public.group_members m on m.user_id = u.id
        left join public.groups g on g.id = m.group_id
        where u.id = p_user) x),
    'records', (
      select coalesce(json_agg(json_build_object('id', r.id, 'artist', r.artist, 'album', r.album, 'year', r.year,
        'label', r.label, 'genre', r.genre, 'is_wishlist', r.is_wishlist, 'album_art_url', r.album_art_url,
        'created_at', r.created_at) order by r.is_wishlist desc, lower(r.artist), lower(r.album)), '[]'::json)
      from public.records r where r.user_id = p_user),
    'log', (
      select coalesce(json_agg(json_build_object('at', l.at, 'action', l.action, 'details', l.details) order by l.at desc), '[]'::json)
      from (select * from public.admin_log where target_user = p_user order by at desc limit 20) l)
  );
end $$;

create or replace function public.admin_groups()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    select coalesce(json_agg(json_build_object(
      'id', g.id, 'name', g.name, 'owner_id', g.owner_id, 'invite_code', g.invite_code, 'created_at', g.created_at,
      'members', (
        select coalesce(json_agg(json_build_object('user_id', m.user_id, 'email', u.email,
          'collection_name', p.collection_name, 'joined_at', m.joined_at) order by m.joined_at), '[]'::json)
        from public.group_members m join auth.users u on u.id = m.user_id
        left join public.user_profiles p on p.user_id = m.user_id where m.group_id = g.id)
    ) order by lower(g.name)), '[]'::json)
    from public.groups g);
end $$;

create or replace function public.admin_jobs()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return json_build_object(
    'covers_pending', (select count(*) from public.records where album_art_url like 'https://%'
                         and album_art_url not like '%/storage/v1/object/public/album-covers/%'),
    'cover_failures', (select count(*) from public.cover_sync_failures where tries >= 3),
    'enrichment', (select coalesce(json_object_agg(status, n), '{}'::json)
                   from (select status, count(*) n from public.record_enrichment group by status) s),
    'tracklists_pending', (select count(*) from public.records where tracklist is null and coalesce(tracklist_tries, 0) < 3),
    'tracklists_given_up', (select count(*) from public.records where tracklist is null and coalesce(tracklist_tries, 0) >= 3),
    'thumbs_todo', (select count(*) from public.thumbs_todo(100000)),
    'thumb_failures', (select count(*) from public.thumb_failures where tries >= 3),
    'runs', (
      select coalesce(json_agg(json_build_object('job', j.jobname, 'schedule', j.schedule, 'active', j.active,
        'last_status', d.status, 'last_start', d.start_time, 'last_message', left(d.return_message, 200),
        'failed_24h', (select count(*) from cron.job_run_details f where f.jobid = j.jobid and f.status = 'failed'
                         and f.start_time > now() - interval '24 hours')) order by j.jobname), '[]'::json)
      from cron.job j
      left join lateral (select * from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1) d on true)
  );
end $$;

create or replace function public.admin_log_list(p_limit int default 200)
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    select coalesce(json_agg(json_build_object('id', l.id, 'at', l.at, 'action', l.action, 'details', l.details,
      'admin_email', a.email, 'target_user', l.target_user, 'target_email', t.email,
      'target_group', l.target_group, 'group_name', g.name) order by l.at desc), '[]'::json)
    from (select * from public.admin_log order by at desc limit greatest(1, least(p_limit, 1000))) l
    left join auth.users a on a.id = l.admin_id
    left join auth.users t on t.id = l.target_user
    left join public.groups g on g.id = l.target_group);
end $$;

-- ── Change ──────────────────────────────────────────────────────────────
create or replace function public.admin_set_collection_name(p_user uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  perform public.require_admin();
  if nullif(btrim(coalesce(p_name, '')), '') is null then raise exception 'Enter a name.'; end if;
  select collection_name into old from public.user_profiles where user_id = p_user;
  update public.user_profiles set collection_name = btrim(p_name), updated_at = now() where user_id = p_user;
  perform public.admin_note('rename collection', p_user, null, json_build_object('from', old, 'to', btrim(p_name))::jsonb);
end $$;

-- p_slug null/empty = turn the public link off.
create or replace function public.admin_set_public_link(p_user uuid, p_slug text)
returns void language plpgsql security definer set search_path = '' as $$
declare old text; s text := nullif(lower(btrim(coalesce(p_slug, ''))), '');
begin
  perform public.require_admin();
  if s is not null and s !~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])?$' then
    raise exception 'Link names use 3–40 letters, numbers or dashes (not at the ends).';
  end if;
  select url_slug into old from public.user_profiles where user_id = p_user;
  begin
    update public.user_profiles set url_slug = s, updated_at = now() where user_id = p_user;
  exception when unique_violation then raise exception 'That link name is taken.';
  end;
  perform public.admin_note(case when s is null then 'public link off' else 'set public link' end,
    p_user, null, json_build_object('from', old, 'to', s)::jsonb);
end $$;

-- Move someone to another group (p_group null = just remove them from theirs).
create or replace function public.admin_set_user_group(p_user uuid, p_group uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare old uuid; oldname text; newname text;
begin
  perform public.require_admin();
  select m.group_id, g.name into old, oldname from public.group_members m join public.groups g on g.id = m.group_id where m.user_id = p_user;
  if p_group is not null then
    select name into newname from public.groups where id = p_group;
    if newname is null then raise exception 'That group no longer exists.'; end if;
    if old = p_group then return; end if;
  end if;
  perform public.leave_group_for(p_user);
  if p_group is not null then
    insert into public.group_members (group_id, user_id) values (p_group, p_user);
  end if;
  perform public.admin_note(case when p_group is null then 'remove from group' else 'move to group' end,
    p_user, coalesce(p_group, old), json_build_object('from', oldname, 'to', newname)::jsonb);
end $$;

create or replace function public.admin_create_group(p_name text, p_owner uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  perform public.require_admin();
  if nullif(btrim(coalesce(p_name, '')), '') is null then raise exception 'Enter a group name.'; end if;
  perform public.leave_group_for(p_owner);
  insert into public.groups (name, owner_id) values (btrim(p_name), p_owner) returning id into gid;
  insert into public.group_members (group_id, user_id) values (gid, p_owner);
  perform public.admin_note('create group', p_owner, gid, json_build_object('name', btrim(p_name))::jsonb);
  return gid;
end $$;

create or replace function public.admin_rename_group(p_group uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  perform public.require_admin();
  if nullif(btrim(coalesce(p_name, '')), '') is null then raise exception 'Enter a group name.'; end if;
  select name into old from public.groups where id = p_group;
  update public.groups set name = btrim(p_name) where id = p_group;
  perform public.admin_note('rename group', null, p_group, json_build_object('from', old, 'to', btrim(p_name))::jsonb);
end $$;

create or replace function public.admin_set_group_owner(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = p_user) then
    raise exception 'That person isn''t in the group.';
  end if;
  update public.groups set owner_id = p_user where id = p_group;
  perform public.admin_note('change group owner', p_user, p_group, '{}'::jsonb);
end $$;

create or replace function public.admin_reset_group_invite(p_group uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.groups set invite_code = public.new_invite_code() where id = p_group;
  perform public.admin_note('reset invite link', null, p_group, '{}'::jsonb);
end $$;

-- Members stay; they just aren't in a group any more. Nobody's records change.
create or replace function public.admin_delete_group(p_group uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare n text; members int;
begin
  perform public.require_admin();
  select name into n from public.groups where id = p_group;
  select count(*) into members from public.group_members where group_id = p_group;
  delete from public.groups where id = p_group;
  perform public.admin_note('delete group', null, null, json_build_object('name', n, 'members', members)::jsonb);
end $$;

create or replace function public.admin_delete_record(p_record uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform public.require_admin();
  select user_id, artist, album, is_wishlist into r from public.records where id = p_record;
  if r.user_id is null then return; end if;
  delete from public.records where id = p_record;
  perform public.admin_note('delete album', r.user_id, null,
    json_build_object('artist', r.artist, 'album', r.album, 'wishlist', r.is_wishlist)::jsonb);
end $$;

-- Clears the "gave up after 3 tries" markers so the background jobs try again.
create or replace function public.admin_retry_jobs()
returns json language plpgsql security definer set search_path = '' as $$
declare c int; t int; e int; tl int;
begin
  perform public.require_admin();
  delete from public.cover_sync_failures; get diagnostics c = row_count;
  delete from public.thumb_failures; get diagnostics t = row_count;
  delete from public.record_enrichment where status = 'error'; get diagnostics e = row_count;
  update public.records set tracklist_tries = 0 where tracklist is null and coalesce(tracklist_tries, 0) >= 3;
  get diagnostics tl = row_count;
  perform public.admin_note('retry background jobs', null, null,
    json_build_object('covers', c, 'thumbs', t, 'details', e, 'tracklists', tl)::jsonb);
  return json_build_object('covers', c, 'thumbs', t, 'details', e, 'tracklists', tl);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_unlocked_until()', 'require_admin()', 'admin_status()', 'admin_whoami()',
    'admin_overview()', 'admin_users(text)', 'admin_user(uuid)', 'admin_groups()', 'admin_jobs()',
    'admin_log_list(integer)', 'admin_set_collection_name(uuid, text)', 'admin_set_public_link(uuid, text)',
    'admin_set_user_group(uuid, uuid)', 'admin_create_group(text, uuid)', 'admin_rename_group(uuid, text)',
    'admin_set_group_owner(uuid, uuid)', 'admin_reset_group_invite(uuid)', 'admin_delete_group(uuid)',
    'admin_delete_record(uuid)', 'admin_retry_jobs()']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.admin_note(text, uuid, uuid, jsonb) from public, anon, authenticated;

-- ── Gift claiming (Dec 2026) ──────────────────────────────────────────────
-- "I'm getting this": someone in your group claims an album on your wish
-- list so nobody else buys it too. Everyone else in the group sees it's
-- taken; YOU never do (no function returns claims on your own records, and
-- the table has no read access at all). A claim ends when the album leaves
-- the wish list (moved to the collection, or deleted) or the claimer
-- un-claims it. Claims by people no longer in the wisher's group are
-- ignored (and can be replaced).
create table if not exists public.gift_claims (
  record_id uuid primary key references public.records on delete cascade,
  claimer_id uuid not null references auth.users on delete cascade,
  claimed_at timestamptz not null default now()
);
alter table public.gift_claims enable row level security;
revoke all on public.gift_claims from anon, authenticated, public;
create index if not exists gift_claims_claimer on public.gift_claims (claimer_id);

-- Claims on the wish lists of the other people in my group (never mine).
create or replace function public.group_gift_claims()
returns json language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
    'record_id', c.record_id, 'claimer_id', c.claimer_id,
    'claimer_name', coalesce(p.collection_name, 'Someone'), 'claimed_at', c.claimed_at)), '[]'::json)
  from public.gift_claims c
  join public.records r on r.id = c.record_id
  left join public.user_profiles p on p.user_id = c.claimer_id
  where r.is_wishlist
    and r.user_id <> (select auth.uid())
    and r.user_id in (select public.my_group_user_ids())
    and c.claimer_id in (select public.my_group_user_ids());
$$;

create or replace function public.claim_gift(p_record uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); owner uuid; wish boolean; cur uuid; curname text;
begin
  if me is null then raise exception 'Please sign in.'; end if;
  select user_id, is_wishlist into owner, wish from public.records where id = p_record;
  if owner is null or not wish then raise exception 'That album isn''t on a wish list any more.'; end if;
  if owner = me then raise exception 'That''s your own wish list.'; end if;
  if owner not in (select public.my_group_user_ids()) then raise exception 'You can only claim gifts for people in your group.'; end if;
  select claimer_id into cur from public.gift_claims where record_id = p_record;
  if cur = me then return; end if;
  if cur is not null and cur in (select public.my_group_user_ids()) then
    select collection_name into curname from public.user_profiles where user_id = cur;
    raise exception '% is already getting this.', coalesce(curname, 'Someone else');
  end if;
  insert into public.gift_claims (record_id, claimer_id) values (p_record, me)
  on conflict (record_id) do update set claimer_id = excluded.claimer_id, claimed_at = now();
end $$;

create or replace function public.unclaim_gift(p_record uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.gift_claims where record_id = p_record and claimer_id = (select auth.uid());
$$;

-- Off the wish list (bought, received) → the claim is done.
create or replace function public.end_gift_claim()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.is_wishlist and not new.is_wishlist then
    delete from public.gift_claims where record_id = new.id;
  end if;
  return new;
end $$;
revoke execute on function public.end_gift_claim() from public, anon, authenticated;
drop trigger if exists end_gift_claim on public.records;
create trigger end_gift_claim after update of is_wishlist on public.records
  for each row execute function public.end_gift_claim();

revoke execute on function public.group_gift_claims() from public, anon;
revoke execute on function public.claim_gift(uuid) from public, anon;
revoke execute on function public.unclaim_gift(uuid) from public, anon;
grant execute on function public.group_gift_claims() to authenticated;
grant execute on function public.claim_gift(uuid) to authenticated;
grant execute on function public.unclaim_gift(uuid) to authenticated;

-- ── Apple Music album links (Nov 30, 2026) ────────────────────────────────
-- Found by edge function apple-music (iTunes Search API; album, else the
-- artist's page) and remembered per normalised "artist|album". url null = no
-- match, re-tried after 7 days. Only the function (service role) uses it.
create table if not exists public.apple_music_links (
  key text primary key,
  url text,
  checked_at timestamptz not null default now()
);
alter table public.apple_music_links enable row level security;
revoke all on public.apple_music_links from anon, authenticated, public;

-- ── Example collection link (Nov 30 2026) ───────────────────────────────────
-- The site owner's (app_admins) current public link name, so /c?u=example
-- ("See an example collection") never breaks when the link is renamed. The
-- landing page's covers are NOT from here: they're built into the site
-- (scripts/landing/build.py).
create or replace function public.example_collection()
returns json
language sql
security definer
set search_path to ''
as $$
  select json_build_object('slug', p.url_slug, 'name', p.collection_name)
  from public.app_admins a
  join public.user_profiles p on p.user_id = a.user_id
  where p.url_slug is not null and not p.hidden
  order by p.created_at
  limit 1;
$$;
revoke all on function public.example_collection() from public;
grant execute on function public.example_collection() to anon, authenticated;
-- ── Limits (Dec 2026) ───────────────────────────────────────────────────────
-- Protect against bad actors and runaway scripts. Enforced in the database,
-- so calling Supabase directly can't skip them. Signed-in users only:
-- background jobs, the SQL editor and service-role code (auth.uid() is null)
-- are exempt. Messages are written for people: the app shows them as-is.
--   collection 2,500 / wish list 500 per person (user_limits overrides)
--   600 albums added per person per hour
--   50 people per group, 5 new groups per person per day
--   50 open gift claims per person
--   text lengths: artist/album 300, label 200, genre 100, names 60

-- Per-person exceptions, set by SQL: insert into user_limits (user_id, max_collection) values ('<id>', 5000);
create table if not exists public.user_limits (
  user_id uuid primary key references auth.users on delete cascade,
  max_collection integer,
  max_wishlist integer,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.user_limits enable row level security;  -- no policies: not readable from the app

-- Things that are deleted again (groups) still count towards a daily limit.
create table if not exists public.rate_events (
  user_id uuid not null references auth.users on delete cascade,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_lookup on public.rate_events (user_id, kind, at);
alter table public.rate_events enable row level security;

create or replace function public.enforce_record_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lim integer;
  n integer;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and new.is_wishlist = old.is_wishlist and new.user_id = old.user_id then return new; end if;
  select case when new.is_wishlist then l.max_wishlist else l.max_collection end into lim
    from public.user_limits l where l.user_id = new.user_id;
  lim := coalesce(lim, case when new.is_wishlist then 500 else 2500 end);
  select count(*) into n from public.records r where r.user_id = new.user_id and r.is_wishlist = new.is_wishlist;
  if n >= lim then
    raise exception using errcode = 'P0001', message = case when new.is_wishlist
      then format('Wish lists can have up to %s albums.', to_char(lim, 'FM9,999,999'))
      else format('Collections can have up to %s albums.', to_char(lim, 'FM9,999,999')) end;
  end if;
  if tg_op = 'INSERT' then
    select count(*) into n from public.records r where r.user_id = new.user_id and r.created_at > now() - interval '1 hour';
    if n >= 600 then
      raise exception using errcode = 'P0001',
        message = 'You’ve added 600 albums in the last hour, the most allowed. Please try again in a little while.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists enforce_record_limits on public.records;
create trigger enforce_record_limits before insert or update of is_wishlist, user_id on public.records
  for each row execute function public.enforce_record_limits();

create or replace function public.enforce_group_size() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (select count(*) from public.group_members m where m.group_id = new.group_id) >= 50 then
    raise exception using errcode = 'P0001', message = 'Groups can have up to 50 people.';
  end if;
  return new;
end $$;
drop trigger if exists enforce_group_size on public.group_members;
create trigger enforce_group_size before insert on public.group_members
  for each row execute function public.enforce_group_size();

create or replace function public.enforce_group_creation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (select count(*) from public.rate_events e where e.user_id = auth.uid() and e.kind = 'group_create'
      and e.at > now() - interval '1 day') >= 5 then
    raise exception using errcode = 'P0001', message = 'You can create up to 5 groups a day. Please try again tomorrow.';
  end if;
  insert into public.rate_events (user_id, kind) values (auth.uid(), 'group_create');
  return new;
end $$;
drop trigger if exists enforce_group_creation on public.groups;
create trigger enforce_group_creation before insert on public.groups
  for each row execute function public.enforce_group_creation();

create or replace function public.enforce_gift_claims() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (select count(*) from public.gift_claims c where c.claimer_id = new.claimer_id) >= 50 then
    raise exception using errcode = 'P0001', message = 'You can be getting up to 50 gifts at once.';
  end if;
  return new;
end $$;
drop trigger if exists enforce_gift_claims on public.gift_claims;
create trigger enforce_gift_claims before insert on public.gift_claims
  for each row execute function public.enforce_gift_claims();

revoke all on function public.enforce_record_limits(), public.enforce_group_size(),
  public.enforce_group_creation(), public.enforce_gift_claims() from public, anon, authenticated;

-- Text lengths (the app's boxes have the same maxLength).
alter table public.records drop constraint if exists records_text_lengths;
alter table public.records add constraint records_text_lengths check (
  length(artist) <= 300 and length(album) <= 300 and coalesce(length(label), 0) <= 200 and coalesce(length(genre), 0) <= 100);
alter table public.user_profiles drop constraint if exists user_profiles_text_lengths;
alter table public.user_profiles add constraint user_profiles_text_lengths check (
  coalesce(length(collection_name), 0) <= 60 and coalesce(length(url_slug), 0) <= 60);
alter table public.groups drop constraint if exists groups_name_length;
alter table public.groups add constraint groups_name_length check (length(name) <= 60);

-- Uploads: profile photos max 2 MB, images only (album covers already 5 MB + images only).
update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp']
  where id = 'profile-images';

-- ── New sign-up emails to the admin (Dec 2026) ─────────────────────────────
-- Every new auth user → a row here + edge function notify-signup, which
-- emails everyone in app_admins through Resend (function secret
-- RESEND_API_KEY). At most 10 single emails a day; the rest wait here for the
-- daily pg_cron job signup-digest (16:07 UTC ≈ 8 am Pacific).
create table if not exists public.signup_notices (
  user_id uuid primary key references auth.users on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  emailed_at timestamptz,
  how text check (how in ('single', 'digest'))
);
alter table public.signup_notices enable row level security;  -- no policies: server only

create or replace function public.notify_new_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Never let this get in the way of creating the account.
  begin
    insert into public.signup_notices (user_id, email, created_at)
      values (new.id, coalesce(new.email, '(no email)'), coalesce(new.created_at, now()))
      on conflict (user_id) do nothing;
    perform net.http_post(
      url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/notify-signup',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
      body := jsonb_build_object('user_id', new.id),
      timeout_milliseconds := 30000);
  exception when others then
    raise warning 'notify_new_signup: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.notify_new_signup() from public, anon, authenticated;
drop trigger if exists notify_new_signup on auth.users;
create trigger notify_new_signup after insert on auth.users
  for each row execute function public.notify_new_signup();

select cron.schedule('signup-digest', '7 16 * * *', $cron$
  select net.http_post(
    url := 'https://ppbwntqurqzibrbtmvvb.supabase.co/functions/v1/notify-signup',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cover_sync_secret')),
    body := '{"digest": true}'::jsonb, timeout_milliseconds := 60000)
  where exists (select 1 from public.signup_notices where emailed_at is null);
$cron$);

-- ── apple-music rate limit (Dec 2026) ───────────────────────────────────────
-- Per-visitor limit for the public apple-music function: 30 calls a minute.
-- Visitors are stored only as a hash of their IP address, kept for an hour.
create table if not exists public.apple_lookup_hits (
  visitor text not null,
  minute timestamptz not null,
  hits integer not null default 1,
  primary key (visitor, minute)
);
alter table public.apple_lookup_hits enable row level security;  -- no policies: server only

create or replace function public.apple_lookup_allowed(p_visitor text, p_limit integer default 30)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.apple_lookup_hits as h (visitor, minute) values (p_visitor, date_trunc('minute', now()))
    on conflict (visitor, minute) do update set hits = h.hits + 1
    returning h.hits into n;
  if random() < 0.02 then
    delete from public.apple_lookup_hits where minute < now() - interval '1 hour';
  end if;
  return n <= p_limit;
end $$;
revoke all on function public.apple_lookup_allowed(text, integer) from public, anon, authenticated;
grant execute on function public.apple_lookup_allowed(text, integer) to service_role;

-- ── Fair background job queues (Dec 2026) ──────────────────────────────────
-- Each person's oldest waiting album first, taking turns across people, so one
-- big import doesn't hold up everyone else. Used by sync-covers (covers_todo),
-- enrich-records (enrich_todo, tracklist_todo) and make-thumbs (thumbs_todo,
-- which also puts profile photos first). Server-only.
create or replace function public.covers_todo(max_rows integer default 20, only_user uuid default null)
returns table(id uuid, user_id uuid, album_art_url text)
language sql stable security definer set search_path = '' as $$
  with c as (
    select r.id, r.user_id, r.album_art_url, r.created_at,
           row_number() over (partition by r.user_id order by r.created_at) as turn
    from public.records r
    where r.album_art_url like 'https://%'
      and r.album_art_url not like '%/storage/v1/object/public/album-covers/%'
      and (only_user is null or r.user_id = only_user)
      and not exists (select 1 from public.cover_sync_failures f
                      where f.record_id = r.id and f.source_url = r.album_art_url and f.tries >= 3)
  )
  select c.id, c.user_id, c.album_art_url from c order by c.turn, c.created_at limit max_rows;
$$;

create or replace function public.enrich_todo(max_rows integer default 4, only_user uuid default null)
returns table(id uuid, user_id uuid, artist text, album text, year integer, label text, genre text,
              album_art_url text, discogs_id text, musicbrainz_id text)
language sql stable security definer set search_path = '' as $$
  with c as (
    select r.*, row_number() over (partition by r.user_id order by r.created_at) as turn
    from public.records r
    where (r.year is null or r.label is null or r.label = '' or r.genre is null or r.genre = ''
           or r.album_art_url is null or r.album_art_url not like 'https://%')
      and (only_user is null or r.user_id = only_user)
      and not exists (select 1 from public.record_enrichment e
                      where e.record_id = r.id and (e.status <> 'error' or e.tries >= 3))
  )
  select c.id, c.user_id, c.artist, c.album, c.year, c.label, c.genre, c.album_art_url, c.discogs_id, c.musicbrainz_id
  from c order by c.turn, c.created_at limit max_rows;
$$;

create or replace function public.tracklist_todo(max_rows integer default 6, only_user uuid default null)
returns table(id uuid, artist text, album text, discogs_id text, musicbrainz_id text, tracklist_tries integer)
language sql stable security definer set search_path = '' as $$
  with c as (
    select r.id, r.user_id, r.artist, r.album, r.discogs_id, r.musicbrainz_id, r.tracklist_tries, r.created_at,
           row_number() over (partition by r.user_id, r.tracklist_tries order by r.created_at) as turn
    from public.records r
    where r.tracklist is null and r.tracklist_tries < 3
      and (only_user is null or r.user_id = only_user)
  )
  select c.id, c.artist, c.album, c.discogs_id, c.musicbrainz_id, c.tracklist_tries
  from c order by c.tracklist_tries, c.turn, c.created_at limit max_rows;
$$;

create or replace function public.thumbs_todo(max_rows integer default 10)
returns table(bucket_id text, name text, thumb_name text)
language sql stable security definer set search_path = '' as $$
  with urls as (
    select album_art_url as u from public.records
      where album_art_url like '%/storage/v1/object/public/album-covers/%'
    union
    select profile_image_url from public.user_profiles
      where profile_image_url like '%/storage/v1/object/public/profile-images/%'
  ), parsed as (
    select split_part(split_part(split_part(u, '?', 1), '/storage/v1/object/public/', 2), '/', 1) as bucket_id,
           regexp_replace(split_part(split_part(u, '?', 1), '/storage/v1/object/public/', 2), '^[^/]+/', '') as name,
           coalesce(substring(u from '[?&][vt]=([0-9]+)'), '0') as ver
    from urls
  ), named as (
    select p.*, regexp_replace(p.name, '\.[A-Za-z0-9]+$', '') || '.' || p.ver as base from parsed p
  ), todo as (
    select n.bucket_id, n.name, n.base,
           row_number() over (partition by n.bucket_id, split_part(n.name, '/', 1) order by n.name) as turn
    from named n
    where exists (select 1 from storage.objects o where o.bucket_id = n.bucket_id and o.name = n.name)
      and (
        not exists (select 1 from storage.objects t where t.bucket_id = n.bucket_id and t.name = n.base || '.thumb.jpg')
        or not exists (select 1 from storage.objects t where t.bucket_id = n.bucket_id and t.name = n.base || '.sm.jpg')
      )
      and not exists (select 1 from public.thumb_failures f
                      where f.bucket_id = n.bucket_id and f.name = n.name and f.tries >= 3)
  )
  select t.bucket_id, t.name, t.base || '.thumb.jpg'
  from todo t
  order by t.bucket_id desc, t.turn, t.name
  limit max_rows;
$$;

revoke all on function public.covers_todo(integer, uuid), public.enrich_todo(integer, uuid),
  public.tracklist_todo(integer, uuid), public.thumbs_todo(integer) from public, anon, authenticated;
grant execute on function public.covers_todo(integer, uuid), public.enrich_todo(integer, uuid),
  public.tracklist_todo(integer, uuid), public.thumbs_todo(integer) to service_role;

-- Admin Overview + "Needs a look" warnings (Dec 2026): anyone near a limit
-- (80%, or half the hourly one), and sign-up spikes.
create or replace function public.admin_alerts()
returns json language sql stable security definer set search_path = '' as $$
  with counts as (
    select r.user_id,
           count(*) filter (where not r.is_wishlist) as coll,
           count(*) filter (where r.is_wishlist) as wish,
           count(*) filter (where r.created_at > now() - interval '1 hour') as last_hour
    from public.records r group by r.user_id
  ), people as (
    select c.*, u.email, coalesce(l.max_collection, 2500) as max_coll, coalesce(l.max_wishlist, 500) as max_wish
    from counts c join auth.users u on u.id = c.user_id
    left join public.user_limits l on l.user_id = c.user_id
  ), a as (
    select 1 as ord, 'user' as kind, p.user_id::text as id,
           format('%s has %s of %s albums in their collection', p.email, to_char(p.coll, 'FM9,999,999'), to_char(p.max_coll, 'FM9,999,999')) as text
      from people p where p.coll >= p.max_coll * 0.8
    union all
    select 2, 'user', p.user_id::text,
           format('%s has %s of %s albums on their wish list', p.email, p.wish, p.max_wish)
      from people p where p.wish >= p.max_wish * 0.8
    union all
    select 3, 'user', p.user_id::text,
           format('%s added %s albums in the last hour (limit 600)', p.email, p.last_hour)
      from people p where p.last_hour >= 300
    union all
    select 4, 'group', g.id::text,
           format('Group “%s” has %s of 50 people', g.name, count(m.user_id))
      from public.groups g join public.group_members m on m.group_id = g.id
      group by g.id, g.name having count(m.user_id) >= 40
    union all
    select 5, 'user', u.id::text,
           format('%s is getting %s gifts (limit 50)', u.email, count(*))
      from public.gift_claims c join auth.users u on u.id = c.claimer_id
      group by u.id, u.email having count(*) >= 40
    union all
    select 6, 'user', u.id::text,
           format('%s created %s groups in the last day (limit 5)', u.email, count(*))
      from public.rate_events e join auth.users u on u.id = e.user_id
      where e.kind = 'group_create' and e.at > now() - interval '1 day'
      group by u.id, u.email having count(*) >= 4
    union all
    select 7, 'signups', null,
           format('%s new accounts in the last 24 hours — more than usual', count(*))
      from auth.users where created_at > now() - interval '1 day'
      having count(*) > 5
  )
  select coalesce(json_agg(json_build_object('kind', a.kind, 'id', a.id, 'text', a.text) order by a.ord, a.text), '[]'::json)
  from a;
$$;
revoke all on function public.admin_alerts() from public, anon, authenticated;

create or replace function public.admin_overview()
 returns json
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  perform public.require_admin();
  return json_build_object(
    'users', (select count(*) from auth.users),
    'confirmed', (select count(*) from auth.users where email_confirmed_at is not null),
    'unconfirmed', (select count(*) from auth.users where email_confirmed_at is null),
    'unconfirmed_old', (select count(*) from auth.users where email_confirmed_at is null and created_at < now() - interval '2 days'),
    'blocked', (select count(*) from auth.users where banned_until > now()),
    'signups_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'signups_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'groups', (select count(*) from public.groups),
    'no_group', (select count(*) from auth.users u where not exists (select 1 from public.group_members m where m.user_id = u.id)),
    'albums', (select count(*) from public.records where not is_wishlist),
    'wishlist', (select count(*) from public.records where is_wishlist),
    'public_links', (select count(*) from public.user_profiles where url_slug is not null),
    'alerts', public.admin_alerts(),
    'signups_by_week', (
      select coalesce(json_agg(json_build_object('week', w, 'n', n) order by w), '[]'::json) from (
        select gs::date w, (select count(*) from auth.users u where u.created_at >= gs and u.created_at < gs + interval '7 days') n
        from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') gs
      ) x)
  );
end $function$;
