'use strict';
var L = window.KasLogic;
var APP_VERSION = '0.4.1';
var state = load();
var tab = 'beranda';
var kasFilter = { q: '', type: 'semua', month: L.todayStr().slice(0, 7) };
var bonFilter = { q: '', status: 'belum' };
var reportMonth = L.todayStr().slice(0, 7);
var sheetSubmit = null;

/* ---------- Pengaturan tampilan: skala & tema ---------- */
var UI_KEY = 'dl-buku-warung:ui:v1';
var uiSettings = { scale: 100, theme: 'terang', hide: false };
try {
  var uiRaw = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
  if (uiRaw && typeof uiRaw === 'object') {
    if (uiRaw.scale) uiSettings.scale = Math.min(135, Math.max(70, Number(uiRaw.scale) || 100));
    if (uiRaw.theme === 'gelap' || uiRaw.theme === 'terang') uiSettings.theme = uiRaw.theme;
    uiSettings.hide = !!uiRaw.hide;
  }
} catch (e) {}
function saveUiSettings() { try { localStorage.setItem(UI_KEY, JSON.stringify(uiSettings)); } catch (e) {} }
function applyUiSettings() {
  var dark = uiSettings.theme === 'gelap';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.documentElement.style.zoom = String(uiSettings.scale / 100);
  document.documentElement.style.setProperty('--ui-scale', String(uiSettings.scale / 100)); document.documentElement.style.setProperty('--nav-grow', String(uiSettings.scale <= 100 ? 1 : 1 + (uiSettings.scale - 100) / 100 * 0.7));
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0b1220' : '#ffffff');
  var cap = window.Capacitor;
  var sb = cap && cap.Plugins ? cap.Plugins.StatusBar : null;
  if (sb) {
    try {
      if (sb.setOverlaysWebView) sb.setOverlaysWebView({ overlay: false });
      if (sb.setBackgroundColor) sb.setBackgroundColor({ color: dark ? '#0b1220' : '#ffffff' });
      if (sb.setStyle) sb.setStyle({ style: dark ? 'DARK' : 'LIGHT' });
    } catch (e) {}
  }
}

/* ---------- Sinkron otomatis Google Drive ---------- */
var SYNC_META_KEY = 'dl-buku-warung:sync-meta:v1';
var SYNC_BACKUP_KEY = 'dl-buku-warung:pre-sync-backup';
var SYNC_FILE_NAME = 'buku-warung-sync.json';
var syncMeta = loadSyncMeta();
var syncBusy = false;
var syncTimer = null;
var syncStatusText = '';
var storageQuotaState = 'idle'; // idle | loading | done | error
var storageQuotaText = '';

function loadSyncMeta() {
  var base = { enabled: true, email: '', nativeAuth: false, refreshToken: '', accessToken: '', accessExpiresAt: 0, fileId: '', localUpdatedAt: '', lastSyncedUpdatedAt: '', lastSyncAt: '', lastBackupSize: 0, backupFreq: 'manual', deviceId: '' };
  try {
    var raw = JSON.parse(localStorage.getItem(SYNC_META_KEY) || 'null');
    if (raw && typeof raw === 'object') for (var k in base) if (raw[k] !== undefined) base[k] = raw[k];
  } catch (e) {}
  if (['manual', 'harian', 'mingguan'].indexOf(base.backupFreq) < 0) base.backupFreq = 'manual';
  base.lastBackupSize = Number(base.lastBackupSize) || 0;
  if (!base.deviceId) base.deviceId = 'hp-' + Math.random().toString(36).slice(2, 10);
  return base;
}
function saveSyncMeta() { try { localStorage.setItem(SYNC_META_KEY, JSON.stringify(syncMeta)); } catch (e) {} }
function oauthClientId() {
  var c = window.BukuWarungConfig || {};
  return String(c.GOOGLE_OAUTH_CLIENT_ID || '').trim();
}
function syncConfigured() { return !!oauthClientId(); }
function syncConnected() { return !!(syncMeta.refreshToken || syncMeta.accessToken || (syncMeta.nativeAuth && syncMeta.email)); }
function fmtBackupSize(bytes) {
  var b = Number(bytes) || 0;
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1).replace('.', ',') + ' KB';
  return (b / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
}
function fmtGB(bytes) {
  var gb = (Number(bytes) || 0) / (1024 * 1024 * 1024);
  return gb.toFixed(1).replace('.', ',') + ' GB';
}
function payloadBytes(text) {
  try { return new Blob([text]).size; } catch (e) { return text.length; }
}
async function fetchStorageQuota() {
  if (storageQuotaState === 'loading' || storageQuotaState === 'done') return;
  if (!syncConnected() || !syncConfigured()) return;
  storageQuotaState = 'loading';
  try {
    var r = await driveFetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota');
    var data = await r.json();
    var q = data && data.storageQuota;
    if (!q || q.usage === undefined) throw new Error('KUOTA_TIDAK_TERSEDIA');
    storageQuotaText = q.limit
      ? fmtGB(q.usage) + ' dari ' + fmtGB(q.limit) + ' sudah terpakai'
      : fmtGB(q.usage) + ' sudah terpakai';
    storageQuotaState = 'done';
  } catch (e) {
    // Scope drive.appdata mungkin tidak diizinkan membaca kuota: jujur, jangan karang angka.
    storageQuotaText = '';
    storageQuotaState = 'error';
  }
  if (tab === 'data') render(true);
}
function backupDue() {
  if (syncMeta.backupFreq !== 'harian' && syncMeta.backupFreq !== 'mingguan') return false;
  if (!syncConnected() || !syncConfigured()) return false;
  var interval = syncMeta.backupFreq === 'harian' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  var last = syncMeta.lastSyncAt ? Date.parse(syncMeta.lastSyncAt) : 0;
  return !last || (Date.now() - last) >= interval;
}
function oauthPlugin() {
  var cap = window.Capacitor;
  return cap && cap.Plugins ? cap.Plugins.GenericOAuth2 : null;
}
function googleAuthPlugin() {
  var cap = window.Capacitor;
  return cap && cap.Plugins ? cap.Plugins.GoogleAuth : null;
}
async function nativeAuthorize(forceAccountPicker) {
  var plugin = googleAuthPlugin();
  if (!plugin) throw new Error('NATIVE_TIDAK_TERSEDIA');
  var resp = await plugin.authorize({ forceAccountPicker: !!forceAccountPicker });
  if (!resp || !resp.accessToken) throw new Error('TOKEN_KEDALUWARSA');
  syncMeta.nativeAuth = true;
  storeTokens({ accessToken: resp.accessToken, refreshToken: '', expiresIn: 3300 });
  return resp.accessToken;
}
async function fetchGoogleEmail() {
  try {
    var r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + syncMeta.accessToken } });
    if (!r.ok) return '';
    var data = await r.json();
    return data && data.email ? String(data.email) : '';
  } catch (e) { return ''; }
}
function scheduleAutoSync() {
  if (!syncMeta.enabled || !syncConnected() || !syncConfigured()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(function () { syncNow('otomatis'); }, 3000);
}
function parseTokenResponse(resp) {
  var out = { accessToken: resp && resp.access_token ? resp.access_token : '', refreshToken: '', expiresIn: 3600 };
  try {
    var raw = resp && resp.access_token_response;
    var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed) {
      if (parsed.access_token) out.accessToken = parsed.access_token;
      if (parsed.refresh_token) out.refreshToken = parsed.refresh_token;
      if (parsed.expires_in) out.expiresIn = Number(parsed.expires_in) || 3600;
    }
  } catch (e) {}
  if (resp && resp.refresh_token) out.refreshToken = resp.refresh_token;
  return out;
}
function storeTokens(tok) {
  if (tok.accessToken) {
    syncMeta.accessToken = tok.accessToken;
    syncMeta.accessExpiresAt = Date.now() + Math.max(60, tok.expiresIn - 60) * 1000;
  }
  if (tok.refreshToken) syncMeta.refreshToken = tok.refreshToken;
  saveSyncMeta();
}
async function refreshAccessToken() {
  if (googleAuthPlugin() && (syncMeta.nativeAuth || !syncMeta.refreshToken)) {
    await nativeAuthorize(false);
    return;
  }
  if (!syncMeta.refreshToken) throw new Error('TOKEN_KEDALUWARSA');
  var plugin = oauthPlugin();
  if (plugin && plugin.refreshToken) {
    var resp = await plugin.refreshToken({
      appId: oauthClientId(),
      accessTokenEndpoint: 'https://oauth2.googleapis.com/token',
      refreshToken: syncMeta.refreshToken,
      scope: 'https://www.googleapis.com/auth/drive.appdata openid email'
    });
    var tok = parseTokenResponse(resp);
    if (!tok.accessToken) throw new Error('TOKEN_KEDALUWARSA');
    storeTokens(tok);
    return;
  }
  var body = new URLSearchParams({ client_id: oauthClientId(), grant_type: 'refresh_token', refresh_token: syncMeta.refreshToken });
  var r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
  if (!r.ok) throw new Error('TOKEN_KEDALUWARSA');
  var data = await r.json();
  storeTokens({ accessToken: data.access_token, refreshToken: data.refresh_token || '', expiresIn: data.expires_in || 3600 });
}
async function ensureAccessToken() {
  if (syncMeta.accessToken && Date.now() < syncMeta.accessExpiresAt) return;
  await refreshAccessToken();
}
async function driveFetch(url, options, retried) {
  await ensureAccessToken();
  options = options || {};
  options.headers = Object.assign({}, options.headers || {}, { Authorization: 'Bearer ' + syncMeta.accessToken });
  var r;
  try { r = await fetch(url, options); }
  catch (e) { throw new Error('OFFLINE'); }
  if (r.status === 401 && !retried) {
    syncMeta.accessExpiresAt = 0; saveSyncMeta();
    await refreshAccessToken();
    return driveFetch(url, options, true);
  }
  if (!r.ok) throw new Error('DRIVE_' + r.status);
  return r;
}
async function findSyncFile() {
  var q = encodeURIComponent("name='" + SYNC_FILE_NAME + "' and trashed=false");
  var r = await driveFetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=' + q + '&fields=files(id,name,modifiedTime)');
  var data = await r.json();
  return data.files && data.files.length ? data.files[0] : null;
}
function syncPayload(updatedAt) {
  return JSON.stringify({ app: 'Buku Warung', version: APP_VERSION, updatedAt: updatedAt, deviceId: syncMeta.deviceId, data: state });
}
async function uploadSyncFile(existingId, updatedAt) {
  var body = syncPayload(updatedAt);
  syncMeta.lastBackupSize = payloadBytes(body);
  if (existingId) {
    await driveFetch('https://www.googleapis.com/upload/drive/v3/files/' + existingId + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: body });
    return existingId;
  }
  var boundary = 'buku-warung-' + Date.now();
  var multipart = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify({ name: SYNC_FILE_NAME, parents: ['appDataFolder'] }) +
    '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + body + '\r\n--' + boundary + '--';
  var r = await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body: multipart });
  var data = await r.json();
  return data.id || '';
}
function applyRemoteState(remote, updatedAt) {
  try { localStorage.setItem(SYNC_BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data: state })); } catch (e) {}
  state = L.normalizeState(remote);
  syncMeta.localUpdatedAt = updatedAt;
  save({ fromSync: true });
  render();
}
function syncErrorText(e) {
  var code = String(e && e.message || e || '');
  if (code === 'OFFLINE') return 'Tidak ada koneksi internet. Sinkron akan dicoba lagi saat online.';
  if (code === 'TOKEN_KEDALUWARSA') return 'Sesi Google kedaluwarsa. Hubungkan ulang Google Drive di tab Data.';
  if (code.indexOf('DRIVE_403') === 0) return 'Google Drive menolak akses (403). Periksa izin Drive API dan akun Google yang terhubung.';
  if (code.indexOf('DRIVE_') === 0) return 'Google Drive mengembalikan error ' + code.slice(6) + '. Coba lagi nanti.';
  return 'Sinkron gagal: ' + code;
}
async function syncNow(reason) {
  if (syncBusy) return;
  if (!syncConfigured()) { syncStatusText = 'Sinkron otomatis belum dikonfigurasi (Client ID kosong).'; if (reason === 'manual') toast(syncStatusText); return; }
  if (!syncConnected()) { syncStatusText = 'Belum terhubung ke Google Drive.'; if (reason === 'manual') toast(syncStatusText); return; }
  if (reason === 'otomatis' && !syncMeta.enabled) return; // 'jadwal' (harian/mingguan) tetap jalan walau sinkron otomatis mati
  syncBusy = true;
  try {
    var file = await findSyncFile();
    var remote = null, remoteUpdatedAt = '';
    if (file) {
      var r = await driveFetch('https://www.googleapis.com/drive/v3/files/' + file.id + '?alt=media');
      remote = await r.json();
      remoteUpdatedAt = remote && remote.updatedAt ? remote.updatedAt : '';
    }
    var action = window.BukuWarungSync.decideSync({
      localUpdatedAt: syncMeta.localUpdatedAt,
      lastSyncedUpdatedAt: syncMeta.lastSyncedUpdatedAt,
      remoteUpdatedAt: remoteUpdatedAt,
      hasRemote: !!file
    });
    if (action === 'upload' || action === 'conflict-local') {
      var upAt = syncMeta.localUpdatedAt || new Date().toISOString();
      syncMeta.fileId = await uploadSyncFile(file ? file.id : '', upAt);
      syncMeta.lastSyncedUpdatedAt = upAt;
      if (action === 'conflict-local') toast('Konflik sinkron: data di HP ini lebih baru, jadi versi HP ini yang disimpan ke Drive.');
    } else if (action === 'download' || action === 'conflict-remote') {
      applyRemoteState(remote, remoteUpdatedAt);
      syncMeta.fileId = file.id;
      syncMeta.lastSyncedUpdatedAt = remoteUpdatedAt;
      toast(action === 'conflict-remote'
        ? 'Konflik sinkron: data di Drive lebih baru, jadi versi Drive yang dipakai. Salinan data lama tersimpan di perangkat.'
        : 'Data terbaru dari Google Drive sudah diterapkan.');
    } else if (file) {
      syncMeta.fileId = file.id;
    }
    if (!syncMeta.lastBackupSize) syncMeta.lastBackupSize = payloadBytes(syncPayload(syncMeta.lastSyncedUpdatedAt || new Date().toISOString()));
    syncMeta.lastSyncAt = new Date().toISOString();
    syncStatusText = 'Sinkron terakhir ' + new Date(syncMeta.lastSyncAt).toLocaleString('id-ID') + '.';
    saveSyncMeta();
    if (reason === 'manual') { toast('Cadangan Google Drive selesai.'); if (tab === 'data') render(true); }
  } catch (e) {
    syncStatusText = syncErrorText(e);
    if (reason === 'manual' || String(e && e.message) === 'TOKEN_KEDALUWARSA') toast(syncStatusText);
    if (tab === 'data' && reason === 'manual') render(true);
  } finally {
    syncBusy = false;
  }
}
async function connectDrive() { // pemilih akun Google native ala WhatsApp
  if (googleAuthPlugin()) {
    try {
      await nativeAuthorize(true);
      var prevEmailN = syncMeta.email;
      var emailN = await fetchGoogleEmail();
      if (emailN) syncMeta.email = emailN;
      if (prevEmailN && syncMeta.email && prevEmailN !== syncMeta.email) {
        syncMeta.fileId = ''; syncMeta.lastSyncedUpdatedAt = '';
      }
      storageQuotaState = 'idle'; storageQuotaText = '';
      syncMeta.enabled = true;
      saveSyncMeta();
      toast('Terhubung ke Google Drive' + (syncMeta.email ? ' (' + syncMeta.email + ')' : '') + '.');
      fetchStorageQuota();
      if (tab === 'data') render();
      syncNow('manual');
    } catch (e) {
      var codeN = String(e && e.message || e || '');
      toast(codeN.indexOf('USER_CANCELLED') >= 0 || codeN.indexOf('dibatalkan') >= 0 ? 'Pemilihan akun Google dibatalkan.' : 'Login Google gagal: ' + codeN);
    }
    return;
  }
  if (!syncConfigured()) { toast('Sinkron otomatis belum dikonfigurasi: isi GOOGLE_OAUTH_CLIENT_ID di www/js/config.js dulu (panduan di README).'); return; }
  var plugin = oauthPlugin();
  if (!plugin) { toast('Login Google hanya bisa dari aplikasi Android Buku Warung, bukan dari browser.'); return; }
  try {
    var resp = await plugin.authenticate({
      authorizationBaseUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      accessTokenEndpoint: 'https://oauth2.googleapis.com/token',
      scope: 'https://www.googleapis.com/auth/drive.appdata openid email',
      resourceUrl: 'https://www.googleapis.com/oauth2/v3/userinfo',
      pkceEnabled: true,
      additionalParameters: { access_type: 'offline', prompt: 'select_account consent' },
      android: { appId: oauthClientId(), responseType: 'code', redirectUrl: 'com.googleusercontent.apps.703450052661-bcg59nv59c9p06s321svo43ou0d6isjl:/oauth2redirect' }
    });
    var tok = parseTokenResponse(resp);
    if (!tok.accessToken) { toast('Login Google tidak mengembalikan token. Coba lagi.'); return; }
    var prevEmail = syncMeta.email;
    storeTokens(tok);
    if (resp && resp.email) syncMeta.email = resp.email;
    if (prevEmail && syncMeta.email && prevEmail !== syncMeta.email) {
      // Ganti akun: file cadangan akun lama tidak berlaku untuk akun baru. Data lokal tetap.
      syncMeta.fileId = ''; syncMeta.lastSyncedUpdatedAt = '';
    }
    storageQuotaState = 'idle'; storageQuotaText = '';
    syncMeta.enabled = true;
    saveSyncMeta();
    toast('Terhubung ke Google Drive' + (syncMeta.email ? ' (' + syncMeta.email + ')' : '') + '.');
    fetchStorageQuota();
    if (tab === 'data') render();
    syncNow('manual');
  } catch (e) {
    var code = String(e && e.message || e || '');
    toast(code.indexOf('USER_CANCELLED') >= 0 ? 'Login Google dibatalkan.' : 'Login Google gagal: ' + code);
  }
}
function disconnectDrive() {
  if (!confirm('Putuskan hubungan Google Drive? Data di HP dan di Drive tidak dihapus, sinkron otomatis berhenti.')) return;
  syncMeta.email = ''; syncMeta.nativeAuth = false; syncMeta.refreshToken = ''; syncMeta.accessToken = ''; syncMeta.accessExpiresAt = 0; syncMeta.fileId = '';
  syncStatusText = 'Hubungan Google Drive diputus.';
  storageQuotaState = 'idle'; storageQuotaText = '';
  saveSyncMeta();
  render();
  toast(syncStatusText);
}

function load() {
  try {
    var raw = localStorage.getItem(L.STORAGE_KEY) || localStorage.getItem('dl-kas-warung-kopi:v1');
    return L.normalizeState(raw ? JSON.parse(raw) : null);
  } catch (e) { return L.emptyState(); }
}
function save(opts) {
  try { localStorage.setItem(L.STORAGE_KEY, JSON.stringify(state)); } catch (e) { toast('Penyimpanan penuh, ekspor cadangan sekarang.'); }
  if (!opts || !opts.fromSync) {
    syncMeta.localUpdatedAt = new Date().toISOString();
    saveSyncMeta();
    scheduleAutoSync();
  }
}
function rpReal(n) { return (n < 0 ? '-Rp' : 'Rp') + Math.abs(Math.round(n)).toLocaleString('id-ID'); }
function rp(n) { return uiSettings.hide ? (n < 0 ? '-Rp' : 'Rp') + '••••••' : rpReal(n); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

/* ---------- Nama & chip warna catatan (kantong) ---------- */
var histExpand = {};
var POCKET_COLORS = ['#16a34a', '#9333ea', '#0d9488', '#2563eb', '#db2777', '#dc2626', '#d97706', '#0891b2', '#65a30d', '#475569'];
function pMeta(id) { return L.pocketMeta(state, id); }
function pName(id) { return pMeta(id).name; }
function chipLabel(id) {
  var m = pMeta(id);
  return '<span class="label-chip" style="background:' + m.color + '22;color:' + m.color + ';border-color:' + m.color + '66"><span class="label-dot" style="background:' + m.color + '"></span>' + esc(m.name) + '</span>';
}
function pocketHead(id, hint) {
  var m = pMeta(id);
  return '<div class="row pocket-head">' + (m.icon ? '<span class="pocket-ic">' + m.icon + '</span>' : '') + '<div class="grow">' + chipLabel(id) +
    (hint ? '<span class="muted pocket-hint">' + hint + '</span>' : '') + '</div>' +
    '<b class="amt" style="color:' + m.color + '">' + rp(L.pocketBalance(state, id)) + '</b>' +
    '<button class="mini-btn" data-act="pocket-edit" data-id="' + id + '" aria-label="Edit nama dan warna ' + esc(m.name) + '">✏️</button>' +
    (m.custom ? '<button class="mini-btn" data-act="pocket-delete" data-id="' + id + '" aria-label="Hapus catatan ' + esc(m.name) + '">🗑️</button>' : '') +
    '</div>';
}
function swatchPicker(current) {
  return '<label class="f">Warna chip label</label><div class="swatches">' + POCKET_COLORS.map(function (c) {
    return '<button type="button" class="swatch' + (c === current ? ' on' : '') + '" data-swatch="' + c + '" style="background:' + c + '" aria-label="Warna ' + c + '"></button>';
  }).join('') + '</div><input type="hidden" name="color" value="' + esc(current) + '">';
}
function pocketEditForm(id) {
  var isNew = !id;
  var m = isNew ? { name: '', color: '#2563eb' } : pMeta(id);
  openSheet(isNew ? 'Tambah catatan sendiri' : 'Edit nama & warna',
    fText('name', 'Nama catatan', m.name, 'mis. Uang Galon', true) + swatchPicker(m.color) +
    '<p class="muted">Chip label dan warna aksen kartu mengikuti warna yang dipilih.</p>',
    function () {
      var d = formData();
      var r = isNew ? L.addCustomPocket(state, d.name, d.color) : L.renamePocket(state, id, d.name, d.color);
      if (!r.ok) { toast(r.error); return; }
      done(isNew ? 'Catatan “' + d.name + '” ditambahkan.' : 'Nama catatan jadi “' + d.name + '”.');
    });
}
function fmtDate(s) {
  var d = new Date(s + 'T12:00:00');
  return isNaN(d) ? s : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}
function toast(msg) {
  var t = document.getElementById('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(function () { t.hidden = true; }, 3200);
}
var CAT_COLORS = { 'Penjualan kopi': '#b45309', 'Penjualan lain': '#16a34a', 'Pembayaran bon': '#ea580c', 'Beli biji kopi': '#7c2d12', 'Bahan baku': '#d97706', 'Sewa': '#2563eb', 'Listrik/air': '#eab308', 'Transport': '#0d9488', 'Gaji': '#9333ea', 'Wifi': '#0284c7', 'Belanja': '#db2777', 'Lain-lain': '#78716c' };
var AV_COLORS = ['#ea580c', '#16a34a', '#2563eb', '#9333ea', '#db2777', '#0d9488', '#d97706', '#dc2626'];
function avColor(name) { var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return AV_COLORS[h % AV_COLORS.length]; }
function initial(name) { return esc((String(name || '?').trim()[0] || '?').toUpperCase()); }

var TABS = [
  ['beranda', '🏠', 'Beranda'], ['kas', '💵', 'Kas'], ['bon', '🧾', 'Bon'],
  ['celengan', '🐷', 'Celengan'], ['laporan', '📊', 'Laporan'], ['data', '⚙️', 'Data']
];
function renderNav() {
  var unpaid = state.bons.filter(function (b) { return L.bonRemaining(b) > 0; }).length;
  document.getElementById('bottomNav').innerHTML = TABS.map(function (t) {
    return '<button class="navbtn' + (tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '"><span class="ic">' + t[1] + '</span>' + t[2] +
      (t[0] === 'bon' && unpaid ? '<span class="navbadge">' + unpaid + '</span>' : '') + '</button>';
  }).join('');
}
function render(keepScroll) {
  var y = window.scrollY || 0;
  document.getElementById('topBalance').textContent = rp(L.cashBalance(state));
  var eye = document.getElementById('eyeBtn');
  if (eye) { eye.textContent = uiSettings.hide ? '🙈' : '👁️'; eye.setAttribute('aria-label', uiSettings.hide ? 'Tampilkan saldo' : 'Sembunyikan saldo'); }
  document.getElementById('todayLabel').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  renderNav();
  var v = document.getElementById('view');
  if (tab === 'beranda') v.innerHTML = viewBeranda();
  else if (tab === 'kas') v.innerHTML = viewKas();
  else if (tab === 'bon') v.innerHTML = viewBon();
  else if (tab === 'celengan') v.innerHTML = viewCelengan();
  else if (tab === 'laporan') v.innerHTML = viewLaporan();
  else v.innerHTML = viewData();
  window.scrollTo(0, keepScroll === false ? 0 : y);
}

/* ---------- Beranda ---------- */
function viewBeranda() {
  var today = L.todayStr(), ym = today.slice(0, 7);
  var hari = { masuk: 0, keluar: 0 };
  state.transactions.forEach(function (t) { if (t.date === today) hari[t.type === 'in' ? 'masuk' : 'keluar'] += t.amount; });
  var bulan = L.monthSummary(state, ym);
  var streak = L.dailyStreak(state, today);
  var sudahNabung = state.savings.some(function (s) { return s.pocket === 'harian' && s.type === 'nabung-harian' && s.date === today; });
  var recent = state.transactions.slice(0, 5);
  return '' +
  '<section class="hero"><small>Saldo kas warung</small><div class="big">' + rp(L.cashBalance(state)) + '</div>' +
    '<div class="hero-row"><div class="hero-stat"><small>⬆ Masuk hari ini</small><strong>' + rp(hari.masuk) + '</strong></div>' +
    '<div class="hero-stat"><small>⬇ Keluar hari ini</small><strong>' + rp(hari.keluar) + '</strong></div></div>' +
    '<p style="margin:12px 0 0;opacity:.92">Bulan ini: masuk <b>' + rp(bulan.masuk) + '</b> · keluar <b>' + rp(bulan.keluar) + '</b> · selisih <b>' + rp(bulan.selisih) + '</b></p></section>' +
  '<div class="quick"><button class="btn btn-green" data-act="tx-new" data-type="in">＋ Uang Masuk</button>' +
  '<button class="btn btn-red" data-act="tx-new" data-type="out">－ Uang Keluar</button></div>' +
  shiftSummaryCard(today) +
  '<h2 class="section">Kantong terpisah</h2><div class="grid2">' +
    pocketCard('p-bon', '🧾', 'Bon belum lunas', rp(L.totalUnpaid(state)), 'bon') +
    ['harian', 'rokok', 'botolan'].concat(state.settings.customPockets.map(function (c) { return c.id; })).map(function (pid) {
      var m = pMeta(pid);
      var suffix = (pid === 'botolan' ? 'uang penitip' : '') + (pid === 'harian' && streak ? '🔥 ' + streak + ' hari' : '');
      return '<button class="pocket" style="background:' + m.color + '14;border-color:' + m.color + '55" data-tab="celengan">' +
        chipLabel(pid) + (suffix ? '<small>' + esc(suffix) + '</small>' : '') +
        '<strong style="color:' + m.color + '">' + rp(L.pocketBalance(state, pid)) + '</strong></button>';
    }).join('') +
  '</div>' +
  (sudahNabung
    ? '<div class="card">✅ ' + esc(pName('harian')) + ' hari ini sudah diisi ' + rp(state.settings.dailyTarget) + '.</div>'
    : '<button class="btn btn-orange" style="width:100%;margin-top:14px" data-act="nabung-hari-ini">🐷 Nabung Hari Ini ' + rp(state.settings.dailyTarget) + '</button>') +
  '<h2 class="section">Transaksi terakhir</h2>' +
  (recent.length ? recent.map(txCard).join('') : '<div class="empty">Belum ada transaksi.<br>Ketuk <b>Uang Masuk</b> untuk mulai mencatat.</div>');
}
function pocketCard(cls, ic, label, value, goto, color) {
  var style = color ? ' style="background:' + color + '18;border-color:' + color + '55"' : '';
  var vstyle = color ? ' style="color:' + color + '"' : '';
  return '<button class="pocket ' + cls + '"' + style + ' data-tab="' + goto + '"><span class="ic">' + ic + '</span><small>' + esc(label) + '</small><strong' + vstyle + '>' + value + '</strong></button>';
}
function txCard(t) {
  return '<div class="card tx-compact"><div class="row"><span class="dot" style="background:' + (CAT_COLORS[t.category] || '#78716c') + '"></span>' +
    '<div class="grow"><b>' + esc(t.category) + '</b><span class="muted">' + fmtDate(t.date) + ' · ' + L.SHIFT_LABELS[L.normShift(t)] + ' · ' + esc(t.method) + (t.note ? ' · ' + esc(t.note) : '') + '</span></div>' +
    '<span class="amt ' + t.type + '">' + (t.type === 'in' ? '+' : '−') + rp(t.amount) + '</span></div>' +
    '<div class="tx-acts"><button class="mini-btn" data-act="tx-edit" data-id="' + t.id + '" aria-label="Edit">✏️</button>' +
    '<button class="mini-btn" data-act="tx-del" data-id="' + t.id + '" aria-label="Hapus">🗑️</button></div></div>';
}

/* ---------- Hasil penjualan per waktu (pagi/sore/malam) ---------- */
function shiftCol(shift, data) {
  var items = data.items.slice(0, 8).map(function (t) {
    return '<div class="shift-item"><span>' + esc(t.note || t.category) + '<small>' + esc(t.category) + ' · ' + esc(t.method) + '</small></span><b>' + rp(t.amount) + '</b></div>';
  }).join('');
  if (data.items.length > 8) items += '<div class="shift-item"><span class="muted">+' + (data.items.length - 8) + ' catatan lain</span></div>';
  return '<div class="shift-col shift-' + shift + '"><div class="shift-head"><span>' + L.SHIFT_LABELS[shift] + '</span><b>' + rp(data.total) + '</b></div>' +
    (items || '<p class="muted" style="margin:6px 2px">Belum ada penjualan.</p>') + '</div>';
}
function shiftBoard(date) {
  var by = L.salesByShift(state, date);
  return '<h2 class="section">Hasil penjualan hari ini</h2><div class="shift-board">' +
    '<div class="shift-left">' + shiftCol('pagi', by.pagi) + '</div>' +
    '<div class="shift-right">' + shiftCol('sore', by.sore) + shiftCol('malam', by.malam) + '</div></div>' +
    '<p class="muted">Kiri pagi, kanan sore &amp; malam. Waktu dipilih otomatis saat mencatat dan bisa diubah di formulir.</p>';
}
function shiftSummaryCard(date) {
  var by = L.salesByShift(state, date);
  return '<div class="card shift-summary"><b>Hasil penjualan hari ini</b><div class="shift-totals">' +
    '<span>' + L.SHIFT_LABELS.pagi + '<b>' + rp(by.pagi.total) + '</b></span>' +
    '<span>🐷 Total ' + esc(pMeta('harian').name) + '<b>' + rp(L.pocketBalance(state, 'harian')) + '</b></span>' +
    '<span>' + L.SHIFT_LABELS.malam + '<b>' + rp(by.malam.total) + '</b></span>' +
    '</div></div>';
}


/* Daftar kas per hari: satu kartu ringkas, kiri Pagi+Sore, kanan Malam */
function kasEntry(t) {
  return '<div class="kas-entry"><div class="kas-entry-main"><span class="dot dot-sm" style="background:' + (CAT_COLORS[t.category] || '#78716c') + '"></span>' +
    '<span class="kas-entry-txt"><b>' + esc(t.category) + '</b><small>' + esc(t.method) + (t.note ? ' · ' + esc(t.note) : '') + '</small></span>' +
    '<span class="amt ' + t.type + '">' + (t.type === 'in' ? '+' : '−') + rp(t.amount) + '</span></div>' +
    '<div class="kas-entry-acts"><button class="mini-btn" data-act="tx-edit" data-id="' + t.id + '" aria-label="Edit">✏️</button>' +
    '<button class="mini-btn" data-act="tx-del" data-id="' + t.id + '" aria-label="Hapus">🗑️</button></div></div>';
}
function kasShiftGroup(label, items) {
  if (!items.length) return '';
  var sub = items.reduce(function (a, t) { return a + (t.type === 'in' ? t.amount : -t.amount); }, 0);
  return '<div class="kas-shift"><div class="kas-shift-head"><span>' + label + '</span><b class="' + (sub < 0 ? 'amt out' : 'amt in') + '">' + (sub < 0 ? '−' : '+') + rp(Math.abs(sub)) + '</b></div>' +
    items.map(kasEntry).join('') + '</div>';
}
function kasDayCards(list) {
  var days = {}, order = [];
  list.forEach(function (t) {
    if (!days[t.date]) { days[t.date] = []; order.push(t.date); }
    days[t.date].push(t);
  });
  order.sort().reverse();
  return order.map(function (date) {
    var items = days[date];
    var left = items.filter(function (t) { return L.normShift(t) !== 'malam'; });
    var right = items.filter(function (t) { return L.normShift(t) === 'malam'; });
    var total = items.reduce(function (a, t) { return a + (t.type === 'in' ? t.amount : -t.amount); }, 0);
    var pagi = left.filter(function (t) { return L.normShift(t) === 'pagi'; });
    var sore = left.filter(function (t) { return L.normShift(t) === 'sore'; });
    return '<div class="card kas-day"><div class="kas-day-head"><b>' + fmtDate(date) + (date === L.todayStr() ? ' · Hari ini' : '') + '</b>' +
      '<span class="amt ' + (total < 0 ? 'out' : 'in') + '">' + (total < 0 ? '−' : '+') + rp(Math.abs(total)) + '</span></div>' +
      '<div class="kas-cols"><div class="kas-col">' +
        (kasShiftGroup(L.SHIFT_LABELS.pagi, pagi) + kasShiftGroup(L.SHIFT_LABELS.sore, sore) || '<p class="muted kas-none">—</p>') +
      '</div><div class="kas-col kas-col-right">' +
        (kasShiftGroup(L.SHIFT_LABELS.malam, right) || '<p class="muted kas-none">—</p>') +
      '</div></div></div>';
  }).join('');
}

/* ---------- Kas ---------- */
function viewKas() {
  var list = state.transactions.filter(function (t) {
    if (kasFilter.type !== 'semua' && t.type !== kasFilter.type) return false;
    if (kasFilter.month && t.date.slice(0, 7) !== kasFilter.month) return false;
    var q = kasFilter.q.toLowerCase();
    return !q || (t.category + ' ' + t.note + ' ' + t.method).toLowerCase().indexOf(q) >= 0;
  });
  var sum = L.monthSummary(state, kasFilter.month || L.todayStr().slice(0, 7));
  return '<div class="quick"><button class="btn btn-green" data-act="tx-new" data-type="in">＋ Uang Masuk</button>' +
    '<button class="btn btn-red" data-act="tx-new" data-type="out">－ Uang Keluar</button></div>' +
    '<h2 class="section">Semua transaksi kas</h2>' +
    '<div class="searchbar"><input id="kasQ" type="search" placeholder="🔎 Cari kategori / catatan…" value="' + esc(kasFilter.q) + '">' +
    '<input id="kasMonth" type="month" value="' + esc(kasFilter.month) + '" style="max-width:165px"></div>' +
    '<div class="chips">' + [['semua', 'Semua'], ['in', '⬆ Masuk'], ['out', '⬇ Keluar']].map(function (c) {
      return '<button class="chip' + (kasFilter.type === c[0] ? ' on' : '') + '" data-act="kas-filter" data-v="' + c[0] + '">' + c[1] + '</button>';
    }).join('') + '</div>' +
    '<div class="card"><div class="kv"><span>Masuk bulan ini</span><b class="amt in">' + rp(sum.masuk) + '</b></div>' +
    '<div class="kv"><span>Keluar bulan ini</span><b class="amt out">' + rp(sum.keluar) + '</b></div>' +
    '<div class="kv"><span>Selisih</span><b>' + rp(sum.selisih) + '</b></div></div>' +
    (list.length ? kasDayCards(list) : '<div class="empty">Tidak ada transaksi pada saringan ini.</div>');
}

/* ---------- Bon ---------- */
function bonCard(b) {
  var sisa = L.bonRemaining(b), status = L.bonStatus(b);
  var pct = b.total > 0 ? Math.min(100, Math.round(b.paid / b.total * 100)) : 100;
  var badge = status === 'LUNAS' ? 'b-paid' : status === 'DICICIL' ? 'b-part' : 'b-unpaid';
  return '<div class="card bon-compact"><div class="row"><span class="avatar avatar-sm" style="background:' + avColor(b.name) + '">' + initial(b.name) + '</span>' +
    '<div class="grow"><b>' + esc(b.name) + '</b><span class="muted">' + esc(b.detail || 'Bon') + ' · ' + fmtDate(b.date) + (b.note ? ' · ' + esc(b.note) : '') + '</span></div>' +
    '<span class="badge ' + badge + '">' + status + '</span></div>' +
    '<div class="bon-line"><span class="muted">Total ' + rp(b.total) + ' · dibayar ' + rp(b.paid) + '</span>' +
    '<span class="bon-sisa" style="color:' + (sisa ? 'var(--red)' : 'var(--green)') + '">Sisa ' + rp(sisa) + '</span></div>' +
    '<div class="progress progress-sm"><div style="width:' + pct + '%"></div></div>' +
    '<div class="actions actions-sm">' + (sisa > 0 ? '<button class="btn btn-green btn-small" data-act="bon-pay" data-id="' + b.id + '">💰 Bayar</button>' : '') +
    '<button class="btn btn-ghost btn-small" data-act="bon-edit" data-id="' + b.id + '">✏️ Edit</button>' +
    '<button class="btn btn-ghost btn-small" data-act="bon-del" data-id="' + b.id + '">🗑️ Hapus</button></div></div>';
}
function viewBon() {
  var list = state.bons.filter(function (b) {
    if (bonFilter.status === 'belum' && L.bonRemaining(b) <= 0) return false;
    if (bonFilter.status === 'lunas' && L.bonRemaining(b) > 0) return false;
    return !bonFilter.q || b.name.toLowerCase().indexOf(bonFilter.q.toLowerCase()) >= 0;
  });
  return '<section class="hero hero-bon"><small>Total bon belum lunas</small>' +
    '<div class="big">' + rp(L.totalUnpaid(state)) + '</div><small>' + state.bons.filter(function (b) { return L.bonRemaining(b) > 0; }).length + ' pelanggan masih punya sisa bon</small></section>' +
    '<button class="btn btn-orange" style="width:100%;margin:14px 0" data-act="bon-new">＋ Catat Bon Baru</button>' +
    '<div class="searchbar"><input id="bonQ" type="search" placeholder="🔎 Cari nama pelanggan…" value="' + esc(bonFilter.q) + '"></div>' +
    '<div class="chips">' + [['belum', 'Belum lunas'], ['lunas', 'Lunas'], ['semua', 'Semua']].map(function (c) {
      return '<button class="chip' + (bonFilter.status === c[0] ? ' on' : '') + '" data-act="bon-filter" data-v="' + c[0] + '">' + c[1] + '</button>';
    }).join('') + '</div>' +
    (list.length ? list.map(bonCard).join('') : '<div class="empty">Tidak ada bon pada saringan ini.</div>');
}

/* ---------- Celengan ---------- */
function savingHistory(pocket) {
  var all = state.savings.filter(function (s) { return s.pocket === pocket; });
  if (!all.length) return '<p class="muted hist-none">Belum ada riwayat.</p>';
  var expanded = !!histExpand[pocket];
  var list = expanded ? all.slice(0, 30) : all.slice(0, 3);
  var labels = { 'nabung-harian': 'Nabung harian', 'nabung': 'Nabung', 'ambil': 'Ambil', 'jual': 'Penjualan rokok', 'stok': 'Beli stok rokok', 'setoran': 'Setoran penitip', 'titipan': 'Titipan masuk', 'serahkan': 'Diserahkan ke penitip', 'manual': 'Tambah manual' };
  return list.map(function (s) {
    var extra = [s.name, s.bottles ? s.bottles + ' botol' : '', s.bungkus ? s.bungkus + ' bungkus' : (s.batang ? s.batang + ' (catatan lama)' : ''), s.harga ? '@ ' + rp(s.harga) : '', s.note].filter(Boolean).join(' · ');
    return '<div class="kv hist-row"><span>' + esc(labels[s.type] || s.type) + '<br><small class="muted">' + fmtDate(s.date) + (extra ? ' · ' + esc(extra) : '') + '</small></span>' +
      '<span>' + (s.type === 'titipan' ? '<b class="amt in">+' + (s.bottles || 0) + ' botol</b>' : '<b class="amt ' + (s.amount >= 0 ? 'in' : 'out') + '">' + (s.amount >= 0 ? '+' : '−') + rp(Math.abs(s.amount)) + '</b>') + ' ' +
      '<button class="mini-btn" data-act="saving-del" data-id="' + s.id + '" aria-label="Hapus">🗑️</button></span></div>';
  }).join('') + (all.length > 3
    ? '<button class="btn btn-ghost btn-small hist-toggle" data-act="hist-toggle" data-id="' + pocket + '">' + (expanded ? '▲ Sembunyikan riwayat' : '▼ Lihat semua riwayat (' + all.length + ')') + '</button>'
    : '');
}
function stockRow(label, value, hint, act) {
  return '<div class="stock-row stock-compact"><div class="grow"><b>' + label + ': ' + esc(value) + '</b><span class="muted">' + esc(hint) + '</span></div>' +
    '<button class="btn btn-ghost btn-small" data-act="' + act + '-minus" aria-label="Kurangi stok">−1</button>' +
    '<button class="btn btn-ghost btn-small" data-act="' + act + '-plus" aria-label="Tambah stok">＋1</button>' +
    '<button class="btn btn-ghost btn-small" data-act="' + act + '-set">Atur</button></div>';
}
function rokokHint(today) {
  var t = L.rokokTerjualHariIni(state, today), h = L.rokokHarga(state), parts = [];
  parts.push('terjual hari ini ' + t.bungkus + ' bungkus · ' + rp(t.total));
  if (h.jual) parts.push('harga jual ' + rp(h.jual) + '/bungkus');
  if (h.beli) parts.push('modal ' + rp(h.beli) + '/bungkus');
  if (h.jual && h.beli) parts.push('untung ±' + rp(h.jual - h.beli) + '/bungkus');
  return parts.join(' · ');
}
function viewCelengan() {
  var today = L.todayStr(), ym = today.slice(0, 7);
  var streak = L.dailyStreak(state, today);
  var bulanIni = state.savings.filter(function (s) { return s.pocket === 'harian' && s.amount > 0 && s.date.slice(0, 7) === ym; })
    .reduce(function (sum, s) { return sum + s.amount; }, 0);
  var sudah = state.savings.some(function (s) { return s.pocket === 'harian' && s.type === 'nabung-harian' && s.date === today; });
  var penitip = L.botolanOwed(state);
  var customHtml = state.settings.customPockets.map(function (c) {
    var m = pMeta(c.id);
    return '<section class="card pocket-compact" style="border-top:5px solid ' + m.color + '">' +
      pocketHead(c.id, 'Catatan sendiri, terpisah dari kas') +
      '<div class="actions actions-sm"><button class="btn btn-small" style="background:' + m.color + ';color:#fff" data-act="custom-manual" data-id="' + c.id + '">＋ Tambah manual</button>' +
      '<button class="btn btn-ghost btn-small" data-act="custom-ambil" data-id="' + c.id + '">Ambil uang</button></div>' +
      savingHistory(c.id) + '</section>';
  }).join('');
  return '' +
  '<section class="card pocket-compact" style="border-top:5px solid ' + pMeta('harian').color + '">' +
    pocketHead('harian', 'Target ' + rp(state.settings.dailyTarget) + '/hari' + (streak ? ' · 🔥 ' + streak + ' hari' : '') + ' · bulan ini ' + rp(bulanIni)) +
    '<div class="actions actions-sm"><button class="btn btn-green btn-small" data-act="nabung-hari-ini" ' + (sudah ? 'disabled style="opacity:.5"' : '') + '>' + (sudah ? '✅ Sudah nabung hari ini' : 'Nabung Hari Ini ' + rp(state.settings.dailyTarget)) + '</button>' +
    '<button class="btn btn-ghost btn-small" data-act="harian-nabung">＋ Manual</button>' +
    '<button class="btn btn-ghost btn-small" data-act="harian-ambil">Ambil</button>' +
    '<button class="btn btn-ghost btn-small" data-act="harian-target">🎯 Target</button></div>' + savingHistory('harian') + '</section>' +

  '<section class="card pocket-compact" style="border-top:5px solid ' + pMeta('rokok').color + '">' +
    pocketHead('rokok', 'Kantong terpisah dari kas warung · jual per bungkus') +
    stockRow('Stok rokok', L.rokokStock(state) + ' bungkus', rokokHint(today), 'rokok-stock') +
    (L.rokokStock(state) <= 3 ? '<p style="margin:6px 2px 0"><span class="badge" style="background:' + (L.rokokStock(state) === 0 ? 'var(--red)' : '#d97706') + '">' + (L.rokokStock(state) === 0 ? '⚠️ Stok rokok habis' : '⚠️ Stok rokok menipis') + '</span></p>' : '') +
    '<div class="actions actions-sm"><button class="btn btn-purple btn-small" data-act="rokok-jual">＋ Penjualan</button>' +
    '<button class="btn btn-pink btn-small" data-act="rokok-stok">－ Beli stok</button>' +
    '<button class="btn btn-ghost btn-small" data-act="rokok-manual">＋ Manual</button>' +
    '<button class="btn btn-ghost btn-small" data-act="rokok-ambil">Ambil</button></div>' + savingHistory('rokok') + '</section>' +

  '<section class="card pocket-compact" style="border-top:5px solid ' + pMeta('botolan').color + '">' +
    pocketHead('botolan', 'Setoran penitip minuman — bukan uang kas') +
    stockRow('Stok botolan', L.botolanStockTotal(state) + ' botol', 'total semua penitip', 'botolan-stock') +
    '<div class="actions actions-sm"><button class="btn btn-teal btn-small" data-act="botolan-setor">＋ Setoran penitip</button>' +
    '<button class="btn btn-ghost btn-small" data-act="botolan-manual">＋ Manual</button></div>' +
    (penitip.length ? penitip.map(function (p) {
      var stokP = L.botolanStockOf(state, p.name);
      return '<div class="card penitip-compact"><div class="row"><span class="avatar avatar-sm" style="background:' + avColor(p.name) + '">' + initial(p.name) + '</span>' +
        '<div class="grow"><b>' + esc(p.name) + '</b><span class="muted">stok ' + stokP + ' botol' + (p.harga ? ' · ' + rp(p.harga) + '/botol' : '') + ' · terjual total ' + p.bottles + ' botol · terkumpul ' + rp(p.deposited) + '</span>' +
        '<span class="muted">harus diserahkan <b style="color:' + (p.owed > 0 ? 'var(--red)' : 'var(--green)') + '">' + rp(p.owed) + '</b>' +
        (p.lastHandedDate ? ' · terakhir diserahkan ' + fmtDate(p.lastHandedDate) + ' ' + rp(p.lastHandedAmount) : '') + '</span></div>' +
        (stokP === 0 ? '<span class="badge" style="background:var(--red)">⚠️ Stok habis</span>' : '') + '</div>' +
        '<div class="actions actions-sm">' + (p.owed > 0 ? '<button class="btn btn-teal btn-small" data-act="botolan-serah" data-name="' + esc(p.name) + '">🤝 Serahkan</button>' : '') +
        '<button class="btn btn-ghost btn-small" data-act="botolan-titipan" data-name="' + esc(p.name) + '">＋ Titipan masuk</button>' +
        '<button class="btn btn-ghost btn-small" data-act="botolan-setor" data-name="' + esc(p.name) + '">Setoran</button>' +
        '<button class="btn btn-ghost btn-small" data-act="botolan-stock-name" data-name="' + esc(p.name) + '">Atur stok</button></div></div>';
    }).join('') : '<p class="muted hist-none">Belum ada penitip minuman tercatat.</p>') +
    savingHistory('botolan') + '</section>' +

  customHtml +
  '<button class="btn btn-blue" style="width:100%;margin:12px 0" data-act="pocket-new">＋ Tambah catatan sendiri</button>' +
  manualListsHtml();
}

function manualChip(l) {
  return '<span class="label-chip" style="background:' + l.color + '22;color:' + l.color + ';border-color:' + l.color + '66"><span class="label-dot" style="background:' + l.color + '"></span>' + esc(l.name) + '</span>';
}
function manualListsHtml() {
  var lists = state.settings.manualLists || [];
  var html = '<h2 class="section">📋 Daftar manual</h2>';
  if (!lists.length) html += '<p class="muted">Buat daftar sendiri, kolomnya kamu tentukan sendiri. Mis. daftar stok, titipan, atau belanja: Nama | Jumlah | Keterangan.</p>';
  html += lists.map(function (l) {
    var head = l.columns.map(function (c, i) {
      return '<th><span class="ml-colname">' + esc(c) + '</span><button class="mini-btn mini-xs" data-act="ml-col-edit" data-id="' + l.id + '" data-idx="' + i + '" aria-label="Ganti nama kolom ' + esc(c) + '">✏️</button>' +
        '<button class="mini-btn mini-xs" data-act="ml-col-del" data-id="' + l.id + '" data-idx="' + i + '" aria-label="Hapus kolom ' + esc(c) + '">✕</button></th>';
    }).join('') + '<th class="ml-act"></th>';
    var body = l.rows.map(function (r, ri) {
      return '<tr>' + r.map(function (cell) { return '<td>' + esc(cell) + '</td>'; }).join('') +
        '<td class="ml-act"><button class="mini-btn" data-act="ml-row-edit" data-id="' + l.id + '" data-idx="' + ri + '" aria-label="Edit baris">✏️</button>' +
        '<button class="mini-btn" data-act="ml-row-del" data-id="' + l.id + '" data-idx="' + ri + '" aria-label="Hapus baris">🗑️</button></td></tr>';
    }).join('');
    return '<section class="card pocket-compact" style="border-top:5px solid ' + l.color + '">' +
      '<div class="row pocket-head"><div class="grow">' + manualChip(l) +
      '<span class="muted pocket-hint">' + l.rows.length + ' baris · ' + l.columns.length + ' kolom</span></div>' +
      '<button class="mini-btn" data-act="ml-edit" data-id="' + l.id + '" aria-label="Edit nama dan warna daftar">✏️</button>' +
      '<button class="mini-btn" data-act="ml-delete" data-id="' + l.id + '" aria-label="Hapus daftar">🗑️</button></div>' +
      '<div class="ml-wrap"><table class="ml-table"><thead><tr>' + head + '</tr></thead><tbody>' +
      (body || '<tr><td colspan="' + (l.columns.length + 1) + '" class="muted">Belum ada baris. Ketuk ＋ Baris untuk mengisi manual.</td></tr>') +
      '</tbody></table></div>' +
      '<div class="actions actions-sm"><button class="btn btn-small" style="background:' + l.color + ';color:#fff" data-act="ml-row-new" data-id="' + l.id + '">＋ Baris</button>' +
      '<button class="btn btn-ghost btn-small" data-act="ml-col-new" data-id="' + l.id + '">＋ Kolom</button></div></section>';
  }).join('');
  html += '<button class="btn btn-blue" style="width:100%;margin:12px 0" data-act="ml-new">＋ Buat daftar manual</button>';
  return html;
}
function manualListForm(existing) {
  openSheet(existing ? 'Edit nama & warna daftar' : 'Buat daftar manual',
    fText('name', 'Nama daftar', existing && existing.name, 'mis. Daftar Stok', true) +
    (existing ? '' : fText('columns', 'Kolom (pisahkan koma)', 'Nama, Jumlah, Keterangan', 'Nama, Jumlah, Keterangan') +
      '<p class="muted">Kolom bisa ditambah, diganti nama, atau dihapus kapan saja. Maksimal 8 kolom.</p>') +
    swatchPicker(existing ? existing.color : '#2563eb'),
    function () {
      var d = formData();
      var r = existing ? L.renameManualList(state, existing.id, d.name, d.color)
        : L.addManualList(state, d.name, d.color, String(d.columns || '').split(','));
      if (!r.ok) { toast(r.error); return; }
      done(existing ? 'Daftar jadi “' + d.name + '”.' : 'Daftar “' + d.name + '” dibuat. Ketuk ＋ Baris untuk mengisi.');
    });
}
function manualRowForm(list, idx) {
  var row = idx != null ? list.rows[idx] : null;
  openSheet((row ? 'Edit baris — ' : 'Tambah baris — ') + list.name,
    list.columns.map(function (c, i) { return fText('c' + i, c, row && row[i], 'isi ' + c.toLowerCase()); }).join(''),
    function () {
      var d = formData(), cells = list.columns.map(function (_, i) { return d['c' + i] || ''; });
      var r = row ? L.editManualRow(state, list.id, idx, cells) : L.addManualRow(state, list.id, cells);
      if (!r.ok) { toast(r.error); return; }
      done(row ? 'Baris diperbarui.' : 'Baris ditambahkan ke ' + list.name + '.');
    });
}

/* ---------- Laporan ---------- */
function viewLaporan() {
  var sum = L.monthSummary(state, reportMonth);
  var days = [], max = 1, i, d;
  for (i = 6; i >= 0; i--) {
    d = new Date(); d.setDate(d.getDate() - i);
    var ds = L.todayStr(d), net = 0;
    state.transactions.forEach(function (t) { if (t.date === ds) net += t.type === 'in' ? t.amount : -t.amount; });
    days.push({ label: d.toLocaleDateString('id-ID', { weekday: 'short' }), net: net });
    max = Math.max(max, Math.abs(net));
  }
  var byCat = {}, byMethod = {};
  state.transactions.forEach(function (t) {
    if (t.date.slice(0, 7) !== reportMonth) return;
    byCat[t.category] = (byCat[t.category] || 0) + (t.type === 'in' ? t.amount : -t.amount);
    byMethod[t.method] = (byMethod[t.method] || 0) + (t.type === 'in' ? t.amount : -t.amount);
  });
  function kvList(map) {
    var keys = Object.keys(map).sort(function (a, b) { return Math.abs(map[b]) - Math.abs(map[a]); });
    return keys.length ? keys.map(function (k) {
      return '<div class="kv"><span><span class="dot" style="display:inline-block;background:' + (CAT_COLORS[k] || '#0d9488') + '"></span> ' + esc(k) + '</span><b class="amt ' + (map[k] >= 0 ? 'in' : 'out') + '">' + rp(map[k]) + '</b></div>';
    }).join('') : '<p class="muted">Belum ada data bulan ini.</p>';
  }
  return '<div class="searchbar"><input id="reportMonth" type="month" value="' + esc(reportMonth) + '"></div>' +
    '<section class="hero"><small>Ringkasan bulan ini</small><div class="big">' + rp(sum.selisih) + '</div>' +
    '<div class="hero-row"><div class="hero-stat"><small>⬆ Masuk</small><strong>' + rp(sum.masuk) + '</strong></div>' +
    '<div class="hero-stat"><small>⬇ Keluar</small><strong>' + rp(sum.keluar) + '</strong></div></div></section>' +
    '<h2 class="section">Selisih kas 7 hari terakhir</h2><div class="card"><div class="bars">' +
    days.map(function (x) {
      return '<div class="barcol"><div class="bar' + (x.net < 0 ? ' neg' : '') + '" style="height:' + Math.max(4, Math.round(Math.abs(x.net) / max * 92)) + 'px" title="' + rp(x.net) + '"></div>' + esc(x.label) + '<br>' + rp(x.net) + '</div>';
    }).join('') + '</div></div>' +
    '<h2 class="section">Per kategori (bulan ini)</h2><div class="card">' + kvList(byCat) + '</div>' +
    '<h2 class="section">Per metode pembayaran (bulan ini)</h2><div class="card">' + kvList(byMethod) + '</div>' +
    '<h2 class="section">Di luar saldo kas</h2><div class="card">' +
    '<div class="kv"><span style="color:#dc2626;font-weight:700">🧾 Bon belum lunas</span><b style="color:#dc2626">' + rp(L.totalUnpaid(state)) + '</b></div>' +
    ['harian', 'rokok', 'botolan'].concat(state.settings.customPockets.map(function (c) { return c.id; })).map(function (pid) {
      var m = pMeta(pid);
      return '<div class="kv"><span>' + chipLabel(pid) + (pid === 'botolan' ? ' <small class="muted">(uang penitip)</small>' : '') + '</span><b style="color:' + m.color + '">' + rp(L.pocketBalance(state, pid)) + '</b></div>';
    }).join('') +
    '<div class="kv"><span>📦 Stok rokok</span><b>' + L.rokokStock(state) + ' bungkus</b></div>' +
    '<div class="kv"><span>📦 Stok botolan</span><b>' + L.botolanStockTotal(state) + ' botol</b></div>' +
    '<p class="muted">Kantong di atas tidak dicampur ke saldo kas warung.</p></div>';
}

/* ---------- Pembaruan aplikasi ---------- */
var updateStatusText = '';
var updateLatestVersion = '';
function cmpVersion(a, b) {
  var pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (var i = 0; i < 3; i++) { if ((pa[i]||0) !== (pb[i]||0)) return (pa[i]||0) - (pb[i]||0); }
  return 0;
}
async function checkUpdate() {
  updateStatusText = 'Memeriksa pembaruan…'; render();
  try {
    var r = await fetch('https://raw.githubusercontent.com/DLxmt/dl-buku-warung/main/package.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var j = await r.json();
    updateLatestVersion = String(j.version || '');
    if (updateLatestVersion && cmpVersion(updateLatestVersion, APP_VERSION) > 0) {
      updateStatusText = '🎉 Ada versi baru ' + updateLatestVersion + ' (versi kamu ' + APP_VERSION + '). Ketuk tombol di bawah untuk membuka halaman unduhnya, lalu pasang menimpa aplikasi ini — datamu tetap aman.';
    } else {
      updateStatusText = '✅ Sudah versi terbaru (' + APP_VERSION + ').';
    }
  } catch (e) {
    updateStatusText = 'Tidak bisa memeriksa pembaruan. Periksa koneksi internet, lalu coba lagi.';
  }
  render();
}

/* ---------- Data & Pengembang ---------- */
function viewData() {
  var lastBackup = '';
  try { lastBackup = localStorage.getItem('dl-buku-warung:last-drive-backup') || ''; } catch (e) {}
  var connected = syncConnected();
  var configured = syncConfigured();
  if (connected && configured && storageQuotaState === 'idle') fetchStorageQuota();
  var lastSize = syncMeta.lastBackupSize || (syncMeta.lastSyncAt ? payloadBytes(syncPayload(syncMeta.lastSyncedUpdatedAt || syncMeta.lastSyncAt)) : 0);
  var backupStatus, backupLast;
  if (!configured) {
    backupStatus = 'Cadangan Google Drive belum dikonfigurasi';
    backupLast = 'Isi GOOGLE_OAUTH_CLIENT_ID di www/js/config.js (panduan Google Cloud Console ada di README). Backup/restore manual di bawah tetap bisa dipakai.';
  } else if (!connected) {
    backupStatus = 'Catatan belum dicadangkan ke Google Drive';
    backupLast = 'Pilih akun Google kamu, sesudah itu catatan dicadangkan ke folder khusus aplikasi di Google Drive akun itu.';
  } else if (syncMeta.lastSyncAt) {
    backupStatus = 'Catatan Anda dicadangkan';
    backupLast = 'Cadangan terakhir: ' + new Date(syncMeta.lastSyncAt).toLocaleString('id-ID') + (lastSize ? ' · ' + fmtBackupSize(lastSize) : '');
  } else {
    backupStatus = 'Terhubung ke Google Drive';
    backupLast = 'Belum pernah mencadangkan dari perangkat ini. Ketuk Cadangkan Sekarang.';
  }
  var quotaLine;
  if (!connected) quotaLine = 'Hubungkan akun Google untuk melihat penyimpanan.';
  else if (storageQuotaState === 'done') quotaLine = storageQuotaText;
  else if (storageQuotaState === 'error') quotaLine = 'Kuota tidak bisa dibaca dari aplikasi ini. Ketuk Buka untuk melihatnya di Google.';
  else quotaLine = 'Memeriksa penyimpanan…';
  var freqSeg = ['manual', 'harian', 'mingguan'].map(function (f) {
    var label = f === 'manual' ? 'Manual' : (f === 'harian' ? 'Harian' : 'Mingguan');
    return '<button class="seg-btn' + (syncMeta.backupFreq === f ? ' on' : '') + '" data-act="backup-freq" data-v="' + f + '">' + label + '</button>';
  }).join('');
  var syncHtml =
    '<div class="backup-head"><div class="backup-cloud" aria-hidden="true">☁️<span class="backup-check">' + (connected && syncMeta.lastSyncAt ? '✅' : '') + '</span></div>' +
    '<b class="backup-status">' + esc(backupStatus) + '</b>' +
    '<p class="muted backup-last">' + esc(backupLast) + '</p>' +
    '<button class="btn btn-ghost backup-now" data-act="drive-backup-now"' + (configured ? '' : ' disabled') + '>Cadangkan Sekarang</button></div>' +
    '<div class="kv backup-row"><span class="grow"><b>Akun Google</b><small class="muted">' + esc(connected ? (syncMeta.email || 'Terhubung (email tidak terbaca)') : 'Belum ada akun terhubung') + '</small></span>' +
    '<button class="btn btn-ghost btn-small" data-act="drive-connect">' + (connected ? 'Ganti akun' : 'Pilih akun') + '</button></div>' +
    '<div class="kv backup-row"><span class="grow"><b>Kelola penyimpanan Google</b><small class="muted">' + esc(quotaLine) + '</small></span>' +
    '<button class="btn btn-ghost btn-small" data-act="open-storage">Buka</button></div>' +
    '<div class="backup-settings"><b>Pengaturan Cadangan</b>' +
    '<div class="kv backup-row"><span class="grow">Frekuensi cadangan<small class="muted">Harian/mingguan dicadangkan saat aplikasi dibuka bila sudah waktunya (bukan di latar belakang).</small></span>' +
    '<span class="seg">' + freqSeg + '</span></div>' +
    '<label class="switchrow"><input type="checkbox" id="syncToggle"' + (syncMeta.enabled ? ' checked' : '') + '><span>Sinkron otomatis<small>Upload otomatis ±3 detik sesudah data berubah; cek versi Drive saat aplikasi dibuka dan saat kembali online.</small></span></label></div>' +
    '<div class="actions"><button class="btn btn-teal btn-small" data-act="drive-restore">♻️ Pulihkan dari cadangan</button>' +
    (connected ? '<button class="btn btn-ghost btn-small" data-act="drive-disconnect">Putuskan</button>' : '') + '</div>' +
    '<p class="muted">Ketuk <b>Pilih akun</b> untuk memilih akun Google di HP ini, seperti WhatsApp. Catatan: selama aplikasi masih mode <b>Testing</b> di Google Cloud, akun yang dipilih harus terdaftar sebagai <b>test user</b> — akun lain akan ditolak Google.</p>' +
    (syncStatusText ? '<p class="muted">' + esc(syncStatusText) + '</p>' : '');
  return '<h2 class="section">Pengaturan aplikasi</h2>' +
    '<div class="card"><div class="kv"><span>🎨 Tema</span><span class="seg">' +
      '<button class="seg-btn' + (uiSettings.theme === 'terang' ? ' on' : '') + '" data-act="theme-set" data-v="terang">☀️ Terang</button>' +
      '<button class="seg-btn' + (uiSettings.theme === 'gelap' ? ' on' : '') + '" data-act="theme-set" data-v="gelap">🌙 Gelap</button></span></div>' +
    '<div class="scale-row"><span>🔍 Skala tampilan</span><b id="scaleLabel">' + uiSettings.scale + '%</b></div>' +
    '<input id="scaleRange" type="range" min="70" max="135" step="5" value="' + uiSettings.scale + '" aria-label="Skala tampilan">' +
    '<div class="scale-marks"><span>70%</span><span>100%</span><span>135%</span></div>' +
    '<div class="actions" style="margin-top:8px"><button class="btn btn-blue btn-small" data-act="scale-save">💾 Simpan skala</button></div>' +
    '<p class="muted">Geser untuk pratinjau, ketuk Simpan skala agar tersimpan.</p></div>' +
    '<h2 class="section">☁️ Cadangan</h2>' +
    '<div class="card backup-card">' + syncHtml + '</div>' +
    '<div class="card"><h3 style="margin:0 0 8px">Backup & restore manual</h3>' +
    '<p class="muted">Backup semua catatan ke Google Drive, atau restore dari file backup di Drive. Tanpa login tambahan — memakai aplikasi Google Drive yang sudah ada di HP ini.</p>' +
    '<div class="actions"><button class="btn btn-blue btn-small" data-act="drive-backup">☁️ Backup ke Google Drive</button>' +
    '<button class="btn btn-teal btn-small" data-act="drive-restore">☁️ Restore dari Google Drive</button></div>' +
    '<p class="muted">Backup: pilih <b>Drive</b> di menu bagikan yang muncul, lalu simpan. Restore: pilih file backup Buku Warung dari Drive; data sekarang diganti isi file itu setelah kamu konfirmasi.</p>' +
    (lastBackup ? '<div class="kv"><span>Backup Drive terakhir</span><b>' + esc(lastBackup) + '</b></div>' : '<p class="muted">Belum pernah backup ke Drive dari perangkat ini.</p>') +
    '<input type="file" id="fileDriveRestore" accept=".json,application/json" hidden></div>' +
    '<h2 class="section">Cadangan & pindah data</h2>' +
    '<div class="card"><p class="muted">Ekspor cadangan JSON berisi semua catatan: kas, bon, Celengan Harian, Uang Rokok, Celengan Botolan, dan target harian. Simpan file ini baik-baik — ini satu-satunya cadangan datamu.</p>' +
    '<div class="actions"><button class="btn btn-blue btn-small" data-act="export-json">⬇️ Ekspor cadangan JSON</button>' +
    '<button class="btn btn-teal btn-small" data-act="export-csv">⬇️ Ekspor CSV kas</button></div>' +
    '<div class="actions"><button class="btn btn-ghost btn-small" data-act="import-json-merge">⬆️ Impor JSON (gabung)</button>' +
    '<button class="btn btn-ghost btn-small" data-act="import-json-replace">⬆️ Impor JSON (ganti semua)</button></div>' +
    '<div class="actions"><button class="btn btn-ghost btn-small" data-act="import-csv">⬆️ Impor CSV kas</button></div>' +
    '<input type="file" id="fileJsonMerge" accept=".json,application/json" hidden>' +
    '<input type="file" id="fileJsonReplace" accept=".json,application/json" hidden>' +
    '<input type="file" id="fileCsv" accept=".csv,text/csv" hidden></div>' +
    '<h2 class="section">Pengembang</h2>' +
    '<div class="card devcard"><img class="devlogo" src="assets/icon.png" alt="Logo Buku Warung"><h3>Buku Warung</h3>' +
    '<p>Versi ' + APP_VERSION + '</p>' +
    '<p><b>Buku catatan digital untuk usaha yang rapi dan tenang.</b></p>' +
    '<p class="muted">Catat uang masuk-keluar per pagi, sore, dan malam; pantau bon pelanggan sampai lunas; pisahkan celengan harian, uang rokok, dan titipan botolan; lihat stok rokok &amp; botolan sekilas; lalu cadangkan semuanya ke Google Drive dengan sinkron otomatis. Cepat dicatat, jelas dibaca, aman tersimpan — bahkan saat offline.</p></div>' +
    '<div class="card"><div class="kv"><span>Nama aplikasi</span><b>Buku Warung</b></div>' +
    '<div class="kv"><span>Versi</span><b>' + APP_VERSION + '</b></div>' +
    '<div class="kv"><span>Pengembang</span><b>Mamat</b></div></div>' +
    '<div class="card update-row"><span class="grow"><b>🔄 Pembaruan</b><small class="muted">' +
      (updateStatusText ? esc(updateStatusText) : 'Versi ' + APP_VERSION + (updateLatestVersion ? ' · terbaru ' + esc(updateLatestVersion) : '')) + '</small></span>' +
      (updateLatestVersion && cmpVersion(updateLatestVersion, APP_VERSION) > 0
        ? '<button class="btn btn-green btn-small" data-act="open-update">⬇️ Update</button>'
        : '<button class="btn btn-ghost btn-small" data-act="check-update">Cek update</button>') +
    '</div>';
}

/* ---------- Sheet / formulir ---------- */
function openSheet(title, html, onSubmit) {
  document.getElementById('sheetTitle').textContent = title;
  document.getElementById('sheetForm').innerHTML = html +
    '<button class="btn btn-orange" style="width:100%;margin-top:18px" type="submit">💾 Simpan</button>';
  document.getElementById('sheetWrap').hidden = false;
  sheetSubmit = onSubmit;
}
function closeSheet() { document.getElementById('sheetWrap').hidden = true; sheetSubmit = null; }
function fmtRibuan(v) {
  var d = String(v == null ? '' : v).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return d.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
function fAmount(name, label, value) {
  return '<label class="f">' + label + '</label><input name="' + name + '" class="amt-input" type="text" inputmode="numeric" autocomplete="off" required value="' + (value ? fmtRibuan(value) : '') + '" placeholder="0">' +
    '<div class="quick-amts">' + [5000, 10000, 20000, 50000, 100000].map(function (a) {
      return '<button type="button" data-quick="' + a + '" data-target="' + name + '">' + rpReal(a) + '</button>';
    }).join('') + '</div>';
}
function fMoney(name, label, value) {
  return '<label class="f">' + label + '</label><input name="' + name + '" class="amt-input" type="text" inputmode="numeric" autocomplete="off" value="' + (value ? fmtRibuan(value) : '') + '" placeholder="0">';
}
function fQty(name, label, value) {
  return '<label class="f">' + label + '</label><input name="' + name + '" type="number" inputmode="numeric" min="0" value="' + (value || '') + '" placeholder="0">';
}
function fText(name, label, value, ph, required) {
  return '<label class="f">' + label + '</label><input name="' + name + '" type="text" value="' + esc(value || '') + '" placeholder="' + esc(ph || '') + '"' + (required ? ' required' : '') + '>';
}
function fDate(name, value) { return '<label class="f">Tanggal</label><input name="' + name + '" type="date" value="' + (value || L.todayStr()) + '" required>'; }
function fSelect(name, label, options, value) {
  return '<label class="f">' + label + '</label><select name="' + name + '">' + options.map(function (o) {
    return '<option' + (o === value ? ' selected' : '') + '>' + esc(o) + '</option>';
  }).join('') + '</select>';
}
function fSwitch(name, label, hint, checked) {
  return '<label class="switchrow"><input type="checkbox" name="' + name + '"' + (checked ? ' checked' : '') + '><span>' + label + '<small>' + hint + '</small></span></label>';
}
function fShift(value) {
  return '<label class="f">Waktu penjualan</label><select name="shift">' + L.SHIFTS.map(function (sh) {
    return '<option value="' + sh + '"' + (sh === value ? ' selected' : '') + '>' + L.SHIFT_LABELS[sh] + '</option>';
  }).join('') + '</select><p class="muted" style="margin:4px 2px 0">Otomatis mengikuti jam sekarang, bisa diganti.</p>';
}
function formData() {
  var fd = new FormData(document.getElementById('sheetForm')), out = {};
  fd.forEach(function (v, k) { out[k] = v; });
  return out;
}
function done(msg) { save(); closeSheet(); render(true); toast(msg); }

function txForm(type, existing) {
  var cats = type === 'in' ? L.CATEGORIES_IN : L.CATEGORIES_OUT;
  openSheet(existing ? 'Edit transaksi' : (type === 'in' ? 'Uang Masuk' : 'Uang Keluar'),
    fAmount('amount', 'Jumlah (Rp)', existing && existing.amount) +
    fSelect('category', 'Kategori', cats, existing && existing.category) +
    fSelect('method', 'Metode pembayaran', L.METHODS, existing && existing.method) +
    fShift(existing ? L.normShift(existing) : L.shiftNow()) +
    fDate('date', existing && existing.date) + fText('note', 'Catatan', existing && existing.note, 'boleh kosong'),
    function () {
      var d = formData();
      if (!Math.abs(L.num(d.amount))) { toast('Jumlah harus lebih dari Rp0.'); return; }
      if (existing) { Object.assign(existing, { amount: Math.abs(L.num(d.amount)), category: d.category, method: d.method, date: d.date, shift: d.shift, note: d.note }); }
      else L.addTx(state, { type: type, amount: d.amount, category: d.category, method: d.method, date: d.date, shift: d.shift, note: d.note });
      done(type === 'in' ? 'Uang masuk tercatat.' : 'Uang keluar tercatat.');
    });
}
function bonForm(existing) {
  openSheet(existing ? 'Edit bon' : 'Catat Bon Baru',
    fText('name', 'Nama pelanggan', existing && existing.name, 'mis. Budi', true) +
    fText('detail', 'Rincian pesanan', existing && existing.detail, 'mis. 2 kopi + 1 gorengan') +
    fAmount('total', 'Total bon (Rp)', existing && existing.total) +
    fDate('date', existing && existing.date) + fText('note', 'Catatan', existing && existing.note, 'boleh kosong'),
    function () {
      var d = formData();
      if (!Math.abs(L.num(d.total))) { toast('Total bon harus lebih dari Rp0.'); return; }
      if (existing) {
        existing.name = d.name; existing.detail = d.detail; existing.total = Math.abs(L.num(d.total));
        existing.date = d.date; existing.note = d.note;
        if (existing.paid > existing.total) existing.paid = existing.total;
      } else {
        state.bons.unshift({ id: L.uid(), name: d.name, detail: d.detail, total: Math.abs(L.num(d.total)), paid: 0, date: d.date, note: d.note, payments: [] });
      }
      done('Bon tersimpan.');
    });
}
function bonPayForm(bon) {
  var sisa = L.bonRemaining(bon);
  openSheet('Bayar bon ' + bon.name,
    '<p class="muted">Sisa bon: <b>' + rp(sisa) + '</b>. Isi sebagian untuk cicilan, atau penuh untuk lunas.</p>' +
    fAmount('amount', 'Jumlah bayar (Rp)', sisa) +
    fSelect('method', 'Metode pembayaran', L.METHODS, 'Tunai') + fDate('date') +
    fSwitch('recordCash', 'Catat juga sebagai uang masuk kas', 'Matikan kalau penjualan ini sudah pernah dicatat, supaya tidak dobel.', true),
    function () {
      var d = formData();
      var r = L.payBon(state, bon.id, d.amount, { recordCash: !!d.recordCash, method: d.method, date: d.date });
      if (!r.ok) { toast(r.error); return; }
      done('Pembayaran ' + rp(r.paid) + ' tercatat. Sisa ' + rp(r.remaining) + ' (' + r.status + ').');
    });
}
function botolanSetorForm(presetName, manual) {
  var names = L.botolanOwed(state).map(function (x) { return x.name; });
  openSheet(manual ? 'Tambah manual botolan' : 'Setoran penitip minuman',
    fText('name', 'Nama penitip', presetName, 'mis. Pak Haji', true) +
    (names.length ? '<datalist id="penitipList">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' : '') +
    fQty('qty', 'Botol terjual') +
    fMoney('harga', 'Harga per botol (Rp) — diingat untuk penitip ini', presetName ? L.botolanPriceOf(state, presetName) : 0) +
    fAmount('total', 'Total uang untuk penitip (Rp) — otomatis, bisa diubah') +
    fDate('date') + fText('note', 'Catatan', '', 'boleh kosong') +
    '<p class="muted">Uang ini milik penitip, tidak masuk kas warung. Stok botol penitip berkurang sesuai botol terjual.</p>',
    function () {
      var d = formData();
      var rr = L.botolanDeposit(state, d.name, d.total, { bottles: d.qty, harga: d.harga, date: d.date, note: d.note, manual: manual });
      if (!rr.ok) { toast(rr.error); return; }
      done('Setoran ' + d.name + ' ' + rp(rr.amount) + ' tercatat. Stok ' + rr.stock + ' botol.' + (rr.warning ? ' ⚠️ ' + rr.warning : ''));
    });
  var nameInput = document.querySelector('input[name="name"]');
  if (nameInput && names.length) nameInput.setAttribute('list', 'penitipList');
}
function pocketAmountForm(title, label, extraHtml, handler) {
  openSheet(title, fAmount('amount', label) + (extraHtml || '') + fDate('date') + fText('note', 'Catatan', '', 'boleh kosong'),
    function () { handler(formData()); });
}

/* ---------- Ekspor / impor ---------- */
function downloadBlob(filename, text, mime) {
  var blob = new Blob([text], { type: mime });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
async function exportFile(filename, text, mime, onDone) {
  var cap = window.Capacitor;
  try {
    if (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Filesystem) {
      var fs = cap.Plugins.Filesystem;
      await fs.writeFile({ path: filename, data: text, directory: 'DOCUMENTS', encoding: 'utf8' });
      var uri = await fs.getUri({ path: filename, directory: 'DOCUMENTS' });
      if (cap.Plugins.Share) {
        await cap.Plugins.Share.share({ title: filename, files: [uri.uri] });
        toast('File ' + filename + ' siap dibagikan/disimpan.');
        if (onDone) onDone();
        return;
      }
      toast('Tersimpan di Dokumen: ' + filename);
      if (onDone) onDone();
      return;
    }
  } catch (e) { /* jatuh ke unduhan browser */ }
  downloadBlob(filename, text, mime);
  toast('Mengunduh ' + filename);
  if (onDone) onDone();
}
function readFile(input, cb) {
  var file = input.files && input.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () { cb(String(reader.result || '')); input.value = ''; };
  reader.onerror = function () { toast('File tidak bisa dibaca.'); input.value = ''; };
  reader.readAsText(file);
}

/* ---------- Aksi ---------- */
document.addEventListener('input', function (ev) {
  var el = ev.target;
  if (!el.classList || !el.classList.contains('amt-input')) return;
  var pos = el.selectionStart, before = el.value.slice(0, pos).replace(/\D/g, '').length;
  el.value = fmtRibuan(el.value);
  var i = 0, seen = 0;
  while (i < el.value.length && seen < before) { if (/\d/.test(el.value[i])) seen++; i++; }
  try { el.setSelectionRange(i, i); } catch (e) {}
});
document.addEventListener('input', function (ev) {
  var el = ev.target;
  if (!el.name) return;
  if (el.name === 'total') { el.dataset.manual = '1'; return; }
  if (el.name !== 'qty' && el.name !== 'harga') return;
  var form = document.getElementById('sheetForm');
  var q = form.querySelector('input[name="qty"]'), h = form.querySelector('input[name="harga"]'), t = form.querySelector('input[name="total"]');
  if (!q || !h || !t || t.dataset.manual) return;
  var total = (L.num(q.value) || 0) * (L.num(h.value) || 0);
  t.value = total ? fmtRibuan(total) : '';
});
document.addEventListener('click', function (ev) {
  var tabBtn = ev.target.closest('[data-tab]');
  if (tabBtn) { tab = tabBtn.getAttribute('data-tab'); render(false); return; }
  if (ev.target.closest('[data-close]')) { closeSheet(); return; }
  var quick = ev.target.closest('[data-quick]');
  if (quick) {
    var input = document.querySelector('input[name="' + quick.getAttribute('data-target') + '"]');
    if (input) input.value = fmtRibuan(quick.getAttribute('data-quick'));
    return;
  }
  var sw = ev.target.closest('[data-swatch]');
  if (sw) {
    document.querySelectorAll('.swatch').forEach(function (x) { x.classList.toggle('on', x === sw); });
    var colorInput = document.querySelector('input[name="color"]');
    if (colorInput) colorInput.value = sw.getAttribute('data-swatch');
    return;
  }
  var el = ev.target.closest('[data-act]');
  if (!el) return;
  var act = el.getAttribute('data-act'), id = el.getAttribute('data-id');
  var bon = state.bons.filter(function (b) { return b.id === id; })[0];
  var tx = state.transactions.filter(function (t) { return t.id === id; })[0];

  if (act === 'toggle-hide') { uiSettings.hide = !uiSettings.hide; saveUiSettings(); render(true); toast(uiSettings.hide ? 'Saldo disembunyikan 🙈' : 'Saldo ditampilkan 👁️'); }
  else if (act === 'ml-new') manualListForm(null);
  else if (act === 'ml-edit') { var mlE = L.manualListOf(state, id); if (mlE) manualListForm(mlE); }
  else if (act === 'ml-delete') {
    var mlD = L.manualListOf(state, id);
    if (mlD && confirm('Hapus daftar “' + mlD.name + '” beserta ' + mlD.rows.length + ' barisnya?')) {
      var mlDr = L.deleteManualList(state, id);
      if (!mlDr.ok) { toast(mlDr.error); return; }
      save(); render(true); toast('Daftar “' + mlD.name + '” dihapus.');
    }
  }
  else if (act === 'ml-col-new') {
    var mlC = L.manualListOf(state, id);
    if (mlC) openSheet('Tambah kolom — ' + mlC.name, fText('name', 'Nama kolom baru', '', 'mis. Harga', true), function () {
      var r = L.addManualColumn(state, id, formData().name);
      if (!r.ok) { toast(r.error); return; }
      done('Kolom ditambahkan, baris lama menyesuaikan.');
    });
  }
  else if (act === 'ml-col-edit') {
    var mlCE = L.manualListOf(state, id), ci = Number(el.getAttribute('data-idx'));
    if (mlCE) openSheet('Ganti nama kolom', fText('name', 'Nama kolom', mlCE.columns[ci], '', true), function () {
      var r = L.renameManualColumn(state, id, ci, formData().name);
      if (!r.ok) { toast(r.error); return; }
      done('Nama kolom diganti.');
    });
  }
  else if (act === 'ml-col-del') {
    var mlCD = L.manualListOf(state, id), cdi = Number(el.getAttribute('data-idx'));
    if (mlCD && confirm('Hapus kolom “' + mlCD.columns[cdi] + '” beserta isinya di semua baris?')) {
      var mlCDr = L.deleteManualColumn(state, id, cdi);
      if (!mlCDr.ok) { toast(mlCDr.error); return; }
      save(); render(true); toast('Kolom dihapus.');
    }
  }
  else if (act === 'ml-row-new') { var mlR = L.manualListOf(state, id); if (mlR) manualRowForm(mlR, null); }
  else if (act === 'ml-row-edit') { var mlRE = L.manualListOf(state, id); if (mlRE) manualRowForm(mlRE, Number(el.getAttribute('data-idx'))); }
  else if (act === 'ml-row-del') {
    var mlRD = L.manualListOf(state, id), rdi = Number(el.getAttribute('data-idx'));
    if (mlRD && confirm('Hapus baris ini dari ' + mlRD.name + '?')) {
      var mlRDr = L.deleteManualRow(state, id, rdi);
      if (!mlRDr.ok) { toast(mlRDr.error); return; }
      save(); render(true); toast('Baris dihapus.');
    }
  }
  else if (act === 'tx-new') txForm(el.getAttribute('data-type'));
  else if (act === 'tx-edit' && tx) txForm(tx.type, tx);
  else if (act === 'tx-del' && tx && confirm('Hapus transaksi ' + tx.category + ' ' + rp(tx.amount) + '?')) {
    state.transactions = state.transactions.filter(function (t) { return t.id !== id; }); save(); render(); toast('Transaksi dihapus.');
  }
  else if (act === 'kas-filter') { kasFilter.type = el.getAttribute('data-v'); render(true); }
  else if (act === 'bon-filter') { bonFilter.status = el.getAttribute('data-v'); render(true); }
  else if (act === 'bon-new') bonForm(null);
  else if (act === 'bon-edit' && bon) bonForm(bon);
  else if (act === 'bon-pay' && bon) bonPayForm(bon);
  else if (act === 'bon-del' && bon && confirm('Hapus bon ' + bon.name + ' sebesar ' + rp(bon.total) + '?')) {
    state.bons = state.bons.filter(function (b) { return b.id !== id; }); save(); render(); toast('Bon dihapus.');
  }
  else if (act === 'nabung-hari-ini') {
    var r = L.nabungHariIni(state, L.todayStr());
    if (!r.ok) { toast(r.error); return; }
    save(); render(); toast('Nabung hari ini ' + rp(r.amount) + ' tercatat. 🔥');
  }
  else if (act === 'harian-nabung') pocketAmountForm('Nabung jumlah lain', 'Jumlah nabung (Rp)', '', function (d) {
    if (!Math.abs(L.num(d.amount))) { toast('Jumlah harus lebih dari Rp0.'); return; }
    L.addSaving(state, { pocket: 'harian', type: 'nabung', amount: Math.abs(L.num(d.amount)), date: d.date, note: d.note }); done('Tabungan bertambah.');
  });
  else if (act === 'harian-ambil') pocketAmountForm('Ambil tabungan', 'Jumlah diambil (Rp)', '', function (d) {
    var amt = Math.abs(L.num(d.amount));
    if (amt > L.pocketBalance(state, 'harian')) { toast('Saldo ' + pName('harian') + ' tidak cukup.'); return; }
    L.addSaving(state, { pocket: 'harian', type: 'ambil', amount: -amt, date: d.date, note: d.note }); done('Tabungan diambil ' + rp(amt) + '.');
  });
  else if (act === 'harian-target') openSheet('Target ' + pName('harian'),
    fAmount('target', 'Target nabung per hari (Rp)', state.settings.dailyTarget) +
    '<p class="muted">Awalnya Rp10.000. Ganti sesuai kemampuan warungmu.</p>',
    function () { var d = formData(); state.settings.dailyTarget = Math.max(0, L.num(d.target)) || 10000; done('Target harian jadi ' + rp(state.settings.dailyTarget) + '.'); });
  else if (act === 'rokok-jual') openSheet('Penjualan rokok (per bungkus)',
    fQty('qty', 'Jumlah bungkus terjual') +
    fMoney('harga', 'Harga jual per bungkus (Rp)', L.rokokHarga(state).jual) +
    fAmount('total', 'Total uang penjualan (Rp) — otomatis, bisa diubah') +
    fSwitch('recordCash', 'Catat juga ke kas warung', 'Awalnya mati: uangnya masuk kantong Uang Rokok. Nyalakan hanya kalau mau sekalian tercatat di kas.', false) +
    fDate('date') + fText('note', 'Catatan', '', 'boleh kosong'),
    function () {
      var d = formData();
      var rr = L.rokokEntry(state, 'jual', d.total, { bungkus: d.qty, harga: d.harga, recordCash: !!d.recordCash, date: d.date, note: d.note });
      if (!rr.ok) { toast(rr.error); return; }
      done('Penjualan rokok tercatat. Stok ' + rr.stock + ' bungkus.' + (rr.warning ? ' ⚠️ ' + rr.warning : ''));
    });
  else if (act === 'rokok-stok') openSheet('Beli stok rokok (per bungkus)',
    fQty('qty', 'Jumlah bungkus dibeli') +
    fMoney('harga', 'Harga beli per bungkus (Rp)', L.rokokHarga(state).beli) +
    fAmount('total', 'Total harga beli (Rp) — otomatis, bisa diubah') +
    (L.rokokHarga(state).jual && L.rokokHarga(state).beli ? '<p class="muted">Harga jual terakhir ' + rp(L.rokokHarga(state).jual) + '/bungkus · untung ±' + rp(L.rokokHarga(state).jual - L.rokokHarga(state).beli) + '/bungkus.</p>' : '') +
    fSwitch('recordCash', 'Catat juga sebagai uang keluar kas', 'Awalnya mati: pembelian mengurangi kantong Uang Rokok. Nyalakan hanya kalau uangnya dari kas warung.', false) +
    fDate('date') + fText('note', 'Catatan', '', 'boleh kosong'),
    function () {
      var d = formData();
      var rr = L.rokokEntry(state, 'stok', d.total, { bungkus: d.qty, harga: d.harga, recordCash: !!d.recordCash, date: d.date, note: d.note });
      if (!rr.ok) { toast(rr.error); return; }
      done('Stok rokok tercatat: ' + rr.stock + ' bungkus. Saldo rokok ' + rp(rr.balance) + '.');
    });
  else if (act === 'rokok-ambil') pocketAmountForm('Ambil ' + pName('rokok'), 'Jumlah diambil (Rp)', '', function (d) {
    var rr = L.rokokEntry(state, 'ambil', d.amount, { date: d.date, note: d.note });
    if (!rr.ok) { toast(rr.error); return; } done(pName('rokok') + ' diambil. Sisa ' + rp(rr.balance) + '.');
  });
  else if (act === 'rokok-manual') pocketAmountForm('Tambah manual ' + pName('rokok'), 'Jumlah ditambah (Rp)', '', function (d) {
    var rr = L.rokokEntry(state, 'manual', d.amount, { date: d.date, note: d.note });
    if (!rr.ok) { toast(rr.error); return; } done(pName('rokok') + ' bertambah. Saldo ' + rp(rr.balance) + '.');
  });
  else if (act === 'rokok-stock-plus' || act === 'rokok-stock-minus') {
    var adj = L.adjustRokokStock(state, act === 'rokok-stock-plus' ? 1 : -1);
    save(); render(); toast('Stok rokok ' + adj.stock + ' bungkus.' + (adj.clamped ? ' ⚠️ Stok tidak bisa minus.' : ''));
  }
  else if (act === 'rokok-stock-set') openSheet('Atur stok rokok',
    '<label class="f">Stok rokok sekarang (bungkus)</label><input name="stock" type="number" inputmode="numeric" min="0" required value="' + L.rokokStock(state) + '">',
    function () { var d = formData(); L.setRokokStock(state, d.stock); done('Stok rokok ' + L.rokokStock(state) + ' bungkus.'); });
  else if (act === 'botolan-manual') botolanSetorForm('', true);
  else if (act === 'botolan-stock-plus' || act === 'botolan-stock-minus') {
    var names = Object.keys(state.stock.botolan);
    L.botolanOwed(state).forEach(function (x) { if (names.indexOf(x.name) < 0) names.push(x.name); });
    if (names.length === 1) {
      var adjB = L.adjustBotolanStock(state, names[0], act === 'botolan-stock-plus' ? 1 : -1);
      save(); render(); toast('Stok botolan ' + names[0] + ': ' + adjB.stock + ' botol.' + (adjB.clamped ? ' ⚠️ Stok tidak bisa minus.' : ''));
    } else toast('Stok botolan diatur per penitip: ketuk Atur stok di kartu penitipnya.');
  }
  else if (act === 'botolan-stock-set' || act === 'botolan-stock-name') {
    var preset = el.getAttribute('data-name') || '';
    openSheet('Atur stok botolan',
      fText('name', 'Nama penitip', preset, 'mis. Pak Haji', true) +
      '<label class="f">Stok botol sekarang</label><input name="stock" type="number" inputmode="numeric" min="0" required value="' + (preset ? L.botolanStockOf(state, preset) : 0) + '">',
      function () { var d = formData(); var v = L.setBotolanStock(state, d.name, d.stock); done('Stok botolan ' + d.name + ': ' + v + ' botol.'); });
  }
  else if (act === 'botolan-setor') botolanSetorForm(el.getAttribute('data-name') || '', false);
  else if (act === 'botolan-titipan') {
    var tName = el.getAttribute('data-name') || '';
    openSheet('Titipan masuk' + (tName ? ' — ' + tName : ''),
      fText('name', 'Nama penitip', tName, 'mis. Pak Haji', true) +
      fQty('qty', 'Botol titipan masuk') +
      fMoney('harga', 'Harga per botol (Rp) — diingat untuk penitip ini', tName ? L.botolanPriceOf(state, tName) : 0) +
      fDate('date') + fText('note', 'Catatan', '', 'boleh kosong') +
      '<p class="muted">Titipan masuk hanya menambah stok botol, tanpa uang.</p>',
      function () {
        var d = formData();
        var rr = L.botolanTitipanMasuk(state, d.name, d.qty, { harga: d.harga, date: d.date, note: d.note });
        if (!rr.ok) { toast(rr.error); return; }
        done('Titipan ' + d.name + ' masuk. Stok ' + rr.stock + ' botol.');
      });
  }
  else if (act === 'botolan-serah') {
    var name = el.getAttribute('data-name');
    var owed = 0; L.botolanOwed(state).forEach(function (p) { if (p.name === name) owed = p.owed; });
    openSheet('Serahkan ke ' + name,
      '<p class="muted">Yang harus diserahkan: <b>' + rp(owed) + '</b>. Isi sebagian bila belum semua.</p>' +
      fAmount('amount', 'Jumlah diserahkan (Rp)', owed) + fDate('date') + fText('note', 'Catatan', '', 'boleh kosong'),
      function () {
        var d = formData();
        var rr = L.botolanHandOver(state, name, d.amount, { date: d.date, note: d.note });
        if (!rr.ok) { toast(rr.error); return; }
        done('Diserahkan ' + rp(rr.handed) + ' ke ' + name + '. Sisa kewajiban ' + rp(rr.remaining) + '.');
      });
  }
  else if (act === 'hist-toggle') { histExpand[id] = !histExpand[id]; render(true); }
  else if (act === 'pocket-new') pocketEditForm(null);
  else if (act === 'pocket-edit') pocketEditForm(id);
  else if (act === 'pocket-delete') {
    var delMeta = pMeta(id);
    if (confirm('Hapus catatan “' + delMeta.name + '” beserta semua riwayatnya? Saldo ' + rp(L.pocketBalance(state, id)) + ' akan hilang dari catatan.')) {
      var dr = L.deleteCustomPocket(state, id);
      if (!dr.ok) { toast(dr.error); return; }
      save(); render(); toast('Catatan “' + delMeta.name + '” dihapus.');
    }
  }
  else if (act === 'custom-manual' || act === 'custom-ambil') {
    var cid = id, cname = pName(cid), isAmbil = act === 'custom-ambil';
    pocketAmountForm((isAmbil ? 'Ambil dari ' : 'Tambah manual ') + cname, isAmbil ? 'Jumlah diambil (Rp)' : 'Jumlah ditambah (Rp)', '', function (d) {
      var rr = L.customEntry(state, cid, isAmbil ? 'ambil' : 'manual', d.amount, { date: d.date, note: d.note });
      if (!rr.ok) { toast(rr.error); return; }
      done(cname + (isAmbil ? ' berkurang. Sisa ' : ' bertambah. Saldo ') + rp(rr.balance) + '.');
    });
  }
  else if (act === 'saving-del' && confirm('Hapus catatan kantong ini? Saldo kantong akan berubah.')) {
    state.savings = state.savings.filter(function (s) { return s.id !== id; }); save(); render(); toast('Catatan dihapus.');
  }
  else if (act === 'export-json') {
    var payload = { app: 'Buku Warung', version: APP_VERSION, exportedAt: new Date().toISOString(), data: state };
    exportFile('buku-warung-cadangan-' + L.todayStr() + '.json', JSON.stringify(payload, null, 2), 'application/json');
  }
  else if (act === 'export-csv') exportFile('buku-warung-' + L.todayStr() + '.csv', L.txToCsv(state), 'text/csv');
  else if (act === 'import-json-merge') document.getElementById('fileJsonMerge').click();
  else if (act === 'import-json-replace') document.getElementById('fileJsonReplace').click();
  else if (act === 'import-csv') document.getElementById('fileCsv').click();
  else if (act === 'drive-backup') {
    var drivePayload = { app: 'Buku Warung', version: APP_VERSION, backupType: 'google-drive', exportedAt: new Date().toISOString(), data: state };
    exportFile('buku-warung-backup-drive-' + L.todayStr() + '.json', JSON.stringify(drivePayload, null, 2), 'application/json', function () {
      try { localStorage.setItem('dl-buku-warung:last-drive-backup', new Date().toLocaleString('id-ID')); } catch (e) {}
      render();
    });
  }
  else if (act === 'drive-restore') document.getElementById('fileDriveRestore').click();
  else if (act === 'scale-save') { saveUiSettings(); toast('Skala ' + uiSettings.scale + '% tersimpan 💾'); }
  else if (act === 'theme-set') { uiSettings.theme = el.getAttribute('data-v') === 'gelap' ? 'gelap' : 'terang'; saveUiSettings(); applyUiSettings(); render(true); }
  else if (act === 'check-update') checkUpdate();
  else if (act === 'open-update') window.open('https://github.com/DLxmt/dl-buku-warung/actions', '_blank');
  else if (act === 'drive-connect') connectDrive();
  else if (act === 'drive-backup-now') { if (syncConnected()) syncNow('manual'); else connectDrive(); }
  else if (act === 'open-storage') window.open('https://one.google.com/storage', '_blank');
  else if (act === 'backup-freq') {
    var fv = el.getAttribute('data-v');
    if (['manual', 'harian', 'mingguan'].indexOf(fv) >= 0) {
      syncMeta.backupFreq = fv; saveSyncMeta(); render(true);
      toast('Frekuensi cadangan: ' + (fv === 'manual' ? 'Manual' : fv === 'harian' ? 'Harian' : 'Mingguan') + '.');
      if (backupDue()) syncNow('jadwal');
    }
  }
  else if (act === 'drive-sync-now') syncNow('manual');
  else if (act === 'drive-disconnect') disconnectDrive();
});

document.addEventListener('input', function (ev) {
  if (ev.target.id === 'scaleRange') {
    uiSettings.scale = Math.min(135, Math.max(70, Number(ev.target.value) || 100));
    document.documentElement.style.zoom = String(uiSettings.scale / 100);
    document.documentElement.style.setProperty('--ui-scale', String(uiSettings.scale / 100)); document.documentElement.style.setProperty('--nav-grow', String(uiSettings.scale <= 100 ? 1 : 1 + (uiSettings.scale - 100) / 100 * 0.7));
    var lbl = document.getElementById('scaleLabel'); if (lbl) lbl.textContent = uiSettings.scale + '%';
  }
  if (ev.target.id === 'kasQ') { kasFilter.q = ev.target.value; var pos = ev.target.selectionStart; render(true); var n = document.getElementById('kasQ'); n.focus(); n.setSelectionRange(pos, pos); }
  if (ev.target.id === 'bonQ') { bonFilter.q = ev.target.value; var p2 = ev.target.selectionStart; render(true); var n2 = document.getElementById('bonQ'); n2.focus(); n2.setSelectionRange(p2, p2); }
});
document.addEventListener('change', function (ev) {
  if (ev.target.id === 'syncToggle') {
    syncMeta.enabled = !!ev.target.checked; saveSyncMeta();
    toast(syncMeta.enabled ? 'Sinkron otomatis menyala.' : 'Sinkron otomatis dimatikan.');
    if (syncMeta.enabled) syncNow('otomatis');
  }
  if (ev.target.id === 'kasMonth') { kasFilter.month = ev.target.value; render(); }
  if (ev.target.id === 'reportMonth') { reportMonth = ev.target.value || L.todayStr().slice(0, 7); render(); }
  if (ev.target.id === 'fileJsonMerge') readFile(ev.target, function (text) {
    try { state = L.mergeState(state, JSON.parse(text)); save(); render(); toast('Cadangan digabung ke data sekarang.'); }
    catch (e) { toast('File JSON tidak terbaca. Data lama tetap aman.'); }
  });
  if (ev.target.id === 'fileJsonReplace') readFile(ev.target, function (text) {
    try {
      var imported = L.normalizeState(JSON.parse(text));
      if (!confirm('Ganti SEMUA data sekarang dengan isi file cadangan? Data sekarang akan hilang.')) return;
      state = imported; save(); render(); toast('Data diganti dari file cadangan.');
    } catch (e) { toast('File JSON tidak terbaca. Data lama tetap aman.'); }
  });
  if (ev.target.id === 'fileDriveRestore') readFile(ev.target, function (text) {
    try {
      var parsed = JSON.parse(text);
      var importedDrive = L.normalizeState(parsed);
      var ringkas = importedDrive.transactions.length + ' transaksi, ' + importedDrive.bons.length + ' bon, ' + importedDrive.savings.length + ' catatan kantong';
      if (!confirm('Restore dari Google Drive? Data sekarang diganti isi file backup (' + ringkas + '). Data sekarang akan hilang.')) return;
      state = importedDrive; save(); render(); toast('Restore dari Google Drive selesai: ' + ringkas + '.');
    } catch (e) { toast('File backup Drive tidak terbaca. Data lama tetap aman.'); }
  });
  if (ev.target.id === 'fileCsv') readFile(ev.target, function (text) {
    var res = L.importCsvTx(state, text);
    if (!res.total) { toast('Tidak ada transaksi terbaca dari CSV itu.'); return; }
    save(); render(); toast(res.added + ' transaksi kas diimpor dari CSV' + (res.skipped ? ', ' + res.skipped + ' dobel dilewati.' : '.'));
  });
});
document.getElementById('sheetForm').addEventListener('submit', function (ev) {
  ev.preventDefault();
  if (sheetSubmit) sheetSubmit();
});

window.addEventListener('online', function () { syncNow('otomatis'); });
applyUiSettings();
try { render(); } catch (e) {
  document.getElementById('view').innerHTML = '<div class="empty">Aplikasi gagal membuka data tersimpan.<br><button class="btn btn-orange" onclick="localStorage.removeItem(\'' + L.STORAGE_KEY + '\');location.reload()">Mulai dari kosong</button></div>';
}
if (backupDue()) syncNow('jadwal'); else syncNow('otomatis');
