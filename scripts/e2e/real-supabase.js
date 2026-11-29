// End-to-end checks of the built web app against the REAL Supabase project.
// Reads real data (the Jones family's shared page, $REAL_SLUG) and writes ONLY as the test
// account (see "Testing against real Supabase" in CLAUDE.md).
//
//   npx expo export --platform web && npx expo serve --port 8099 &
//   TEST_EMAIL=vinyly-test@example.com TEST_PASSWORD=... node scripts/e2e/real-supabase.js
//
// Needs Playwright (preinstalled in Claude cloud sessions) and network access
// to ppbwntqurqzibrbtmvvb.supabase.co. Screenshots go to $SHOTS (default /tmp).
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8099';
const SHOTS = process.env.SHOTS || '/tmp';
const REAL_SLUG = process.env.REAL_SLUG || 'jonesfamilycollection';
const env = { TEST_EMAIL: process.env.TEST_EMAIL, TEST_PASSWORD: process.env.TEST_PASSWORD };
if (!env.TEST_EMAIL || !env.TEST_PASSWORD) { console.error('Set TEST_EMAIL and TEST_PASSWORD'); process.exit(2); }
const results = []; const check = (n, ok, x = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x && !ok ? ' — ' + x : ''}`);
const text = async p => (await p.innerText('body')).replace(/\s+/g, ' ');
(async () => {
  const browser = await chromium.launch();
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage(); p.writes = [];
    p.on('pageerror', e => results.push('PAGEERROR ' + e.message.slice(0, 90)));
    // RPCs are read-only functions called with POST; they aren't writes.
    p.on('request', r => { if (r.url().includes('supabase.co/rest') && !r.url().includes('/rest/v1/rpc/') && r.method() !== 'GET') p.writes.push(r.method() + ' ' + new URL(r.url()).pathname + ' ' + (r.postData() ?? '')); });
    return p;
  };

  // 1. Real public page, signed out (read-only)
  let p = await newPage();
  await p.goto(BASE + '/c?u=' + REAL_SLUG); await p.waitForTimeout(5000);
  let t = await text(p);
  check('real shared page shows Jones Family Collection with album count', t.includes('Jones Family Collection') && /\d+ albums/.test(t), t.slice(0, 160));
  check('no writes from public page', p.writes.length === 0, p.writes.join('\n'));
  await p.screenshot({ path: SHOTS + '/real-public.png' });
  await p.goto(BASE + '/c?u=no-such-collection-xyz'); await p.waitForTimeout(4000);
  check('unknown slug → not found', (await text(p)).includes('Collection not found'));

  // 2. Test account: login, home, stats
  p = await newPage();
  await p.goto(BASE + '/auth/login'); await p.waitForTimeout(2000);
  await p.getByPlaceholder('Email').fill(env.TEST_EMAIL); await p.getByPlaceholder('Password').fill(env.TEST_PASSWORD);
  await p.getByText('Sign In', { exact: true }).click(); await p.waitForTimeout(6000);
  t = await text(p);
  check('test login → home with test collection', new URL(p.url()).pathname === '/home' && t.includes('Vinyly Test Collection') && /my collection\s*23/i.test(t), p.url() + ' ' + t.slice(0, 200));
  await p.getByLabel('Collection stats').click(); await p.waitForTimeout(3000);
  t = await text(p);
  check('stats: 23 albums, 18 artists, 9 genres, 3 on wish list', /23\s*Albums/.test(t) && /18\s*Artists/.test(t) && /9\s*Genres/.test(t) && /3\s*On wish list/.test(t), t.slice(0, 200));
  check('stats: decade note (3 without year)', t.includes('3 of 23 albums have no release year'), t.slice(t.indexOf('BY DECADE'), t.indexOf('BY DECADE') + 400));
  check('stats: facts from real data', t.includes('Oldest release') && t.includes('1959') && t.includes('Newest release') && t.includes('2013') && t.includes('Self-titled albums'), t.slice(t.indexOf('FUN FACTS'), t.indexOf('FUN FACTS') + 500));
  await p.screenshot({ path: SHOTS + '/real-stats.png' });

  // 3. Social page hides the test account, shows family
  await p.goto(BASE + '/social'); await p.waitForTimeout(4000);
  t = await text(p);
  // The collections list (above "Recently Added"; the feed includes your own additions).
  const list = t.split('Family Leaderboard')[0].split('Recently Added')[0];
  check('Explore lists shared family collections, not the (private) test account', list.includes('Jones Family Collection') && !list.includes('Vinyly Test Collection'), list.slice(0, 300));
  check('Explore shows Recently Added and the Family Leaderboard', t.includes('Recently Added') && t.includes('Family Leaderboard'));
  check('Explore tells the test account its collection is private', t.includes('Your collection is private'));

  // 4. Sharing on the test account, against the real unique index
  await p.goto(BASE + '/account'); await p.waitForTimeout(4000);
  check('sharing starts off', (await text(p)).includes('Your collection is private'));
  await p.getByRole('switch').click(); await p.waitForTimeout(2500);
  t = await text(p);
  check('turn on → slug vinylytestcollection', (await p.getByPlaceholder('jonesfamily').inputValue()) === 'vinylytestcollection' && t.includes('Sharing is on'), t.slice(0, 200));
  await p.getByPlaceholder('jonesfamily').fill(REAL_SLUG); await p.getByText('Save Link Name').click(); await p.waitForTimeout(2500);
  check('real unique index rejects the family link name', (await text(p)).includes('already taken'));
  await p.getByPlaceholder('jonesfamily').fill('vinyly-test'); await p.getByText('Save Link Name').click(); await p.waitForTimeout(2500);
  check('rename to vinyly-test saved', (await text(p)).includes('Link name saved'));
  const anon = await newPage();
  await anon.goto(BASE + '/c?u=vinyly-test'); await anon.waitForTimeout(4000);
  t = await text(anon);
  check('signed-out visitor sees test collection', t.includes('Vinyly Test Collection') && t.includes('23 albums'), t.slice(0, 150));
  await p.getByRole('switch').click(); await p.waitForTimeout(2500);
  check('turn off', (await text(p)).includes('Sharing is off'));
  await anon.reload(); await anon.waitForTimeout(4000);
  check('after turning off, link → not found', (await text(anon)).includes('Collection not found'));
  check('all writes were to user_profiles only', p.writes.every(w => w.includes('/rest/v1/user_profiles')), p.writes.join('\n'));

  console.log(results.join('\n'));
  await browser.close();
  process.exitCode = results.some(r => r.startsWith('FAIL')) ? 1 : 0;
})();
