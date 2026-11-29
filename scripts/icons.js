#!/usr/bin/env node
/**
 * The site uses ~60 of Ionicons' 1,300+ icons, but the full font is 390 KB
 * (~200 KB download) for every new visitor. We ship a trimmed copy with just
 * the icons the code mentions: assets/fonts/Ionicons-subset.ttf (registered
 * in app/_layout.tsx under the same name, "ionicons").
 *
 *   node scripts/icons.js check   fails if the code uses an icon the trimmed
 *                                 font lacks (runs before every deploy)
 *   node scripts/icons.js build   remakes the trimmed font
 *                                 (needs: pip install fonttools)
 *
 * "Uses" = any quoted string in app/ or src/ that is an Ionicons name, so
 * names in arrays or ternaries count too (a few extra, harmless matches like
 * 'add' or 'list' are included).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ICONS = path.join(ROOT, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons');
const glyphMap = JSON.parse(fs.readFileSync(path.join(ICONS, 'glyphmaps/Ionicons.json'), 'utf8'));
const OUT_FONT = path.join(ROOT, 'assets/fonts/Ionicons-subset.ttf');
const OUT_LIST = path.join(ROOT, 'assets/fonts/Ionicons-subset.json');

function usedNames() {
  const names = new Set();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?)$/.test(e.name)) {
        for (const m of fs.readFileSync(p, 'utf8').matchAll(/['"`]([a-z0-9]+(?:-[a-z0-9]+)*)['"`]/g)) {
          if (m[1] in glyphMap) names.add(m[1]);
        }
      }
    }
  };
  walk(path.join(ROOT, 'app'));
  walk(path.join(ROOT, 'src'));
  return [...names].sort();
}

const cmd = process.argv[2];
if (cmd === 'build') {
  const names = usedNames();
  const unicodes = names.map((n) => 'U+' + glyphMap[n].toString(16).toUpperCase()).join(',');
  execFileSync('pyftsubset', [path.join(ICONS, 'Fonts/Ionicons.ttf'), `--unicodes=${unicodes}`, `--output-file=${OUT_FONT}`, '--no-hinting', '--desubroutinize'], { stdio: 'inherit' });
  fs.writeFileSync(OUT_LIST, JSON.stringify(names, null, 1) + '\n');
  console.log(`icons: ${names.length} icons, ${Math.round(fs.statSync(OUT_FONT).size / 1024)} KB`);
} else if (cmd === 'check') {
  const have = new Set(JSON.parse(fs.readFileSync(OUT_LIST, 'utf8')));
  const missing = usedNames().filter((n) => !have.has(n));
  if (missing.length) {
    console.error(`icons: not in the trimmed font: ${missing.join(', ')}\nRun: pip install fonttools && node scripts/icons.js build`);
    process.exit(1);
  }
  console.log('icons: trimmed font has every icon the code uses');
} else {
  console.error('usage: node scripts/icons.js check|build');
  process.exit(2);
}
