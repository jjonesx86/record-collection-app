# Vinyly — family vinyl record collection app

Live at **https://vinyly.ai**. Users sign up, catalog their records (by barcode scan,
Discogs search, manual entry or CSV import), keep a wish list, and browse other
users' collections.

## Direction (decided Nov 2026)

**Web only from now on.** The codebase is Expo / React Native and still contains
iOS and Android support (EAS build profiles, `*.tsx` native files alongside
`*.web.tsx` twins, an APK download link in `app/upload.tsx`). Don't spend effort
on native platforms. Native-only code can be removed later, once the web app is
stable — ask before deleting it.

## Stack

- **Expo SDK 54**, React 19, React Native Web, **Expo Router** (file-based routes in `app/`, typed routes on)
- **Supabase**: auth, Postgres, storage (`profile-images` bucket), one edge function
- **Zustand** for client state (`src/store/collectionStore.ts`)
- **Discogs API** for album lookup (`src/services/discogs.ts`)
- **@zxing/browser** for barcode scanning on web (`app/(tabs)/add/scan.web.tsx`)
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
classic-script bundles). The original was never committed; it was recreated in
Nov 2026. A clean build normally has nothing for it to fix.

## Environment

Copy `.env.example` to `.env`. Variables (all `EXPO_PUBLIC_*`, so they ship in
the browser bundle — never put a secret here):

- `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_DISCOGS_TOKEN`

The Supabase service-role key must never be used in app code.

## Layout

```
app/
  _layout.tsx           root stack; Supabase auth listener + web redirects (fragile — see below)
  index.tsx             entry; routes to /home or /auth/login
  auth/login.tsx, auth/signup.tsx
  (tabs)/home.tsx       the user's collection
  (tabs)/explore.tsx    search/browse
  (tabs)/add/           index, manual, scan (+ scan.web)
  (tabs)/account.tsx    profile, email/password change, sign out
  collection/[id].tsx   record detail / edit / delete / move wishlist→collection
  social.tsx            other users' collections
  upload.tsx            CSV import, profile image
  privacy.tsx, terms.tsx
src/
  services/supabase.ts  ALL database/auth/storage calls go through here
  services/discogs.ts, csvImport.ts, fileSystem(.web).ts
  hooks/                useCollection, useDiscogs, useSearch, useCamera(.web)
  store/                zustand store, selectors, storage(.web)
  components/           RecordCard, SearchBar, AlbumArtImage(.web), DiscogsResultsPicker
  types/index.ts        VinylRecord, Discogs types
supabase/
  schema.sql            reference schema (run manually in SQL Editor; may lag the live DB)
  migrate_to_multiuser.sql, delete_test_user.sql
  functions/sms-lookup/ edge function: answers "do we have X by Y" texts
```

Platform-specific files use the `.web.tsx` / `.web.ts` suffix; on web, those are
the ones that matter.

## Database (Supabase project `ppbwntqurqzibrbtmvvb`)

- `records`: id, user_id → auth.users, artist, album, genre, album_art_url,
  discogs_id, year, label, is_wishlist, created_at, updated_at.
  Unique per (user_id, lower(artist), lower(album), is_wishlist).
- `user_profiles`: user_id (PK), collection_name, profile_image_url, timestamps.
- RLS is on: users read/write only their own rows. If social features need to
  read other users' data, check the live policies in the dashboard first —
  `schema.sql` may not reflect them.
- There is no migrations tooling; schema changes are SQL run by hand in the
  Supabase SQL Editor. When changing the schema, update `schema.sql` too and
  give the user the SQL to run.

## Gotchas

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
- Supabase's built-in email only reaches org members and is heavily rate
  limited; real users need custom SMTP configured.

## Working with the owner

The owner isn't a full-time developer and may come back after long gaps.
Explain dashboard steps (Supabase, Expo) click by click, give SQL ready to
paste, and keep this file up to date when decisions or setup change.
