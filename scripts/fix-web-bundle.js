#!/usr/bin/env node
/**
 * Post-export check/fix for the web build, run by `npm run deploy:web`
 * between `expo export --platform web` and `eas deploy`.
 *
 * Why: Metro loads the web bundles as classic <script defer> tags, not ES
 * modules, so any `import.meta` left in the output is a SyntaxError and the
 * whole site renders blank. Zustand's devtools middleware uses
 * `import.meta.env.MODE`. babel.config.js already rewrites `import.meta` at
 * build time; this script is the safety net in case a dependency's code
 * slips past Babel. It replaces any remaining occurrences with the same
 * stand-in the Babel plugin uses.
 *
 * The original version of this script was never committed; this was
 * recreated in Nov 2026 from the build's known failure mode.
 */
const fs = require('fs');
const path = require('path');

const DIST = path.join(__dirname, '..', 'dist');
const JS_DIR = path.join(DIST, '_expo', 'static', 'js');
const REPLACEMENT = '({ env: { MODE: "production" } })';

function fail(msg) {
  console.error(`fix-web-bundle: ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  fail('dist/index.html not found. Run `expo export --platform web` first.');
}
if (!fs.existsSync(JS_DIR)) {
  fail(`${path.relative(process.cwd(), JS_DIR)} not found; the export looks incomplete.`);
}

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

const files = jsFiles(JS_DIR);
if (files.length === 0) fail('no JS bundles found in the export.');

let patched = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  // Match `import.meta` as a token, not e.g. `someimport.meta`.
  const out = src.replace(/(?<![\w$.])import\.meta\b/g, () => {
    patched++;
    return REPLACEMENT;
  });
  if (out !== src) {
    fs.writeFileSync(file, out);
    console.log(`fix-web-bundle: patched ${path.relative(DIST, file)}`);
  }
}

console.log(
  patched
    ? `fix-web-bundle: replaced ${patched} import.meta occurrence(s) in ${files.length} bundle(s).`
    : `fix-web-bundle: ${files.length} bundle(s) checked, nothing to fix.`
);

// EAS Hosting serves /add from dist/add.html, never dist/add/index.html (that
// one is only reached at /add/). So opening or reloading /add got the 404
// page, and React then threw hydration error #418 while recovering. For every
// <dir>/index.html without a <dir>.html next to it, write that copy.
function indexPages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || entry.name.startsWith('_')) return [];
    const sub = path.join(dir, entry.name);
    const idx = path.join(sub, 'index.html');
    const own = fs.existsSync(idx) ? [[idx, `${sub}.html`]] : [];
    return [...own, ...indexPages(sub)];
  });
}
let copied = 0;
for (const [from, to] of indexPages(DIST)) {
  if (fs.existsSync(to)) continue;
  fs.copyFileSync(from, to);
  copied++;
  console.log(`fix-web-bundle: ${path.relative(DIST, from)} → ${path.relative(DIST, to)}`);
}
if (copied) console.log(`fix-web-bundle: added ${copied} page(s) for addresses without a trailing slash.`);
