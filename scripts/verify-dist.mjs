import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const CF_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MiB Cloudflare Pages single-file limit
const WARN_AUDIO_BYTES = 15 * 1024 * 1024;
const CF_MAX_HEADER_RULES = 100;
const CF_MAX_HEADER_LINE_CHARS = 2000;

let failed = false;
const fail = (msg) => {
  console.error(`  [FAIL] ${msg}`);
  failed = true;
};
const warn = (msg) => console.warn(`  [WARN] ${msg}`);
const pass = (msg) => console.log(`  [PASS] ${msg}`);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

console.log('\n=== TIRRI RUSH — Cloudflare Pages Production Build Check ===\n');

if (!fs.existsSync(DIST_DIR)) {
  fail('dist/ directory not found. Run `npm run build` first.');
  process.exit(1);
}

const requiredFiles = ['index.html', '_headers', 'favicon.svg'];
for (const req of requiredFiles) {
  if (fs.existsSync(path.join(DIST_DIR, req))) {
    pass(`Found dist/${req}`);
  } else {
    fail(`Missing required build output: dist/${req}`);
  }
}

// Validate Cloudflare Pages _headers limits
const headersPath = path.join(DIST_DIR, '_headers');
if (fs.existsSync(headersPath)) {
  const lines = fs.readFileSync(headersPath, 'utf8').split(/\r?\n/);
  let ruleCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > CF_MAX_HEADER_LINE_CHARS) {
      fail(`dist/_headers line ${i + 1} exceeds 2,000-character Cloudflare limit`);
    }
    if (line.trim() && !line.startsWith(' ') && !line.startsWith('\t') && !line.startsWith('#')) {
      ruleCount += 1;
    }
  }
  if (ruleCount > CF_MAX_HEADER_RULES) {
    fail(`dist/_headers has ${ruleCount} rules (Cloudflare limit is ${CF_MAX_HEADER_RULES})`);
  } else {
    pass(`dist/_headers valid (${ruleCount}/${CF_MAX_HEADER_RULES} rules)`);
  }
}

// Walk all emitted files and check sizes, chunks, and localhost leaks
const allFiles = walk(DIST_DIR);
let totalBytes = 0;
let foundThreeChunk = false;
let foundReactChunk = false;
let songCount = 0;

console.log('\nAsset breakdown:');
for (const fp of allFiles.sort()) {
  const rel = path.relative(DIST_DIR, fp).replace(/\\/g, '/');
  const size = fs.statSync(fp).size;
  totalBytes += size;

  if (rel.startsWith('assets/three-vendor')) foundThreeChunk = true;
  if (rel.startsWith('assets/react-vendor')) foundReactChunk = true;
  if (rel.startsWith('songs/') && /\.(mp3|wav|ogg|m4a)$/i.test(rel)) songCount += 1;

  const kb = (size / 1024).toFixed(1).padStart(8);
  console.log(`  ${kb} KB  ${rel}`);

  if (size > CF_MAX_FILE_BYTES) {
    fail(`${rel} is ${(size / (1024 * 1024)).toFixed(2)} MiB — exceeds Cloudflare Pages 25 MiB per-file limit!`);
  } else if (rel.startsWith('songs/') && size > WARN_AUDIO_BYTES) {
    warn(`${rel} is ${(size / (1024 * 1024)).toFixed(2)} MiB — consider compressing to 128-192kbps MP3 for faster mobile loads.`);
  }

  if (rel.endsWith('.js') && rel.startsWith('assets/index-')) {
    const jsText = fs.readFileSync(fp, 'utf8');
    if (/https?:\/\/(localhost|127\.0\.0\.1)/.test(jsText)) {
      fail(`Hardcoded localhost URL leaked into production bundle: ${rel}`);
    }
  }
}

console.log(`\nTotal dist/ size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MiB across ${allFiles.length} files.`);

if (foundThreeChunk) pass('Three.js split into dedicated cacheable three-vendor chunk');
else warn('three-vendor chunk not detected — verify vite.config.ts manualChunks');

if (foundReactChunk) pass('React split into dedicated cacheable react-vendor chunk');
else warn('react-vendor chunk not detected — verify vite.config.ts manualChunks');

if (songCount > 0) {
  pass(`Bundled ${songCount} custom audio track(s) in dist/songs/`);
} else {
  warn('No custom .mp3/.wav/.ogg files in public/songs/ (DVD deck will run built-in beats until tracks are added).');
}

if (failed) {
  console.error('\nBuild verification FAILED. Fix the errors above before deploying to Cloudflare Pages.\n');
  process.exit(1);
}

console.log('\nAll Cloudflare Pages pre-flight checks PASSED! Ready to deploy dist/.\n');
