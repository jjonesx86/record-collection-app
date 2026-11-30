// End-to-end checks of the built web app against the REAL Supabase project.
// Reads real data (the Jones family's shared page, $REAL_SLUG) and writes ONLY as the test
// account (see "Testing against real Supabase" in CLAUDE.md).
//
//   npx expo export --platform web && npx expo serve --port 8099 &
//   TEST_EMAIL=vinyly-test@example.com TEST_PASSWORD=... \
//   TEST2_EMAIL=vinyly-test2@example.com TEST2_PASSWORD=... node scripts/e2e/real-supabase.js
//
// The two test accounts form "Vinyly Test Group" (test account = owner);
// section 5 removes the friend, re-invites them, renames, resets the invite
// link and hands ownership back and forth, ending where it started.
//
// Needs Playwright (preinstalled in Claude cloud sessions) and network access
// to ppbwntqurqzibrbtmvvb.supabase.co. Screenshots go to $SHOTS (default /tmp).
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8099';
const SHOTS = process.env.SHOTS || '/tmp';
// The owner's public link and collection name (they change: check
// user_profiles if the first check fails).
const REAL_SLUG = process.env.REAL_SLUG || 'megandjeffscollection';
const REAL_NAME = process.env.REAL_NAME || "Meg and Jeff's Collection";
const env = {
  TEST_EMAIL: process.env.TEST_EMAIL, TEST_PASSWORD: process.env.TEST_PASSWORD,
  TEST2_EMAIL: process.env.TEST2_EMAIL, TEST2_PASSWORD: process.env.TEST2_PASSWORD,
};
if (!env.TEST_EMAIL || !env.TEST_PASSWORD || !env.TEST2_EMAIL || !env.TEST2_PASSWORD) {
  console.error('Set TEST_EMAIL, TEST_PASSWORD, TEST2_EMAIL and TEST2_PASSWORD'); process.exit(2);
}
const results = []; const check = (n, ok, x = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x && !ok ? ' — ' + x : ''}`);
const text = async p => (await p.innerText('body')).replace(/\s+/g, ' ');
(async () => {
  const browser = await chromium.launch();
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage(); p.writes = [];
    p.on('pageerror', e => results.push('PAGEERROR ' + e.message.slice(0, 90)));
    p.on('dialog', d => d.accept()); // confirmThen() uses window.confirm
    // RPCs are read-only functions called with POST; they aren't writes.
    p.on('request', r => { if (r.url().includes('supabase.co/rest') && !r.url().includes('/rest/v1/rpc/') && r.method() !== 'GET') p.writes.push(r.method() + ' ' + new URL(r.url()).pathname + ' ' + (r.postData() ?? '')); });
    return p;
  };

  // 1. Real public page, signed out (read-only)
  let p = await newPage();
  await p.goto(BASE + '/c?u=' + REAL_SLUG); await p.waitForTimeout(5000);
  let t = await text(p);
  check("real shared page shows the owner's collection with album count", t.includes(REAL_NAME) && /\d+ albums/.test(t), t.slice(0, 160));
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

  // 3. Explore shows your group only (the test group), never the family
  await p.goto(BASE + '/explore'); await p.waitForTimeout(4000);
  t = await text(p);
  // The collections list (above the Leaderboard / Recent Activity).
  const list = t.split('Leaderboard')[0].split('Recent Activity')[0];
  check('Explore lists the test group, not the family', list.includes('Vinyly Test Friend') && list.includes('Vinyly Test Collection') && !list.includes(REAL_NAME), list.slice(0, 300));
  check('Explore shows the group header', /Vinyly Test Group\s*· 2 people/.test(t), t.slice(0, 200));
  check('Explore shows the Leaderboard and Recent Activity', t.includes('Recent Activity') && t.includes('Leaderboard'));

  // 4. Public link on the test account, against the real unique index
  await p.goto(BASE + '/account'); await p.waitForTimeout(4000);
  check('public link starts off', (await text(p)).includes('Turn on for a link you can send to people without an account'));
  await p.getByRole('switch').click(); await p.waitForTimeout(2500);
  t = await text(p);
  check('turn on → slug vinylytestcollection', (await p.getByLabel('Link name').inputValue()) === 'vinylytestcollection' && t.includes('Public link is on'), t.slice(0, 200));
  await p.getByLabel('Link name').fill(REAL_SLUG); await p.getByText('Save', { exact: true }).click(); await p.waitForTimeout(2500);
  check('real unique index rejects the family link name', (await text(p)).includes('already taken'));
  await p.getByLabel('Link name').fill('vinyly-test'); await p.getByText('Save', { exact: true }).click(); await p.waitForTimeout(2500);
  check('rename to vinyly-test saved', (await text(p)).includes('Link name saved'));
  const anon = await newPage();
  await anon.goto(BASE + '/c?u=vinyly-test'); await anon.waitForTimeout(4000);
  t = await text(anon);
  check('signed-out visitor sees test collection', t.includes('Vinyly Test Collection') && t.includes('23 albums'), t.slice(0, 150));
  await p.getByRole('switch').click(); await p.waitForTimeout(2500);
  check('turn off', (await text(p)).includes('Public link is off'));
  await anon.reload(); await anon.waitForTimeout(4000);
  check('after turning off, link → not found', (await text(anon)).includes('Collection not found'));
  check('all writes were to user_profiles only', p.writes.every(w => w.includes('/rest/v1/user_profiles')), p.writes.join('\n'));

  // 5. Groups: owner (test account) and friend (test account 2)
  const signIn = async (page, email, password) => {
    await page.goto(BASE + '/auth/login'); await page.waitForTimeout(2000);
    await page.getByPlaceholder('Email').fill(email); await page.getByPlaceholder('Password').fill(password);
    await page.getByText('Sign In', { exact: true }).click(); await page.waitForTimeout(5000);
  };
  const friend = await newPage();
  await signIn(friend, env.TEST2_EMAIL, env.TEST2_PASSWORD);
  await friend.goto(BASE + '/shopping'); await friend.waitForTimeout(4000);
  check("friend's Shop tab shows the owner's wish list, not the family's", (await text(friend)).includes('Zz Test Album 18') && !(await text(friend)).includes('Menagerie'));

  await p.goto(BASE + '/group'); await p.waitForTimeout(4000);
  t = await text(p);
  check('Group page: name, 2 people, invite link', t.includes('Vinyly Test Group') && t.includes('2 people') && /join\?code=[A-Z0-9]{10}/.test(t), t.slice(0, 300));
  const code1 = /join\?code=([A-Z0-9]{10})/.exec(t)[1];
  // Owner opens the friend's collection from Explore (no public link needed)
  await p.goto(BASE + '/explore'); await p.waitForTimeout(4000);
  await p.getByLabel('Open Vinyly Test Friend').click(); await p.waitForTimeout(4000);
  t = await text(p);
  check("owner opens the friend's collection (/c?id=)", new URL(p.url()).searchParams.get('id') && t.includes('Vinyly Test Friend') && t.includes('Zz Friend Album 1'), p.url() + ' ' + t.slice(0, 150));

  // Remove the friend
  await p.goto(BASE + '/group'); await p.waitForTimeout(4000);
  await p.getByLabel('Manage Vinyly Test Friend').click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Remove', exact: true }).click(); await p.waitForTimeout(3000);
  check('owner removes the friend', (await text(p)).includes('Vinyly Test Friend was removed') && (await text(p)).includes('1 person'));
  await friend.goto(BASE + '/explore'); await friend.waitForTimeout(4000);
  t = await text(friend);
  check('removed friend: not in a group, sees only their own collection', t.includes("You're not in a group yet") && !t.includes('Vinyly Test Collection'), t.slice(0, 250));

  // Rejoin through the invite link, starting signed out
  const guest = await newPage();
  await guest.goto(BASE + '/join?code=' + code1); await guest.waitForTimeout(4000);
  t = await text(guest);
  check('invite link signed out: group name + sign up / sign in', t.includes('Join Vinyly Test Group') && t.includes('Create an account') && t.includes('sign in'), t.slice(0, 200));
  await guest.getByText('I have an account: sign in').click(); await guest.waitForTimeout(2000);
  await guest.getByPlaceholder('Email').fill(env.TEST2_EMAIL); await guest.getByPlaceholder('Password').fill(env.TEST2_PASSWORD);
  await guest.getByText('Sign In', { exact: true }).click(); await guest.waitForTimeout(6000);
  check('after signing in, back on the invite page', new URL(guest.url()).pathname === '/join' && (await text(guest)).includes('Join Vinyly Test Group?'), guest.url());
  await guest.getByRole('button', { name: 'Join Vinyly Test Group', exact: true }).click(); await guest.waitForTimeout(5000);
  t = await text(guest);
  check('joined → Explore shows the group again', new URL(guest.url()).pathname === '/explore' && t.includes('Vinyly Test Collection') && /Vinyly Test Group\s*· 2 people/.test(t), guest.url() + ' ' + t.slice(0, 200));

  // Owner: rename, reset the invite link, hand ownership over and back
  await p.goto(BASE + '/group'); await p.waitForTimeout(4000);
  await p.getByLabel('Rename group').click(); await p.locator('input[aria-label="Group name"]').fill('Vinyly Test Group Renamed');
  await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(3000);
  check('owner renames the group', (await text(p)).includes('Vinyly Test Group Renamed'));
  await p.getByLabel('Rename group').click(); await p.locator('input[aria-label="Group name"]').fill('Vinyly Test Group');
  await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(3000);
  await p.getByText('Reset invite link').click(); await p.waitForTimeout(3000);
  t = await text(p);
  const code2 = /join\?code=([A-Z0-9]{10})/.exec(t)?.[1];
  check('reset invite link → new code', !!code2 && code2 !== code1 && t.includes('The old one no longer works'));
  await guest.goto(BASE + '/join?code=' + code1); await guest.waitForTimeout(4000);
  check('old invite link no longer works', (await text(guest)).includes("This invite link doesn't work"));
  await p.getByLabel('Manage Vinyly Test Friend').click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Make owner', exact: true }).click(); await p.waitForTimeout(3000);
  check('owner hands ownership to the friend', (await text(p)).includes('Vinyly Test Friend is now the owner') && (await p.getByLabel('Rename group').count()) === 0);
  await friend.goto(BASE + '/group'); await friend.waitForTimeout(4000);
  await friend.getByLabel('Manage Vinyly Test Collection').click(); await friend.waitForTimeout(500);
  await friend.getByRole('button', { name: 'Make owner', exact: true }).click(); await friend.waitForTimeout(3000);
  check('…and the friend hands it back', (await text(friend)).includes('Vinyly Test Collection is now the owner'));

  console.log(results.join('\n'));
  await browser.close();
  process.exitCode = results.some(r => r.startsWith('FAIL')) ? 1 : 0;
})();
