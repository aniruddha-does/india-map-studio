'use strict';
// Copies the three browser libraries the Map Maker needs from node_modules into renderer/vendor,
// so the app never touches a CDN. Runs automatically after `npm install`.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'renderer', 'vendor');
const licenses = path.join(out, 'licenses');

const files = [
  { pkg: 'd3', from: 'dist/d3.min.js', to: 'd3.min.js' },
  { pkg: 'topojson-client', from: 'dist/topojson-client.min.js', to: 'topojson-client.min.js' },
  { pkg: 'jspdf', from: 'dist/jspdf.umd.min.js', to: 'jspdf.umd.min.js' }
];

fs.mkdirSync(licenses, { recursive: true });
let failed = false;

for (const f of files) {
  const dir = path.join(root, 'node_modules', f.pkg);
  const src = path.join(dir, f.from);
  if (!fs.existsSync(src)) {
    console.error('[prepare-vendor] missing ' + f.pkg + ' (' + src + '). Run `npm install` first.');
    failed = true;
    continue;
  }
  fs.copyFileSync(src, path.join(out, f.to));
  const version = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
    const lic = path.join(dir, name);
    if (fs.existsSync(lic)) { fs.copyFileSync(lic, path.join(licenses, f.pkg + '-' + name)); break; }
  }
  console.log('[prepare-vendor] ' + f.pkg + '@' + version + ' -> renderer/vendor/' + f.to);
}

if (failed) process.exit(1);
