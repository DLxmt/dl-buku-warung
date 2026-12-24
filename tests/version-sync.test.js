// Penjaga anti-desync versi: semua sumber versi harus sama persis.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const pkg = JSON.parse(read('package.json')).version;
const app = (read('www/js/app.js').match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1];
const gradle = (read('android/app/build.gradle').match(/versionName\s+"([^"]+)"/) || [])[1];
const wf = (read('.github/workflows/build-apk.yml').match(/Buku-Warung-([0-9.]+)-debug\.apk/) || [])[1];
const all = { 'package.json': pkg, 'APP_VERSION (app.js)': app, 'versionName (build.gradle)': gradle, 'nama APK (workflow)': wf };
const vals = [...new Set(Object.values(all))];
if (vals.length !== 1 || !vals[0]) {
  console.error('VERSI TIDAK SINKRON:', all);
  process.exit(1);
}
console.log('Versi sinkron di semua tempat: ' + vals[0]);
