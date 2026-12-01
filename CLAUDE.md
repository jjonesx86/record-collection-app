# Vinyly — family vinyl record collection app

Live at **https://vinyly.ai**. Users sign up, catalog their records (by barcode scan,
Discogs search, manual entry or CSV import), keep a wish list, and see the
collections of the people in their **group** (family and friends).

## Groups (decided Nov 29, 2026)

- **Collections are private; you see everyone in your group** — their whole
  collection and wish list, and they see yours. **One group per person** for
  now (constraint `one_group_per_person` on `group_members`; drop it and add
  group labels to Explore to allow several). The owner's own group is
  **"Jones Family & Friends"** (everyone who had an account on Nov 29; owner =
  the owner's account, "Meg and Jeff's Collection", public link
  `megandjeffscollection` since Nov 30 — links use `/c?u=example`). The test accounts are in "Vinyly Test
  Group".
- Owner's decisions: everything is shared within a group (keep it simple);
  **anyone in a group can invite**; open sign-up, but you can't browse or
  search groups — you create one or are invited; **public links stay** (for
  people without an account) and are separate from groups.
- Invites: `vinyly.ai/join?code=<10 chars>` (`app/join.tsx`, works signed
  out; the code is kept in localStorage through sign-up/sign-in and
  `afterSignInPath()` in `src/services/invite.ts` brings you back). Already
  in a group → "Leave X and join". Copy / Share / QR code (`qrcode-generator`,
  loaded only when tapped) on Settings → Group (`app/group.tsx`).
- Owner (`groups.owner_id`) can rename, remove people, make someone else
  owner, reset the invite link (old one stops working) and delete the group.
  Everyone can leave; if the owner leaves, the longest-standing member
  becomes owner; the last one out deletes the group. Nobody's records are
  ever deleted by group changes.
- All group changes go through `security definer` functions (`create_group`,
  `join_group(code, p_switch)`, `leave_group`, `remove_group_member`,
  `rename_group`, `reset_group_invite`, `transfer_group_ownership`,
  `delete_group`, `my_group`, `group_preview`) that check who may do what;
  the tables have read policies only. The Supabase security advisor flags
  these (and the public-page helpers) as "definer functions callable by
  anon/authenticated" — intended.
- **Sign-up (step 2, Nov 29):** after creating an account you land on the
  invite you came from, else your (empty) **Collection** to start adding
  records (`afterSignUpPath` = `afterSignInPath`). Owner's choice: groups and
  invites come later (Explore's "not in a group yet" prompt, Settings →
  Group). The old welcome step (`/group?welcome=1`) was removed.
  Email confirmation is on: the sign-up page shows "Check your email" and
  the email's link signs them in at `afterSignUpPath()` (Collection or the
  invite). Profiles are created by the DB
  trigger `on_auth_user_created` → `handle_new_user()`.
- **Delete my account** (Settings → Danger Zone; confirm + type DELETE): edge
  function `delete-account` (verify_jwt on) leaves the group
  (`leave_group_for`, granted to service_role), deletes the user's files in
  `album-covers/<uid>/` and `profile-images/<uid>/`, then the auth user; the
  database cascades records, enrichment rows, profile and membership.
- **Captcha** (`src/components/Captcha.tsx`, Cloudflare Turnstile) on
  **sign-up only** (Dec 2026; sign-in and password reset have none, so
  automated tests sign in normally — the owner's choice). Supabase's own
  captcha setting is **OFF** (it's all-or-nothing and also covered sign-in).
  Instead the sign-up page calls edge function **`sign-up`** (verify_jwt off):
  it checks the token with Cloudflare (function secret `TURNSTILE_SECRET_KEY`,
  entered by the owner in Edge Functions → Secrets), stores a one-time ticket
  in `signup_tickets`, then calls Supabase's normal `/auth/v1/signup` with it
  in the user metadata (confirmation email + `emailRedirectTo` as before).
  The Auth hook **Before User Created** → Postgres function
  `hook_require_signup_ticket` refuses any new user without a valid ticket,
  so the captcha can't be skipped by calling Supabase directly (all live since
  Nov 29, 2026: direct /auth/v1/signup → 403, e2e 31/31 on vinyly.ai). With the hook
  on, the dashboard's "Add user"/"Invite user" are refused too (switch it off
  briefly). Test accounts are made by SQL and don't go through it. Password
  reset is protected by Supabase's email rate limits (a captcha there could
  be bypassed anyway). The page never blocks a submit itself
  (`captchaMessage` turns the function's refusal into a friendly message).
  Tokens are single-use (`resetKey` after each attempt). Headless browsers
  get the interactive check, so test sign-up with Cloudflare's test site key
  `1x00000000000000000000AA` and a Playwright route that stubs
  `window.turnstile`; build with `expo export --clear` after changing env
  values (Metro caches inlined `EXPO_PUBLIC_*`; a stale cache gave a
  pre-render/client mismatch → #418). History: on Nov 29 Supabase's captcha
  was switched on before the site key shipped and every sign-in failed.
- **Email: live since Nov 29, 2026** — Resend on vinyly.ai as Supabase's
  custom SMTP (sender no-reply@vinyly.ai; the API key is entered only in
  Supabase → Authentication → Emails → SMTP). The owner confirmed a password
  reset email arrives. **"Confirm email" is ON** (Supabase → Authentication
  → Sign In / Providers → Email; check with `GET /auth/v1/settings` →
  `mailer_autoconfirm: false`); the owner tested the whole sign-up →
  branded email → sign-in flow on Nov 29. The confirmation link signs them in at `afterSignUpPath()` (the
  invite they came from, or the Collection) via `emailRedirectTo`.
  Branded templates (confirm signup, reset password, change email) are in
  `supabase/email-templates/` — pasted into Supabase → Authentication →
  Emails → Templates by the owner (no API access to auth settings here).
  If emails stop, check Supabase auth logs and that Resend's DNS records are
  still verified.
  **DMARC** (DNS at **GoDaddy**): TXT `_dmarc` = `v=DMARC1; p=none;`, added
  by the owner Dec 1, 2026 and confirmed valid on MXToolbox ("Policy Not
  Enabled" is expected with p=none). Consider `p=quarantine` after a month of
  good delivery. DNS lookups (dig, DoH) are blocked from the cloud
  environment — ask the owner to check with mxtoolbox.com.
- Privacy and Terms (`app/privacy.tsx`, `app/terms.tsx`) were rewritten for
  groups, public links, self-service deletion, Turnstile and store links
  (Nov 29, 2026). **Contact: support@vinyly.ai** (mailbox set up by the owner
  Dec 1, 2026): `SUPPORT_EMAIL` / `ContactLink` in
  `src/components/ContactLink.tsx`, used in Privacy and Terms ("Contact Us",
  and Terms' image-removal line), the landing footer and FAQ ("How do I get
  help?"), Settings → About ("Contact support") and `public/llms.txt`.
- Signing out also clears the Shop tab's offline copy (`vinyly-shopping-*`
  in localStorage).

## Limits and sign-up alerts (Dec 2026)

- **Limits** (owner's choice; enforced by database triggers/constraints, so
  direct API calls can't skip them; signed-in users only — background jobs,
  the SQL editor and service-role code are exempt). Messages are plain
  English and the app shows them as-is (`errorMessage`):
  - collection **2,500**, wish list **500** per person (trigger
    `enforce_record_limits`, also on moves between them); per-person
    exceptions in table `user_limits`
    (`insert into user_limits (user_id, max_collection) values ('<id>', 5000);`)
  - **600 albums added per hour** per person (same trigger)
  - **CSV import: 500 new albums per import** (`MAX_IMPORT` in
    `csvImport.ts`; counts only albums not already there, refused before
    saving anything; cells cut to the length limits)
  - **50 people per group** (`enforce_group_size`), **5 new groups per
    person per day** (`enforce_group_creation`, counted in `rate_events` so
    deleting doesn't reset it), **50 open gift claims** (`enforce_gift_claims`)
  - text: artist/album 300, label 200, genre 100, collection name / link /
    group name 60 (check constraints; the app's boxes have `maxLength`)
  - photo uploads: profile photos are resized to ≤ 512 px before upload
    (`prepareCoverPhoto(uri, 512)`); bucket `profile-images` max 2 MB, images
    only; `album-covers` 5 MB (background jobs store 1000 px covers there).
- **New sign-up emails**: trigger `notify_new_signup` on `auth.users` →
  table `signup_notices` + edge function **`notify-signup`** (verify_jwt
  off, `x-sync-secret`) → Resend API → everyone in `app_admins` (the family
  login). At most 10 single emails per UTC day; the rest arrive in one daily
  summary (pg_cron `signup-digest`, 16:07 UTC). Needs function secret
  **`RESEND_API_KEY`** (a Resend API key with "Sending access" for
  vinyly.ai, entered by the owner in Supabase → Edge Functions → Secrets).
  Without it nothing is sent and sign-ups wait for the digest. Key set by the owner
  and a test email confirmed arriving on Nov 30, 2026. The trigger
  never blocks account creation (errors become warnings).
- **`apple-music` abuse guards** (it's public, verify_jwt off): 30 calls a
  minute per visitor (SHA-256 hash of the IP in `apple_lookup_hits`, kept an
  hour; RPC `apple_lookup_allowed`; over → 429 and the app keeps its search
  link; if the counter itself fails, requests are let through), artist/album
  ≤ 300 characters, `cover: true` only with a signed-in user's token.
  Testing it from the cloud environment needs ONE connection (Python
  `http.client` tunnel): the proxy changes the outgoing IP between requests.

## Admin tools (Dec 2026)

- **Settings → Admin tools** (`/admin`, shown only to admins) for the site
  owner: **Overview** (accounts, sign-ups per week, unconfirmed/blocked,
  groups, albums; a gold warning for accounts that never confirmed their
  email after 2 days = likely spam; a gold **"Needs a look"** box at the top
  (RPC `admin_alerts`, part of `admin_overview`) when anyone is at 80% of
  a limit — collection, wish list, group size, gift claims, groups made
  today — or added 300+ albums in the last hour, or there were more than 5
  sign-ups in 24 h; each line opens that person's / group's admin page), **Users** (search + filters → `/admin/user?id=`),
  **Groups** (→ `/admin/group?id=`), **Jobs** (background job backlog and
  failures, last pg_cron runs, "Retry everything that gave up") and **Log**.
  User page: confirm email / resend confirmation / password reset email /
  block–unblock / change email, collection name, public link, move to or
  remove from a group, create a group for them, view and delete albums,
  delete the account. Group page: rename, invite link (copy/reset), make
  owner, remove/add members, delete. **No logging in as someone else**
  (owner's choice).
- **Who:** table `app_admins` (only the owner's account, Meg and Jeff's
  Collection; add/remove rows by SQL). **How:** every `admin_*` database
  function calls `require_admin()`: in `app_admins` AND the session entered
  an **authenticator-app code (TOTP, Supabase MFA) within the last hour**
  (`aal2` + the `totp` entry in the JWT's `amr`). Owner's choice: the shared
  family login (Meg and Jeff use one account) signs in with just the
  password as always — only the admin page asks for the code, so only the
  phone with the authenticator gets in. App-code MFA is free; SMS MFA is a
  paid add-on (not used). `AdminGate` (`src/components/admin/`) shows
  set-up (QR + key) or the code box, and relocks when the hour is up.
- Account-level actions (delete, block, emails, change email) go through
  edge function **`admin`** (verify_jwt on): it calls `admin_whoami` with
  the caller's own token first, refuses to delete/block admins, and uses the
  same `_shared/accounts.ts` clean-up as self-service delete-account. Every
  change is written to `admin_log` (no table access for users; read via
  `admin_log_list`). Data functions and grants are in `schema.sql` →
  "Admin tools".
- **Lost phone:** there are no backup codes. Reset the owner's authenticator
  with `delete from auth.mfa_factors where user_id in (select user_id from public.app_admins);`
  then set it up again from the Admin page.
- **Testing:** the test accounts are never admins (owner's promise: tests
  don't get admin powers). DB functions were checked in SQL with simulated
  JWT claims (`set_config('request.jwt.claims', …, true)`); the UI with
  Playwright routes stubbing `rest/v1/rpc/admin_*`. Real TOTP verify fails
  from the cloud environment with `mfa_ip_address_mismatch` (the proxy
  changes egress IP between the challenge and verify requests); over one
  connection (Python `http.client` tunnel) it works. Remove any test
  factors afterwards (`auth/v1/factors/<id>` DELETE).

## Gift claiming (Dec 2026)

- **"I'm getting this"** on an album on someone else's wish list (people in
  your group only): the rest of the group sees it's taken, **the person who
  wants it never does** — no function returns claims on your own records and
  table `gift_claims` (record_id PK → records, claimer_id, claimed_at) has no
  read access at all. RPCs: `group_gift_claims()` (claims on the wish lists
  of the others in my group, by claimers still in my group), `claim_gift`
  (refuses your own wish list, other groups, and "X is already getting
  this"), `unclaim_gift` (claimer only). Trigger `end_gift_claim` deletes the
  claim when the album leaves the wish list (bought/received); deleting the
  record cascades. One claim per wish-list record (per person, not per album).
- Where: the collection page's album view (`GiftClaimBox`,
  `src/components/GiftClaim.tsx`: a full-width gold "I'm getting this"
  button shaped like "I bought this!"; claimed → gold outline "You're
  getting this" + "Not getting it after all"; someone else → grey "X is
  getting this"; no boxed panel — owner's taste), gold "You're getting it" / dark "Taken" badges on the
  wish-list covers (`CoverTile` `badge`), and the **Shop tab**: albums only
  others want have a gift button (one tap claims; several people wanting it →
  opens the album to pick whose), names show "(you're getting it)" /
  "(X is getting it)", a **"🎁 Gifts I'm getting"** filter chip, and an Undo
  in the bottom bar. Claims are part of the Shop tab's offline copy.
- Shared family logins are one account, so they can't claim for each other.
- Tested with the two test accounts (friend claims, the wisher sees nothing
  in Shop / Collection / Explore); leave `gift_claims` empty after tests.

## Direction (decided Nov 2026)

**Web only.** The app is built with Expo / React Native Web, but there is no
iOS or Android app any more: the native code, `.web.tsx` twins, EAS build
profiles, the APK link and native-only packages (expo-camera, AsyncStorage, …)
were removed in Nov 2026, along with the never-used SMS lookup. Write plain
web code: no `Platform.OS` branches. Keep `typeof window !== 'undefined'`
guards — pages are pre-rendered without a window.

## Stack

- **Expo SDK 54**, React 19, React Native Web, **Expo Router** (file-based routes in `app/`, typed routes on)
- **Supabase (Pro plan)**: auth, Postgres, storage (`profile-images` and
  `album-covers` buckets), edge functions `cache-cover`,
  `sync-covers`, `enrich-records`, `make-thumbs`, `delete-account`, `sign-up`, `admin`, `apple-music` and `notify-signup`, and pg_cron jobs
  `sync-covers`, `enrich-records` and `make-thumbs` (each checks every minute
  and calls its function only when there's work: `... where exists (...)`
  in the cron command; mirror any change to a function's selection there;
  each job picks its batch with a fair-queue RPC — `covers_todo`,
  `enrich_todo`, `tracklist_todo`, `thumbs_todo` — each person's oldest album
  first, taking turns across people, so one big import doesn't hold up
  everyone else), plus `cleanup-job-log` (daily, keeps 7 days of
  `cron.job_run_details`) and `signup-digest` (daily sign-up summary email).
  Pro = no project pausing, daily backups, 100 GB storage — storage cost is a non-issue.
- **Zustand** for client state (`src/store/collectionStore.ts`)
- **Discogs API** for album lookup (`src/services/discogs.ts`), with **MusicBrainz +
  Cover Art Archive** as the fallback (`src/services/musicbrainz.ts`); screens go
  through `src/services/albumLookup.ts`
- **@zxing/browser** for barcode scanning (`app/(tabs)/add/scan.tsx`)
- **Fuse.js** for fuzzy search, **PapaParse** for CSV import
- TypeScript strict; `@/*` maps to `src/*`

## Commands

```bash
npm install          # .npmrc sets legacy-peer-deps=true; keep it
npm run web          # local dev server
npx tsc --noEmit     # type check (there are no tests or linter configured)
npm run deploy:web   # export web build → scripts/fix-web-bundle.js → EAS Hosting (alias "vinyly")
```

**Deploys are automatic:** `.github/workflows/deploy-web.yml` runs type check +
`npm run deploy:web` on every push to `main` (or manually from GitHub → Actions →
Deploy web → Run workflow), using the `EXPO_TOKEN` repo secret. Deploying by
hand needs `npx eas login` with the Expo account that owns project
`a9c63d3c-adc1-4f92-9ddf-ca06e87e1d63`.

`scripts/fix-web-bundle.js` is a post-export safety net: it replaces any
`import.meta` left in `dist/_expo/static/js/**` (a SyntaxError in Metro's
classic-script bundles), and copies every `<dir>/index.html` to `<dir>.html`
— EAS Hosting serves `/add` only from `add.html` (`add/index.html` is reached
only at `/add/`), so opening or reloading `/add` got the 404 page and React
error #418 (found Nov 29, 2026, also on `/admin`). The original was never committed; it was recreated in
Nov 2026. A clean build normally has nothing for it to fix.

## Environment

Copy `.env.example` to `.env`. Variables (all `EXPO_PUBLIC_*`, so they ship in
the browser bundle — never put a secret here):

- `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_DISCOGS_TOKEN`
- `EXPO_PUBLIC_TURNSTILE_SITE_KEY` (Cloudflare Turnstile widget "Vinyly",
  hostname vinyly.ai, Managed; public — the secret key lives only in
  Supabase → Authentication → Attack Protection)

The Supabase service-role key must never be used in app code.

## Layout

```
app/
  _layout.tsx           root stack; Supabase auth listener + web redirects (fragile — see below)
  index.tsx             landing page (/) for visitors; signed-in → into the app
  auth/login.tsx, auth/signup.tsx
  (tabs)/home.tsx       the user's collection
  (tabs)/explore.tsx    Explore: your group's collections; a card opens /c?id=<user id>
  (tabs)/add/           index, manual, scan (store mode: scan → ScanResultCard)
  (tabs)/account.tsx    Settings (/account), top to bottom (clean-up Nov 30 2026): profile card
                        (photo, name edited in place, email), Group, Sharing (public link),
                        Your collection (Review N suggestions — only when there are any —,
                        CSV export + import), Account (Email & password ›, Sign out),
                        Admin (admins only), About, Danger Zone LAST
  account-security.tsx  Settings → Account → Email & password
  collection/[id].tsx   record detail / edit / delete / move wishlist→collection
  group.tsx             Settings → Group: members, invite link/QR, owner tools, leave
  join.tsx              invite link /join?code= (works signed out)
  upload.tsx, social.tsx  old addresses: redirect to /account and /explore. Tab
                        screens must live in (tabs)/ — a screen file outside it is
                        also its own tab-less page (Group's back once landed on
                        a bare /upload titled "upload")
  c.tsx                 read-only collection: /c?u=<slug> (public link, signed out OK)
                        or /c?id=<user id> (someone in your group).
                        Cover mosaic header, Wish List first (gift prompt), then the
                        collection with search/sort/filters; tap an album → a full-screen
                        view laid out like your own album page (glow hero, one gold action)
  (tabs)/shopping.tsx   Shop tab (/shopping): everyone's wish lists, sorted like the bins,
                        gift claiming ("I'm getting this")
  stats.tsx             collection stats, linked from the Collection header
  admin.tsx, admin/     admin tools (/admin; admin/user, admin/group): site owner only, 2FA code
  review.tsx            review suggested album details (Settings → Your collection → Review…)
  privacy.tsx, terms.tsx
src/
  services/supabase.ts  ALL database/auth/storage calls go through here
  services/stats.ts     pure stats calculations for app/stats.tsx
  services/browse.ts    sort/filter/grid-row helpers shared by home + public page
  services/images.ts    thumbUrl(): our stored thumbnail for a storage image (free)
  services/albumLookup.ts  search/barcode/art/tracklist: Discogs first, MusicBrainz fallback
  services/discogs.ts, musicbrainz.ts, csvImport.ts, fileSystem.ts
  services/csvExport.ts  Export to CSV (backup); csvImport reads its columns back (round trip)
  hooks/                useCollection, useDiscogs, useSearch
  store/                zustand store, storage (localStorage)
  components/           RecordCard, SearchBar, AlbumArtImage, DiscogsResultsPicker,
                        CoverGrid (cover tiles), BrowseControls (sort, grid/list, genre/decade chips)
  types/index.ts        VinylRecord, Discogs types
supabase/
  schema.sql            reference schema (run manually in SQL Editor; may lag the live DB)
  migrate_to_multiuser.sql, delete_test_user.sql
  functions/_shared/covers.ts  download + store helper used by both cover functions
  functions/cache-cover/ copies one record's cover right away (called by the app)
  functions/sync-covers/ background job: copies any outside-hosted covers (pg_cron)
  functions/enrich-records/ background job: fills in missing year/label/genre/cover + tracklists (pg_cron)
  functions/make-thumbs/ background job: stores a small JPEG next to every stored image (pg_cron)
  functions/delete-account/ Settings → Delete My Account (files, group, auth user)
  functions/sign-up/    sign-up with the Turnstile check (Supabase's captcha is off)
  functions/admin/      admin tools' account actions (delete, block, emails)
  functions/apple-music/ Apple Music album link for the "Listen:" row (iTunes Search API)
  functions/_shared/accounts.ts  account deletion shared by delete-account + admin
                        Deploy with the Supabase connector's deploy_edge_function,
                        entrypoint "<name>/index.ts" plus "_shared/covers.ts".
```

## Database (Supabase project `ppbwntqurqzibrbtmvvb`)

- `records`: id, user_id → auth.users, artist, album, genre, album_art_url,
  discogs_id, musicbrainz_id (release-group id), tracklist (jsonb
  `[{position,title,duration}]`; `[]` = looked up, none found), year, label,
  is_wishlist, created_at, updated_at.
  Unique per (user_id, lower(artist), lower(album), is_wishlist).
- `user_profiles`: user_id (PK), collection_name, profile_image_url, url_slug,
  hidden, timestamps. `url_slug` set = **public link** on (Settings → "Public
  link"): anyone with `/c?u=<slug>` can view, signed out (RPC
  `public_collection`, only by exact slug — no listing). It doesn't affect who
  sees you in the app (that's your group). `hidden` is now only used by
  `cover_wall` (test profiles).
- `groups` (id, name, owner_id, invite_code, created_at) and
  `group_members` (group_id, user_id, joined_at; one row per user) — see
  "Groups" above.
- `records.condition` exists but is unused (grading feature was dropped).
- RLS is on. Users write only their own rows. Reading (signed in only):
  your own rows plus your group's (policies "read own or group
  records/profiles": `user_id in (select my_group_user_ids())`). Signed-out
  visitors can't read tables at all; public pages go through `security
  definer` RPCs (`public_collection`, `collection_tracklist`, `cover_wall`).
  In the app, a group member's collection opens at `/c?id=<user id>` (RPC
  `member_collection`; no public link needed) — build links with
  `collectionHref()`. Group-scoped RPCs: `shared_collections` (Explore),
  `family_events` (Leaderboard, Recent Activity, Shop), `who_has`.
  Server code using the service role (background jobs) is
  unaffected and still sees every record. The Supabase MCP connector, when
  connected, can read the live schema/policies; prefer it over `schema.sql`.
- There is no migrations tooling; schema changes are SQL run by hand in the
  Supabase SQL Editor. When changing the schema, update `schema.sql` too and
  give the user the SQL to run.

## Testing against real Supabase

- Test accounts: **`vinyly-test@example.com`** ("Vinyly Test Collection",
  ~23 fake records named "Zz Test Band …") and **`vinyly-test2@example.com`**
  ("Vinyly Test Friend", 3 "Zz Friend …" records; created by SQL in Nov 2026).
  Together they're **"Vinyly Test Group"** (test account = owner), so the
  family never sees them. No public link normally; profiles `hidden = true`.
  Use them for any test that writes data; never write with a real family
  account.
- The owner also keeps a personal **production test account** (made through
  the real sign-up + email confirmation on Nov 29, 2026; not in a group).
  It's theirs: don't write with it or change it.
- Passwords are not stored anywhere. To get one for a session, generate it
  locally, bcrypt-hash it (`pip install bcrypt`; use the `$2a$` prefix), and
  set the hash with the Supabase connector:
  `update auth.users set encrypted_password = '<bcrypt hash>' where email = 'vinyly-test@example.com';`
  Keep the plain passwords in the session scratchpad only.
- Run `scripts/e2e/real-supabase.js` (instructions at its top; needs both
  accounts) after changes to groups, the public link, stats, login or
  Explore. Its group section removes the friend, re-invites them through the
  invite link (signed out → sign in → join), renames, resets the invite link
  and hands ownership over and back, ending where it started. If a run dies
  halfway, check `Vinyly Test Group` still has both members and the test
  account as owner.
- Clean up after write tests: anything a test adds (e.g. a wish-list album)
  changes the counts other tests expect. Delete any real-named test albums
  too, so they never show up as "who has it" matches if sharing is on.
- The `record-collection-app` cloud environment allows `ppbwntqurqzibrbtmvvb.supabase.co`,
  `api.discogs.com`, `i.discogs.com`, `musicbrainz.org`, `coverartarchive.org`
  and `vinyly.ai` (not archive.org, so CAA images don't display in test browsers), so Playwright can run the built site against real Supabase.
  Node's `fetch` ignores the proxy; use curl or the browser.

## Discogs and album covers

- `src/services/discogs.ts` sends every Discogs request through one queue:
  ≥1.1 s apart, ≤50 per 60 s, 429 → pause all + backoff retry, in-memory cache.
  Discogs allows 60/min per IP, and browsers can't read its rate-limit headers
  (not CORS-exposed), so the client must pace itself. Never add parallel or
  speculative Discogs calls (the old code burst 18 requests per search).
  On web the token goes in the `token` query param (no custom headers → no
  CORS preflight). Bulk loops need no sleeps; the queue paces them.
- Covers live in our `album-covers` bucket, not on i.discogs.com. Copying is
  **automatic** — no user action:
  - the app calls `saveCover(recordId, sourceUrl)` (`supabase.ts` →
    `cache-cover` function) when a record gets art, so new covers are copied
    immediately; if that fails it saves the source URL instead, and
  - pg_cron job `sync-covers` runs every minute and copies up to 20 records
    whose `album_art_url` is still an outside https URL (CSV imports, failed
    copies, anything else). Failures are tracked in `cover_sync_failures` and
    skipped after 3 tries per source URL. It's authorized by header
    `x-sync-secret` = Vault secret `cover_sync_secret`, compared via the
    `cover_sync_secret_matches` RPC; never print or copy that secret.
  - Check it: `select * from cron.job_run_details order by start_time desc limit 5;`
    and `select content from net._http_response order by id desc limit 5;`
  The browser can't copy images itself: i.discogs.com sends no CORS headers.
- MusicBrainz (fallback): ~1 req/s per IP, CORS allowed, but it often answers
  503 when its servers are busy (a "global" limit, not us) — its client queues
  (≥1.1 s) and retries with backoff. Results are albums (release groups):
  original year, cover from Cover Art Archive (`coverartarchive.org/release-group/<id>/front-500`,
  redirects to archive.org; allowed by the cover functions). Track "numbers"
  are free text; only A1-style numbering is shown as vinyl sides.
- Tracklists (`records.tracklist`; null = not looked up, `[]` = none found):
  source is the linked Discogs release if `discogs_id`, else MusicBrainz
  (saved `musicbrainz_id`, or an exact artist+title match). Filled by
  - the `enrich-records` job: up to 6 per minute for records with null
    tracklist; errors count in `records.tracklist_tries`, given up after 3;
  - the album page, when opened with none saved;
  - the album page's "Refresh Tracklist" / "Find Tracklist" button.
  DB trigger `reset_tracklist_on_identity_change` clears `tracklist` (and
  `tracklist_tries`) when artist/album change (also clears `musicbrainz_id`)
  or `discogs_id` changes, so it is looked up again. To force a re-check:
  `update records set tracklist = null, tracklist_tries = 0 where id = '…';`
- **Apple cover fallback** (Nov 30 2026): when Discogs and MusicBrainz /
  Cover Art Archive give no cover, Apple's official art (iTunes Search API,
  free, no key; 1000 px from `artworkUrl100` → `1000x1000bb.jpg`) is used,
  but only for a sure match: same artist and same title (ignoring
  "(Deluxe…)", "[Remastered]", " - EP"). Never a suggestion. Shared code in
  `supabase/functions/_shared/apple.ts` (also the Apple Music links), used by
  `enrich-records` (step 4; a close Discogs match for the other details still
  goes to Review) and by the app's `findAlbumArt` (`albumLookup.ts` →
  `fetchAppleCover` → `apple-music` with `cover: true`). `mzstatic.com` is
  an allowed cover host, so the cover jobs copy it into our storage. Google
  image search was considered and rejected (paid after 100/day, random web
  images, unclear rights). Deploy `enrich-records` and `apple-music` with
  `_shared/apple.ts` (enrich-records also needs `_shared/covers.ts`).
- Own photo as cover: album page → "Use My Own Photo" → `uploadAlbumCoverPhoto`
  (`supabase.ts`). `src/services/coverPhoto.ts` crops to a centred
  square, max 1000×1000 JPEG, before upload to `album-covers/<user_id>/<record_id>.jpg`.
  Storage policies let signed-in users write only their own folder in that
  bucket. Background jobs never replace it (it's already in our storage).
- `isUsableCoverUrl()` — CSV imports left some `album_art_url = '#NAME?'`;
  treat anything not starting with https:// as missing.
- Deleting a record does not delete its stored cover file (small orphan files).
- **Show thumbnails, not originals — and never use paid image
  transformations.** The owner wants NO usage charges, so don't use
  Supabase's `/storage/v1/render/image/…` endpoint (billed per image; the
  feature should be switched off in Storage → Settings). Instead job
  `make-thumbs` (pg_cron, every minute, 8 per run, imagescript in Deno)
  stores `<path>.<version>.thumb.jpg` (covers 400×400, photos 256×256,
  ~36 KB) AND `<path>.<version>.sm.jpg` (half size, ~10 KB) next to each
  image used by a record or profile; `thumbUrl` picks .sm for covers shown
  at ≤ 110 px (Explore strips, list rows, cover wall); the version is
  the URL's `?v=` (covers) or `?t=` (profile photos), so replaced images get
  new thumbnails. RPC `thumbs_todo` lists what's missing; failures go to
  `thumb_failures` (3 tries). In the app use `AlbumArtImage` or `Thumb`
  (both fall back to the original until the thumbnail exists) — or
  `thumbUrl(url, displaySize)`, which returns the original when the display
  is bigger than the thumbnail.
- The Discogs token ships in the web bundle and is in `.env.example` in this
  public repo — treat it as public; rotate it if abused.

## CSV export / import (backups)

- Settings → Your collection → **Export to CSV (backup)** downloads
  `vinyly-<collection>-<date>.csv` with columns Artist, Album, Genre, Year,
  Label, Wish List (Yes/blank), Discogs ID, Cover URL, Added, fetched fresh
  from the database (`src/services/csvExport.ts`, browser download in
  `download.ts`). UTF-8 with a byte-order mark so Excel shows accents.
- **Import** reads those columns back (case-insensitive headers; only Artist
  and Album required, so plain Google Sheets exports still work) and skips
  albums already present (artist + album + collection/wish list). So
  re-importing a backup only adds what's missing. Tracklists aren't exported;
  the background job refills them.

## Listen + where to buy (every album)

- **Every album** (wish list or not, since Nov 30, 2026 — the owner wanted
  public-page visitors to be able to buy) shows a **"Listen:"** row:
  **Spotify** = a search link (`open.spotify.com/search/…`, opens the app on
  the search results — confirmed by the owner); **Apple Music** = the
  album's own page from edge function **`apple-music`** (verify_jwt off,
  public pages use it): iTunes Search API "<artist> <album>", strict match
  (same artist, same title ignoring "(Deluxe…)"/" - EP"), else the artist's
  full album list (`lookup?id=…&entity=album`; Apple's combined search
  misses some, e.g. Bon Iver – For Emma, Forever Ago, and finds nothing when
  the term has commas), else the artist's page; remembered in table
  `apple_music_links` (null re-tried after 7 days). Its search link
  (`music.apple.com/us/search?term=…`) is only the fallback — on iPhones it
  opens the Music app WITHOUT the search. ~60% of a random family sample
  matched an album, most misses are compilations/"Various". Order: **Apple
  Music first, then Spotify**, always (owner's choice). Clear bad
  entries with `delete from apple_music_links where key = …`. Plus a compact **"Buy:"** row (`src/components/BuyLinks.tsx`
  exports `BuyLinks` and `ListenLinks`; buy links built in
  `src/services/buyLinks.ts`) on the album page, the collection page's album
  view and (Listen only) the scan card, in this order: **Easy Street** (Easy Street
  Records, the family's favourite store, first by the owner's choice: its
  vinyl search `easystreetonline.com/Search?terms=<artist album>&availability=purchase&condition=any&formats=Vinyl`; the cloud
  environment can't reach that host, so it's untested from here), **Amazon**
  (CDs & Vinyl search + "vinyl"), **Discogs** (marketplace for the exact pressing,
  `/sell/release/<discogs_id>`, else a vinyl search). Plain links: no APIs,
  **no affiliate tags** (owner's choice). Walmart was removed (owner's choice). Exact Amazon product links would
  need Amazon's product API (Associates account with sales) — not used.

## Store mode (Nov 2026)

- **Every barcode scan shows an answer card first** (`ScanResultCard`), not
  the add form: cover (flips to the tracklist, looked up in the background),
  title, year · label, a **Listen:** row (Spotify + Apple Music search
  links, `ListenLinks`), then in order: gold **"On your wish list!"** with
  **I bought it!** (moves it to the collection → counts as a wish-list win),
  **"In your collection"** (this exact pressing = same `discogs_id`, else
  "a different pressing (yours: year · label)"), and the family's "Also in /
  Wanted by" chips (`WhoHasIt`, not linkable there). Add buttons (collection /
  wish list, the Add tab's choice first) only when you don't have it; they
  save straight away (cover copied in the background like manual add).
  **Scan next** keeps the camera running for a stack of records; "Not the
  right album? Search instead" opens the manual form prefilled. Unknown
  barcode → "Couldn't identify" + Search by name.
- Matching (`src/services/storeMode.ts`): `normMusic` = the database's
  `norm_music` (case, leading "The", punctuation) plus accent folding.
- **Shop tab** = Shopping List (`app/(tabs)/shopping.tsx`, URL `/shopping`;
  tabs are Collection, Add, **Shop**, Explore, Settings — promoted to a tab
  Nov 29 by the owner; the Add tab's "Going record shopping?" card was then
  removed to avoid two ways in; the scanner keeps a "Shopping list" button;
  the tab's header has a scan button, set in `(tabs)/_layout.tsx`): RPC
  `family_events` wish-list rows merged per album with who wants it (you
  first), sorted and lettered like record bins ("The Beatles" under B,
  Discogs " (3)" suffixes hidden), filter chips per person. **Checkboxes
  only on albums on YOUR wish list** (others' rows show a gift icon — you
  can't change other people's lists): a basket; when anything is ticked a
  bottom bar offers **I bought these!** (`markWishlistBought` per record:
  moves it to the collection, or, if you already own it — the unique index
  refuses the move — deletes the wish-list copy; then an **Undo** for 8 s
  that moves them back) and **Remove from wish list** (confirm, deletes, no
  undo). The owner chose this over a "found it" tick that did nothing. The
  list, basket and filter are saved in localStorage, so it opens offline
  ("Offline? Showing the list saved …"). No prices or purchase tracking (owner
  doesn't want them). The owner mostly buys new records, so barcode scanning
  is the main path and search is a secondary link.
- Testing the scanner headless: Chromium flags `--use-fake-device-for-media-stream
  --use-fake-ui-for-media-stream --use-file-for-fake-video-capture=<file>.y4m`
  with a video of a drawn EAN-13 (PIL + ffmpeg); e.g. 093624979357 = Rumours
  (2021 reissue), 8713748982881 = Bill Withers – Menagerie. Use the test
  account and delete any real-named albums afterwards.

## Fill in missing details (background job)

- pg_cron job `enrich-records` → edge function `enrich-records`, every minute,
  up to 4 albums missing year / label / genre / cover. Same `x-sync-secret`
  auth as sync-covers. Discogs token comes from Vault secret `discogs_token`
  via RPC `get_discogs_token` (rotate with `vault.update_secret`).
- Confident = linked `discogs_id`, or Discogs/MusicBrainz result with exactly
  the same artist + title after normalising (accents, case, punctuation,
  "The", "&") → **fills EMPTY fields only**, never overwrites. Year = the
  album's original year (Discogs master; else MusicBrainz first-release-date).
  Label = the matched pressing's own `labels[0]` (the family owns mostly US
  pressings; UK originals have different labels). Only if that pressing has
  no year or no label is the master's main_release label used instead.
  Never use search results' `label` field — it lists every company on the
  release (publishers, plants). Bootlegs ("Unofficial Release" format) are
  skipped. "Not On Label (…)" is stored as "Self-released". Close-but-not-exact → `record_enrichment` row with
  `status = 'suggested'` and a `suggestion`; owners accept/skip in
  `app/review.tsx` (RLS lets owners set only 'accepted'/'dismissed').
- Keyword fallback: when Discogs' strict artist/title search finds nothing
  (classical credits like "Brahms, The Juilliard String Quartet, …", split
  credits, spelling variants), a plain `q=artist album` search runs. In the
  job its result is ALWAYS a suggestion, ranked by the record's existing year
  and label; in the app it's used only for interactive "Search Discogs"
  (`keywordFallback: true`), never for automatic art lookups.
- Suggestions: close matches only; one title inside another counts only for
  titles ≥ 6 chars as whole words (so "HER" ≠ "I Used To Know Her").
- Most "can't find art" cases are data problems (typos, label in the artist
  field, series like Vinyl Moon that Discogs lists as artist "Various"). Fix
  the record, then delete its `record_enrichment` row so the job re-checks it.
- Each record is looked at once (`record_enrichment` row); errors retry ≤3 times.
  To re-check a record, delete its `record_enrichment` row.
- Check it: `select status, count(*) from record_enrichment group by 1;` and
  `select content from net._http_response order by id desc limit 5;`

## Design system (Nov 2026)

- **One look everywhere:** dark navy (`colors.bg`), dark cards, covers first,
  sky-blue accent, **gold = wish list**, red only for destructive actions.
  All colours, sizes, header options and widths come from `src/theme.ts`;
  don't hard-code hex colours in screens.
- Headers: `headerOptions` from the theme (no hairline, chevron-only back).
  Stack pages use `...backTo('<fallback>')` (`src/components/HeaderBack.tsx`)
  so the back chevron is there even after a reload, when the stack has no
  history (the built-in one vanished). It goes back within its own stack,
  else to the fallback (Stats → /home, Review and Group → /account (the Settings tab),
  Scan/Manual → /add, Privacy/Terms → /). Add it to any new stack page.
  **`?from=/path`**: a screen opened from another tab returns there (the Shop
  tab's scan button opens `/add/scan?from=/shopping`; the scanner passes
  `from` on to the manual form) and resets its own stack to its first screen.
  It's read from the stack's navigation state, not the search-param hooks
  (they kept a stale `from` in the header after tab switches).
- The scanner's camera runs only while the scan screen is focused
  (`useFocusEffect`), so switching tabs turns it off.
- Public page opened with `&a=<record>` (Shop tab, Recent Activity): closing
  that album's sheet goes back (`router.back()`) to where you came from;
  opened directly from a link (no history) it just closes. A "who has it"
  chip in the sheet navigates on without going back.
  The Add tab's header comes from its own stack (no double header).
- **Type scale** (`type` in the theme): hero 26 (album page / public page
  name), title 22 (one big in-page title), heading 17 (= header titles;
  section headings like Wish List, Leaderboard, Recent Activity; dialog and
  empty-state titles), cardTitle 16, body 16, secondary 14, caption 12,
  `section` 12 uppercase label. Section headings are never bigger than the
  screen title. Use the tokens instead of ad-hoc font sizes.
- Section headings on Collection and the public page: title case, count
  beside the title. Small uppercase labels (`type.section`) are for grouped
  settings-style sections (Settings, Stats, Tracklist).
- Desktop widths: `column()` (720 px) for forms/settings/legal,
  `MAX_WIDTH_WIDE` (1100 px) for the Collection grid and public page.
- Album page (`app/collection/[id].tsx`): cover hero with a CSS glow
  (`HeroGlow.tsx`) and the flip cover, one primary action ("I bought
  this!" for wish-list albums), buy links (no "On your wish list" badge:
  the owner found it noise; the action says it); occasional actions in the header's ⋯
  menu; editing has Cancel/Save in the header.
- Covers flip to show the tracklist (`FlipCover.tsx`, CSS 3D; tap, click,
  Enter or Space; cross-fade with "reduce motion") on
  the album page and the public page's album sheet. The owner's back has a
  "Find tracklist" button (no button for visitors, who can't save). The back
  of the cover is the ONLY tracklist view (the owner removed the separate
  tracklist card/list as redundant). `TrackList` renders tracks grouped by side.
- Shared bits: `EmptyState`, `Thumb`, `AlbumArtImage` (dark placeholder with
  a disc icon, fade-in), `BuyLinks`, cover tiles lift on hover (web).
- **`Alert.alert` does nothing on web.** Use `notify()` / `confirmThen()` from
  `src/services/notify.ts`, or an in-page dialog. (It had silently broken
  "I bought this!", duplicate confirmations and many Settings messages.)
- Settings keeps "Delete Entire Catalog" and "Delete My Account" in a red
  Danger Zone, always the LAST section (Sign out lives under Account). The
  old "Fetch Missing Art" / "Refresh All Art" buttons and the "Album details"
  status section were removed (owner, Nov 30 2026): the background jobs fill
  covers and details, each album's ⋯ menu can refresh its own art, and the
  job numbers are in the admin Jobs tab. An admin "re-fetch every cover for
  a collection" would need a replace mode in the job; build only if needed.

## Sign-in pages (Nov 2026)

- Sign in, create account, forgot and reset password share `AuthShell`
  (`src/components/AuthShell.tsx`): a slowly drifting wall of album covers
  (`CoverWall.tsx`, CSS animation, still with "reduce motion", fades in
  after load) behind a frosted card; wide screens (≥ 900 px, decided after
  mount to avoid hydration #418) add a pitch beside it, phones show it under
  the card. Covers come from RPC `cover_wall` (anon allowed, security
  definer → only collections with a public link, i.e. opted in; round-robin
  across collections so the big one doesn't fill the wall; thumbnails only).
- "See an example collection →" opens `/c?u=example` (`EXAMPLE_HREF` in
  `AuthShell.tsx`): `c.tsx` asks RPC `example_collection()` for the site
  owner's (app_admins) current public link name and replaces the URL, so
  renaming or re-toggling the link never breaks it (it broke twice by hand-
  kept slugs). With the owner's public link off it shows "not found".
- `PasswordField` = password box with a show/hide eye.

## Landing page + SEO (Nov 30, 2026)

- `/` (`app/index.tsx`) is a pre-rendered landing page: hero over the cover
  wall, How it works, four example flows with drawn mock screens
  (`src/components/landing/Mocks.tsx`: theme colours, made-up people, no
  screenshots to maintain), features, Private by default, FAQ, final CTA,
  footer. Rows wrap with flexBasis, so no width checks (no #418). A browser
  with a saved Supabase session gets the splash and goes into the app
  (`afterSignInPath()`); the recovery-hash hand-off to /auth/reset stays.
  `/` is in `PUBLIC_PAGES`. The manifest's `start_url` is `/home`.
- **Covers are built in, not live** (owner's choice, Nov 30 2026: the
  marketing page must not depend on any collection or the database). 40
  albums the owner owns (mostly 2000s+, some classics) are listed in
  `scripts/landing/albums.json`; `python3 scripts/landing/build.py` (run by
  hand only when the owner asks for a new set) downloads them once and writes
  optimized WebP copies (128 px ~2.5 KB, 320 px ~11 KB, content-hashed names)
  to `public/landing/` plus `src/components/landing/covers.ts`. The mocks
  (`LANDING_ALBUMS[n]`) and the hero's cover wall (`CoverWall staticCovers`)
  use them, so they're in the pre-rendered HTML; the scan card's cover loads
  with high priority. The only network calls on `/` are the saved-session
  check (signed-in visitors) — none for visitors. The sign-in pages' cover
  wall is still live (`cover_wall`).
- **Data credits** (`src/components/DataCredits.tsx`): linked Discogs /
  MusicBrainz / Cover Art Archive credit + Discogs' not-affiliated notice
  (checked against Discogs' API terms by the owner, Nov 30 2026) in the landing
  footer and Settings → About; Terms has "Album Information and Cover Art".
- Claims to keep true: "free" (the owner removed "no ads" to keep ads
  possible; don't promise no ads or no affiliate links). The FAQ
  text is also the FAQPage JSON-LD (one array), so edit it in one place.
- `src/components/Seo.tsx` (`expo-router/head`): title, description,
  canonical, Open Graph/Twitter tags, optional JSON-LD and noindex, written
  into the static HTML. Used on /, sign in, sign up, privacy, terms; `/c`
  and `/join` are noindex (/c sets the tab title to the collection name once
  loaded). Add `<Seo>` to any new public page and to `public/sitemap.xml`.
- `public/robots.txt` (app paths disallowed), `sitemap.xml`, `llms.txt`
  (plain-text summary for AI assistants; keep it in step with features),
  `og-image.png` (share picture, made by `python3 scripts/og-image.py`).
- **Google Search Console: set up by the owner Dec 1, 2026** (sitemap
  submitted as the full URL `https://vinyly.ai/sitemap.xml` — a Domain
  property has no URL prefix, so plain `sitemap.xml` is "invalid"). Bing
  Webmaster Tools can import from it in one click (not done yet).

## Explore: Leaderboard, Recent Activity + "who has it" (Nov 2026)

- Explore = a group header ("Jones Family & Friends · 5 people · Invite" →
  Settings → Group; without a group, a "You're not in a group yet" prompt),
  then your group's collections (yours first, **no "You" label** — owner's
  request), then "Recent Activity": newest albums in your group (RPC
  `family_events`), grouped one row per person
  per day per collection/wish list (`src/services/activity.ts`), first 5
  groups + "Show more". No date cutoff (family adds are rare). Tapping a
  cover opens your album page, or `/c?id=<user id>&a=<record id>` which opens
  that album's sheet on their collection page.
- "Who has it" chips (`WhoHasIt`, RPC `who_has(artist, album, exclude_user)`):
  "Also in …" (owned) / "Wanted by …" (wish list, gold) on the album page
  and the public album sheet. Matching uses `norm_music()` (case,
  punctuation, leading "The"). Only your group appears.
- `public_collection` returns the owner's `user_id` (to exclude them from
  who-has).
- **Leaderboard** (above Recent Activity; not "Family" — not everyone is
  family) and **milestone posts** in the
  feed, computed in `src/services/leaderboard.ts` from RPC `family_events`
  (every album in your group; the feed and the Shop tab use it too).
  Designed so small collections can win: Top collector (albums added to a
  collection this calendar month), Hot streak (consecutive Mon–Sun weeks with
  an addition; still alive if the last one was last week), Wish-list wins
  (wish → collection moves this year, from `records.moved_from_wishlist_at`,
  set by trigger `track_wishlist_move`; counting started Nov 2026, no history
  before). Milestones: collection size 10/25/50/100/250/500 (highest per day,
  so CSV imports post once) and "X also owns Y — Z had it first". Phones show
  the three competitions stacked.

## Performance notes

- Explore = one RPC `shared_collections()` (your group); a collection page =
  one RPC `public_collection(slug)` or `member_collection(id)` (no
  tracklists; the album sheet fetches one with `fetchTracklist` → RPC
  `collection_tracklist`). Results are cached in memory for the tab (instant
  back/forward); group changes clear the caches.
- `getCurrentUser()` reads the saved session (no network). Don't switch it
  back to `auth.getUser()`, which costs a round trip on every screen.
- Settings' share switch caches the last known link name in the persisted
  store (`shareSlug`) and flips optimistically; it's hidden until known.
  Turning it on picks a FREE link name: slugified collection name, then
  "-2", "-3"… (new accounts are all "My Record Collection", so
  `myrecordcollection` is taken — the switch used to fail and flip back off
  with no way to pick another name; fixed Nov 30 2026).
- **Bundle size** (sign-in page JS ~675 → ~413 KB gzip, Nov 2026):
  import icons as `import Ionicons from '@expo/vector-icons/Ionicons'` (the
  package root bundles every icon set's glyph map); the web barcode scanner
  loads zxing through ONE dynamic import (`src/services/barcodeDecoder.ts`)
  — two separate `import()`s made a shared "__common" chunk that Expo loads
  on every page. Check what a page loads with
  `grep -o '<script[^>]*src="[^"]*"' dist/auth/login.html` after an export.
- The sign-in cover wall waits for page load + browser idle, shows 24 small
  covers, and falls back to the 400 px copy if a small one is missing.
- **Icon font is trimmed**: `assets/fonts/Ionicons-subset.ttf` (19 KB, only
  the icons the code mentions; the full font is 390 KB), registered in
  `_layout.tsx` as "ionicons". **After using a new icon run
  `pip install fonttools && node scripts/icons.js build`** and commit both
  files in `assets/fonts/`. `deploy:web` runs `scripts/icons.js check` first
  and fails if an icon is missing (it would otherwise render blank).
- The Collection list (`fetchAllRecords`) leaves out tracklists (~70% of a
  big collection's data). On a record, `tracklist` undefined = not loaded;
  the album page loads it with `fetchSavedTracklist` (null = never looked up
  → it looks one up). `setRecords` keeps already-loaded tracklists for
  unchanged records (same `updated_at`).
- The profile (collection name/photo) is fetched once per page load:
  `fetchUserProfileById` shares one request for 30 s (cleared by
  `updateUserProfile`), and `_layout.tsx` loads it once per user (Supabase
  also fires SIGNED_IN whenever the tab regains focus).
- Every Supabase request has a time limit (`timedFetch` in `supabase.ts`:
  20 s database/auth, 90 s storage/functions), so a bad connection shows an
  error instead of an endless spinner. Supabase errors are plain objects, not
  `Error`s: show them with `errorMessage(e, fallback)` from `notify.ts`.

## Gotchas

- **The live site must only ever be deployed from GitHub `main`.** In 2026,
  features (public sharing, stats) were deployed from a laptop without being
  committed; the first deploy from GitHub wiped them and they had to be
  rebuilt. Never deploy uncommitted work.
- The web build is a **static export**: only pre-rendered pages exist on EAS
  Hosting, so dynamic paths (`/c/<slug>`, `/collection/<id>`) 404 when opened
  directly. Anything people open from a link must be a static route with query
  params (that's why sharing is `/c?u=<slug>`).

- Auth on web has been fiddly (see March 2026 commits): don't call `getUser()`
  or `await` inside the `onAuthStateChange` callback — it blocks Supabase's
  event queue and caused spinning/blank pages. Keep that callback synchronous.
- `babel.config.js` rewrites `import.meta` because Zustand devtools breaks
  Metro's web bundle otherwise. Don't remove it.
- Password reset: `auth/forgot.tsx` sends the email with
  `redirectTo: <origin>/auth/reset`; `auth/reset.tsx` sets the new password.
  `_layout.tsx` must never redirect away from `/auth/reset` (the user arrives
  signed in), and handles `PASSWORD_RECOVERY`. Supabase Auth → URL
  Configuration needs Site URL `https://vinyly.ai` and `https://vinyly.ai/**`
  in Redirect URLs, or reset links fall back to the Site URL.
- Static web pages are pre-rendered without the URL, so don't read
  `window.location` during render (hydration error #418) — read it in an
  effect.
- `_layout.tsx` registers the (trimmed) Ionicons font with `useFonts` so icons
  pre-render with their glyphs; without it every page with an icon threw hydration error #418. Use
  only Ionicons, or register any other icon font there too. (A dev-only
  warning about the header title's maxWidth remains; it's harmless.)
- `app/+html.tsx` is the HTML shell of every page (Expo's default plus:
  apple-touch-icon / manifest / favicon from `public/`, theme colour,
  `viewport-fit=cover`, `black-translucent` status bar (recent iOS ignores
  "black" and always draws a web app under the status bar), and in
  `display-mode: standalone` only, html/body/#root height 100vh (100% came
  out one status bar short → gap under the tab bar).
- **SafeAreaView edges: always use `SAFE_NONE` / `SAFE_TOP` / `SAFE_BOTTOM`
  from the theme, never `edges={['bottom']}`.** react-native-safe-area-context
  5.x on web pads edges missing from an array anyway, so `['bottom']` padded
  the top too: an empty band under every header in the iPhone home-screen web
  app (invisible in browsers, where insets are 0). Tab screens: SAFE_NONE;
  stack screens without the tab bar: SAFE_BOTTOM; Collection / public page
  (no header): SAFE_TOP. Keep `ScrollViewStyleReset` in it. Screens without a stack
  header must use `SafeAreaView` (top edge) to stay clear of the notch.
  Icons in `public/` are made from `assets/icon.png`; phones cache home-screen
  icons, so after changing them remove and re-add the bookmark.
- Supabase's built-in email only reaches org members and is heavily rate
  limited; that's why custom SMTP (Resend) is configured — keep it.

## Working with the owner

The owner isn't a full-time developer and may come back after long gaps.
Explain dashboard steps (Supabase, Expo) click by click, give SQL ready to
paste, and keep this file up to date when decisions or setup change.
After opening a PR, ask "Merge PR #N?" with the question tool (options
"Merge it" / "Not yet") so the owner can tap instead of typing "merge it";
merge only on their answer.
