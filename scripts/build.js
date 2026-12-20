import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const requiredFiles = [
  'backend/server.js',
  'backend/config/db.js',
  'backend/models/Trip.js',
  'backend/models/Participant.js',
  'backend/models/Expense.js',
  'backend/models/Settlement.js',
  'frontend/index.html',
  'frontend/css/style.css',
  'frontend/css/dashboard.css',
  'frontend/css/responsive.css',
  'frontend/js/app.js',
  'frontend/js/api.js',
  'frontend/js/calculations.js',
];

for (const rel of requiredFiles) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    console.error(`[Build Error] Missing required file: ${rel}`);
    process.exit(1);
  }
}

// Copy generated images into frontend/assets/images so standalone static hosting also works
const srcImgDir = path.join(ROOT, 'src/assets/images');
const outImgDir = path.join(ROOT, 'frontend/assets/images');
if (fs.existsSync(srcImgDir)) {
  fs.mkdirSync(outImgDir, { recursive: true });
  fs.cpSync(srcImgDir, outImgDir, { recursive: true, force: true });
}

// Copy browser vendor bundles into frontend/vendor for standalone static deployment
const vendorOut = path.join(ROOT, 'frontend/vendor');
fs.mkdirSync(vendorOut, { recursive: true });

const chartSrc = path.join(ROOT, 'node_modules/chart.js/dist/chart.umd.min.js');
const lucideSrc = path.join(ROOT, 'node_modules/lucide/dist/umd/lucide.min.js');

if (fs.existsSync(chartSrc)) {
  fs.copyFileSync(chartSrc, path.join(vendorOut, 'chart.umd.min.js'));
}
if (fs.existsSync(lucideSrc)) {
  fs.copyFileSync(lucideSrc, path.join(vendorOut, 'lucide.min.js'));
}

console.log('[Build] Tripmate assets and modules verified successfully.');
