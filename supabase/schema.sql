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
