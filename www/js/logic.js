/* Logika uang Buku Warung - murni, bisa diuji di Node dan dipakai di browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KasLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var STORAGE_KEY = 'dl-buku-warung:v1';
  var CATEGORIES_IN = ['Penjualan kopi', 'Penjualan lain', 'Pembayaran bon', 'Lain-lain'];
  var CATEGORIES_OUT = ['Beli biji kopi', 'Bahan baku', 'Sewa', 'Listrik/air', 'Transport', 'Gaji', 'Wifi', 'Belanja', 'Lain-lain'];
  var METHODS = ['Tunai', 'QRIS', 'Transfer'];
  var SHIFTS = ['pagi', 'sore', 'malam'];
  var SHIFT_LABELS = { pagi: '🌅 Pagi', sore: '🌇 Sore', malam: '🌙 Malam' };
  function shiftForHour(h) { h = Number(h); if (h >= 4 && h < 12) return 'pagi'; if (h >= 12 && h < 18) return 'sore'; return 'malam'; }
  function shiftNow(d) { return shiftForHour((d || new Date()).getHours()); }
  function normShift(t) {
    var v = String((t && (t.shift || t.waktu)) || '').toLowerCase();
    if (SHIFTS.indexOf(v) >= 0) return v;
    var c = t && (t.createdAt || t.dibuatPada || t.timestamp);
    if (c) { var d = new Date(c); if (!isNaN(d)) return shiftForHour(d.getHours()); }
    return 'pagi'; // data lama tanpa jam: dianggap pagi
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 9); }
  function num(v) { var n = Number(String(v == null ? '' : v).replace(/\./g, '').replace(/[^0-9-]/g, '')); return isFinite(n) ? Math.round(n) : 0; }
  function todayStr(d) { d = d || new Date(); var p = function (x) { return String(x).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function validDate(s) {
    s = String(s || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return todayStr();
    var d = new Date(s + 'T12:00:00');
    return (!isNaN(d) && todayStr(d) === s) ? s : todayStr();
  }

  var POCKET_DEFS = {
    harian: { name: 'Celengan Harian', color: '#16a34a', icon: '🐷' },
    rokok: { name: 'Uang Rokok', color: '#9333ea', icon: '' },
    botolan: { name: 'Celengan Botolan', color: '#0d9488', icon: '' }
  };
  function normColor(c, fallback) {
    c = String(c || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : fallback;
  }
  function emptyState() {
    return { version: 1, settings: { dailyTarget: 10000, pocketMeta: {}, customPockets: [], manualLists: [], rokokHarga: { jual: 0, beli: 0 }, botolanHarga: {} }, transactions: [], bons: [], savings: [], stock: { rokokBungkus: 0, rokokSatuanBungkus: true, botolan: {} } };
  }
  function normCustomPockets(raw) {
    var out = [], seen = {};
    if (!Array.isArray(raw)) return out;
    raw.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var id = String(c.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
      var name = String(c.name || c.nama || '').trim();
      if (!id || POCKET_DEFS[id] || seen[id] || !name) return;
      seen[id] = true;
      out.push({ id: id, name: name, color: normColor(c.color, '#2563eb') });
    });
    return out;
  }
  function normPocketMeta(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(POCKET_DEFS).forEach(function (id) {
      var m = raw[id];
      if (!m || typeof m !== 'object') return;
      var name = String(m.name || '').trim();
      out[id] = { name: name || POCKET_DEFS[id].name, color: normColor(m.color, POCKET_DEFS[id].color) };
    });
    return out;
  }
  function ensureSettings(st) {
    if (!st.settings) st.settings = { dailyTarget: 10000 };
    if (!st.settings.pocketMeta) st.settings.pocketMeta = {};
    if (!Array.isArray(st.settings.customPockets)) st.settings.customPockets = [];
    if (!Array.isArray(st.settings.manualLists)) st.settings.manualLists = [];
    if (!st.settings.rokokHarga || typeof st.settings.rokokHarga !== 'object') st.settings.rokokHarga = { jual: 0, beli: 0 };
    st.settings.rokokHarga.jual = Math.max(0, num(st.settings.rokokHarga.jual));
    st.settings.rokokHarga.beli = Math.max(0, num(st.settings.rokokHarga.beli));
    if (!st.settings.botolanHarga || typeof st.settings.botolanHarga !== 'object') st.settings.botolanHarga = {};
    return st.settings;
  }
  function pocketMeta(st, id) {
    var set = ensureSettings(st);
    if (POCKET_DEFS[id]) {
      var m = set.pocketMeta[id] || {};
      return { id: id, name: String(m.name || '').trim() || POCKET_DEFS[id].name, color: normColor(m.color, POCKET_DEFS[id].color), icon: POCKET_DEFS[id].icon, custom: false };
    }
    var c = set.customPockets.filter(function (x) { return x.id === id; })[0];
    if (c) return { id: id, name: c.name, color: normColor(c.color, '#2563eb'), icon: '', custom: true };
    return { id: id, name: String(id || ''), color: '#2563eb', icon: '', custom: true };
  }
  function allPockets(st) {
    return ['harian', 'rokok', 'botolan'].concat(ensureSettings(st).customPockets.map(function (c) { return c.id; }))
      .map(function (id) { return pocketMeta(st, id); });
  }
  function addCustomPocket(st, name, color) {
    name = String(name || '').trim();
    if (!name) return { ok: false, error: 'Nama catatan wajib diisi.' };
    var id = 'catatan-' + uid();
    ensureSettings(st).customPockets.push({ id: id, name: name, color: normColor(color, '#2563eb') });
    return { ok: true, id: id };
  }
  function renamePocket(st, id, name, color) {
    name = String(name || '').trim();
    if (!name) return { ok: false, error: 'Nama catatan wajib diisi.' };
    var set = ensureSettings(st);
    if (POCKET_DEFS[id]) {
      set.pocketMeta[id] = { name: name, color: normColor(color, pocketMeta(st, id).color) };
      return { ok: true };
    }
    var c = set.customPockets.filter(function (x) { return x.id === id; })[0];
    if (!c) return { ok: false, error: 'Catatan tidak ditemukan.' };
    c.name = name; c.color = normColor(color, c.color);
    return { ok: true };
  }
  function deleteCustomPocket(st, id) {
    var set = ensureSettings(st);
    if (POCKET_DEFS[id]) return { ok: false, error: 'Catatan bawaan tidak bisa dihapus.' };
    set.customPockets = set.customPockets.filter(function (c) { return c.id !== id; });
    st.savings = st.savings.filter(function (s) { return s.pocket !== id; });
    return { ok: true };
  }
  function customEntry(st, id, kind, amount, opts) {
    opts = opts || {};
    var amt = Math.abs(num(amount));
    if (!amt) return { ok: false, error: 'Jumlah harus lebih dari Rp0.' };
    if (kind === 'ambil' && amt > pocketBalance(st, id)) return { ok: false, error: 'Saldo ' + pocketMeta(st, id).name + ' tidak cukup.' };
    addSaving(st, { pocket: id, type: kind === 'ambil' ? 'ambil' : 'manual', amount: kind === 'ambil' ? -amt : amt, date: validDate(opts.date), note: opts.note || (kind === 'ambil' ? 'Ambil' : 'Tambah manual') });
    return { ok: true, balance: pocketBalance(st, id) };
  }

  /* Daftar manual: kolom & baris bebas buatan pengguna, ikut cadangan/sinkron. */
  function normManualLists(raw) {
    var out = [], seen = {};
    if (!Array.isArray(raw)) return out;
    raw.forEach(function (l) {
      if (!l || typeof l !== 'object') return;
      var id = String(l.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
      var name = String(l.name || l.nama || '').trim();
      if (!id || seen[id] || !name) return;
      seen[id] = true;
      var cols = (Array.isArray(l.columns) ? l.columns : []).map(function (c) { return String(c == null ? '' : c).trim() || 'Kolom'; }).slice(0, 8);
      if (!cols.length) cols = ['Nama', 'Jumlah', 'Keterangan'];
      var rows = (Array.isArray(l.rows) ? l.rows : []).slice(0, 500).map(function (r) {
        var cells = Array.isArray(r) ? r : [r];
        return cols.map(function (_, i) { return String(cells[i] == null ? '' : cells[i]); });
      });
      out.push({ id: id, name: name, color: normColor(l.color, '#2563eb'), columns: cols, rows: rows });
    });
    return out;
  }
  function manualListOf(st, id) {
    return ensureSettings(st).manualLists.filter(function (l) { return l.id === id; })[0] || null;
  }
  function addManualList(st, name, color, columns) {
    name = String(name || '').trim();
    if (!name) return { ok: false, error: 'Nama daftar wajib diisi.' };
    var cols = (Array.isArray(columns) ? columns : []).map(function (c) { return String(c || '').trim(); }).filter(Boolean).slice(0, 8);
    if (!cols.length) cols = ['Nama', 'Jumlah', 'Keterangan'];
    var id = 'daftar-' + uid();
    ensureSettings(st).manualLists.push({ id: id, name: name, color: normColor(color, '#2563eb'), columns: cols, rows: [] });
    return { ok: true, id: id };
  }
  function renameManualList(st, id, name, color) {
    name = String(name || '').trim();
    if (!name) return { ok: false, error: 'Nama daftar wajib diisi.' };
    var l = manualListOf(st, id);
    if (!l) return { ok: false, error: 'Daftar tidak ditemukan.' };
    l.name = name; l.color = normColor(color, l.color);
    return { ok: true };
  }
  function deleteManualList(st, id) {
    var set = ensureSettings(st), before = set.manualLists.length;
    set.manualLists = set.manualLists.filter(function (l) { return l.id !== id; });
    return before !== set.manualLists.length ? { ok: true } : { ok: false, error: 'Daftar tidak ditemukan.' };
  }
  function addManualColumn(st, id, name) {
    var l = manualListOf(st, id);
    if (!l) return { ok: false, error: 'Daftar tidak ditemukan.' };
    if (l.columns.length >= 8) return { ok: false, error: 'Maksimal 8 kolom.' };
    l.columns.push(String(name || '').trim() || 'Kolom ' + (l.columns.length + 1));
    l.rows.forEach(function (r) { r.push(''); });
    return { ok: true };
  }
  function renameManualColumn(st, id, idx, name) {
    var l = manualListOf(st, id);
    if (!l || !l.columns[idx]) return { ok: false, error: 'Kolom tidak ditemukan.' };
    name = String(name || '').trim();
    if (!name) return { ok: false, error: 'Nama kolom wajib diisi.' };
    l.columns[idx] = name;
    return { ok: true };
  }
  function deleteManualColumn(st, id, idx) {
    var l = manualListOf(st, id);
    if (!l || !l.columns[idx]) return { ok: false, error: 'Kolom tidak ditemukan.' };
    if (l.columns.length <= 1) return { ok: false, error: 'Daftar harus punya minimal 1 kolom.' };
    l.columns.splice(idx, 1);
    l.rows.forEach(function (r) { r.splice(idx, 1); });
    return { ok: true };
  }
  function normCells(l, cells) {
    cells = Array.isArray(cells) ? cells : [];
    return l.columns.map(function (_, i) { return String(cells[i] == null ? '' : cells[i]).trim(); });
  }
  function addManualRow(st, id, cells) {
    var l = manualListOf(st, id);
    if (!l) return { ok: false, error: 'Daftar tidak ditemukan.' };
    var row = normCells(l, cells);
    if (!row.some(Boolean)) return { ok: false, error: 'Isi minimal satu kolom.' };
    l.rows.push(row);
    return { ok: true, index: l.rows.length - 1 };
  }
  function editManualRow(st, id, idx, cells) {
    var l = manualListOf(st, id);
    if (!l || !l.rows[idx]) return { ok: false, error: 'Baris tidak ditemukan.' };
    var row = normCells(l, cells);
    if (!row.some(Boolean)) return { ok: false, error: 'Isi minimal satu kolom.' };
    l.rows[idx] = row;
    return { ok: true };
  }
  function deleteManualRow(st, id, idx) {
    var l = manualListOf(st, id);
    if (!l || !l.rows[idx]) return { ok: false, error: 'Baris tidak ditemukan.' };
    l.rows.splice(idx, 1);
    return { ok: true };
  }

  function normTx(t) {
    if (!t || typeof t !== 'object') return null;
    var typeRaw = String(t.type || t.jenis || t.arah || '').toLowerCase();
    var type = (typeRaw.indexOf('out') >= 0 || typeRaw.indexOf('keluar') >= 0) ? 'out' : 'in';
    var amount = Math.abs(num(t.amount != null ? t.amount : (t.jumlah != null ? t.jumlah : t.nominal)));
    if (!amount) return null;
    return {
      id: String(t.id || uid()), type: type,
      category: String(t.category || t.kategori || 'Lain-lain'),
      method: METHODS.indexOf(t.method || t.metode) >= 0 ? (t.method || t.metode) : 'Tunai',
      amount: amount, date: validDate(t.date || t.tanggal), shift: normShift(t),
      createdAt: String(t.createdAt || ''),
      note: String(t.note || t.catatan || t.keterangan || '')
    };
  }
  function normBon(b) {
    if (!b || typeof b !== 'object') return null;
    var total = Math.abs(num(b.total != null ? b.total : (b.jumlah != null ? b.jumlah : b.amount)));
    if (!total && !b.name && !b.nama) return null;
    var payments = Array.isArray(b.payments) ? b.payments.map(function (p) {
      return { id: String(p.id || uid()), amount: Math.abs(num(p.amount != null ? p.amount : p.jumlah)), date: validDate(p.date || p.tanggal), recordCash: !!p.recordCash };
    }).filter(function (p) { return p.amount > 0; }) : [];
    var paid = payments.length ? payments.reduce(function (s, p) { return s + p.amount; }, 0)
      : Math.abs(num(b.paid != null ? b.paid : (b.dibayar != null ? b.dibayar : b.terbayar)));
    if (paid > total) paid = total;
    if (!payments.length && paid > 0) payments = [{ id: uid(), amount: paid, date: validDate(b.date || b.tanggal), recordCash: false }];
    return {
      id: String(b.id || uid()), name: String(b.name || b.nama || 'Tanpa nama'),
      detail: String(b.detail || b.rincian || b.pesanan || ''), total: total, paid: paid,
      date: validDate(b.date || b.tanggal), note: String(b.note || b.catatan || ''), payments: payments
    };
  }
  function normSaving(s, allowedCustom) {
    if (!s || typeof s !== 'object') return null;
    var pocket = String(s.pocket || s.kantong || '').toLowerCase();
    var isBuiltin = ['harian', 'rokok', 'botolan'].indexOf(pocket) >= 0;
    var isCustom = allowedCustom ? allowedCustom.indexOf(pocket) >= 0 : /^catatan-[a-z0-9-]+$/.test(pocket);
    if (!isBuiltin && !isCustom) return null;
    var amount = num(s.amount != null ? s.amount : (s.jumlah != null ? s.jumlah : s.nominal));
    var type = String(s.type || s.jenis || 'masuk');
    if (!amount && type !== 'titipan') return null; // titipan masuk: stok bertambah tanpa uang
    return {
      id: String(s.id || uid()), pocket: pocket, type: type,
      amount: amount, date: validDate(s.date || s.tanggal), note: String(s.note || s.catatan || ''),
      name: String(s.name || s.nama || s.penitip || ''),
      bottles: Math.abs(num(s.bottles != null ? s.bottles : s.botol)),
      batang: Math.abs(num(s.batang)), bungkus: Math.abs(num(s.bungkus)),
      harga: Math.max(0, num(s.harga))
    };
  }

  /* Toleran terhadap cadangan lama/tidak lengkap: tidak pernah melempar error. */
  function normalizeState(raw) {
    var st = emptyState();
    try {
      if (!raw || typeof raw !== 'object') return st;
      var src = (raw.data && typeof raw.data === 'object') ? raw.data : raw;
      var target = num(src.settings && (src.settings.dailyTarget != null ? src.settings.dailyTarget : src.settings.targetHarian));
      if (target > 0) st.settings.dailyTarget = target;
      st.settings.pocketMeta = normPocketMeta(src.settings && src.settings.pocketMeta);
      st.settings.customPockets = normCustomPockets(src.settings && src.settings.customPockets);
      st.settings.manualLists = normManualLists(src.settings && src.settings.manualLists);
      var rh = (src.settings && src.settings.rokokHarga) || {};
      st.settings.rokokHarga = { jual: Math.max(0, num(rh.jual)), beli: Math.max(0, num(rh.beli)) };
      var bh = (src.settings && src.settings.botolanHarga) || {};
      if (bh && typeof bh === 'object') Object.keys(bh).forEach(function (k) { var v = Math.max(0, num(bh[k])); if (v > 0) st.settings.botolanHarga[String(k)] = v; });
      var txs = src.transactions || src.kas || src.transaksi || [];
      var bons = src.bons || src.bon || src.daftarBon || [];
      var savs = src.savings || src.celengan || src.kantong || [];
      if (Array.isArray(txs)) st.transactions = txs.map(normTx).filter(Boolean);
      if (Array.isArray(bons)) st.bons = bons.map(normBon).filter(Boolean);
      if (Array.isArray(savs)) { var allowed = st.settings.customPockets.map(function (c) { return c.id; }); st.savings = savs.map(function (x) { return normSaving(x, allowed); }).filter(Boolean); }
      var stk = src.stock || src.stok || {};
      /* Migrasi sekali: stok lama bersatuan lama -> bungkus (dibagi isi per bungkus, dibulatkan).
         Data baru sudah rokokBungkus + flag rokokSatuanBungkus, tidak dikonversi lagi. */
      if (stk.rokokBungkus != null || stk.rokokSatuanBungkus) {
        st.stock.rokokBungkus = Math.max(0, num(stk.rokokBungkus));
      } else {
        var lama = Math.max(0, num(stk.rokokBatang != null ? stk.rokokBatang : stk.rokok));
        var per = num(stk.rokokPerBungkus) > 0 ? num(stk.rokokPerBungkus) : 12;
        st.stock.rokokBungkus = lama > 0 ? Math.round(lama / per) : 0;
      }
      st.stock.rokokSatuanBungkus = true;
      var bot = stk.botolan || {};
      if (bot && typeof bot === 'object') Object.keys(bot).forEach(function (k) { st.stock.botolan[String(k)] = Math.max(0, num(bot[k])); });
    } catch (e) { return emptyState(); }
    return st;
  }

  function mergeState(current, imported) {
    var out = normalizeState(JSON.parse(JSON.stringify(current || emptyState())));
    var inc = normalizeState(imported);
    function addAll(list, items) {
      var seen = {}; list.forEach(function (x) { seen[x.id] = true; });
      items.forEach(function (x) { if (!seen[x.id]) { list.push(x); seen[x.id] = true; } });
    }
    inc.settings.customPockets.forEach(function (c) {
      if (!out.settings.customPockets.some(function (x) { return x.id === c.id; })) out.settings.customPockets.push(c);
    });
    inc.settings.manualLists.forEach(function (l) {
      if (!out.settings.manualLists.some(function (x) { return x.id === l.id; })) out.settings.manualLists.push(l);
    });
    Object.keys(inc.settings.pocketMeta).forEach(function (id) {
      if (!out.settings.pocketMeta[id]) out.settings.pocketMeta[id] = inc.settings.pocketMeta[id];
    });
    addAll(out.transactions, inc.transactions);
    addAll(out.bons, inc.bons);
    addAll(out.savings, inc.savings);
    if (!out.stock.rokokBungkus && inc.stock.rokokBungkus) out.stock.rokokBungkus = inc.stock.rokokBungkus;
    if (!out.settings.rokokHarga.jual && inc.settings.rokokHarga.jual) out.settings.rokokHarga.jual = inc.settings.rokokHarga.jual;
    if (!out.settings.rokokHarga.beli && inc.settings.rokokHarga.beli) out.settings.rokokHarga.beli = inc.settings.rokokHarga.beli;
    Object.keys(inc.settings.botolanHarga).forEach(function (k) { if (!out.settings.botolanHarga[k]) out.settings.botolanHarga[k] = inc.settings.botolanHarga[k]; });
    Object.keys(inc.stock.botolan).forEach(function (k) { if (!(k in out.stock.botolan)) out.stock.botolan[k] = inc.stock.botolan[k]; });
    return out;
  }

  function cashBalance(st) {
    return st.transactions.reduce(function (s, t) { return s + (t.type === 'in' ? t.amount : -t.amount); }, 0);
  }
  function addTx(st, tx) {
    tx = tx || {};
    if (!tx.shift) tx.shift = shiftNow();
    if (!tx.createdAt) tx.createdAt = new Date().toISOString();
    var t = normTx(tx); if (!t) return null; st.transactions.unshift(t); return t;
  }
  function salesByShift(st, date) {
    date = validDate(date);
    var out = { pagi: { items: [], total: 0 }, sore: { items: [], total: 0 }, malam: { items: [], total: 0 } };
    st.transactions.forEach(function (t) {
      if (t.date !== date || t.type !== 'in') return;
      var sh = normShift(t); out[sh].items.push(t); out[sh].total += t.amount;
    });
    return out;
  }
  /* Stok: tidak pernah negatif; pengurangan berlebih dipotong di 0 + peringatan. */
  function ensureStock(st) {
    if (!st.stock) st.stock = emptyState().stock;
    if (!st.stock.botolan) st.stock.botolan = {};
    if (st.stock.rokokBungkus == null) { // state lama yang belum lewat normalize: konversi sekali
      var lama = Math.max(0, num(st.stock.rokokBatang));
      var per = num(st.stock.rokokPerBungkus) > 0 ? num(st.stock.rokokPerBungkus) : 12;
      st.stock.rokokBungkus = lama > 0 ? Math.round(lama / per) : 0;
    }
    st.stock.rokokSatuanBungkus = true;
    delete st.stock.rokokBatang; delete st.stock.rokokPerBungkus;
    return st.stock;
  }
  function rokokStock(st) { return Math.max(0, num(ensureStock(st).rokokBungkus)); }
  function adjustRokokStock(st, delta) {
    var stk = ensureStock(st), want = stk.rokokBungkus + num(delta);
    stk.rokokBungkus = Math.max(0, want);
    return { stock: stk.rokokBungkus, clamped: want < 0 };
  }
  function setRokokStock(st, value) { ensureStock(st).rokokBungkus = Math.max(0, num(value)); return st.stock.rokokBungkus; }
  function rokokHarga(st) { return ensureSettings(st).rokokHarga; }
  function rokokTerjualHariIni(st, date) {
    date = validDate(date);
    var out = { bungkus: 0, total: 0 };
    st.savings.forEach(function (s) {
      if (s.pocket === 'rokok' && s.type === 'jual' && s.date === date) { out.bungkus += s.bungkus || 0; out.total += s.amount; }
    });
    return out;
  }
  function botolanStockOf(st, name) { return Math.max(0, num(ensureStock(st).botolan[name])); }
  function botolanStockTotal(st) { var b = ensureStock(st).botolan; return Object.keys(b).reduce(function (s, k) { return s + Math.max(0, num(b[k])); }, 0); }
  function adjustBotolanStock(st, name, delta) {
    name = String(name || '').trim(); if (!name) return { stock: 0, clamped: false };
    var stk = ensureStock(st), want = botolanStockOf(st, name) + num(delta);
    stk.botolan[name] = Math.max(0, want);
    return { stock: stk.botolan[name], clamped: want < 0 };
  }
  function setBotolanStock(st, name, value) {
    name = String(name || '').trim(); if (!name) return 0;
    ensureStock(st).botolan[name] = Math.max(0, num(value)); return st.stock.botolan[name];
  }

  function bonRemaining(b) { return Math.max(0, b.total - b.paid); }
  function bonStatus(b) { if (bonRemaining(b) <= 0) return 'LUNAS'; return b.paid > 0 ? 'DICICIL' : 'BELUM BAYAR'; }
  function totalUnpaid(st) { return st.bons.reduce(function (s, b) { return s + bonRemaining(b); }, 0); }

  function payBon(st, bonId, amount, opts) {
    opts = opts || {};
    var bon = st.bons.filter(function (b) { return b.id === bonId; })[0];
    if (!bon) return { ok: false, error: 'Bon tidak ditemukan.' };
    var sisa = bonRemaining(bon);
    var bayar = Math.min(Math.abs(num(amount)), sisa);
    if (bayar <= 0) return { ok: false, error: sisa <= 0 ? 'Bon ini sudah lunas.' : 'Jumlah bayar harus lebih dari Rp0.' };
    var date = validDate(opts.date);
    bon.paid += bayar;
    bon.payments.push({ id: uid(), amount: bayar, date: date, recordCash: !!opts.recordCash });
    if (opts.recordCash) {
      addTx(st, { type: 'in', category: 'Pembayaran bon', method: opts.method || 'Tunai', amount: bayar, date: date, shift: opts.shift, note: 'Bayar bon ' + bon.name });
    }
    return { ok: true, paid: bayar, remaining: bonRemaining(bon), status: bonStatus(bon) };
  }

  function pocketBalance(st, pocket) {
    return st.savings.filter(function (s) { return s.pocket === pocket; })
      .reduce(function (sum, s) { return sum + s.amount; }, 0);
  }
  function addSaving(st, entry) { var e = normSaving(entry); if (!e) return null; st.savings.unshift(e); return e; }

  function nabungHariIni(st, date) {
    date = validDate(date);
    var sudah = st.savings.some(function (s) { return s.pocket === 'harian' && s.type === 'nabung-harian' && s.date === date; });
    if (sudah) return { ok: false, error: 'Celengan Harian hari ini sudah diisi, tidak dobel.' };
    var target = st.settings.dailyTarget > 0 ? st.settings.dailyTarget : 10000;
    addSaving(st, { pocket: 'harian', type: 'nabung-harian', amount: target, date: date, note: 'Nabung harian' });
    return { ok: true, amount: target };
  }
  function dailyStreak(st, date) {
    var days = {};
    st.savings.forEach(function (s) { if (s.pocket === 'harian' && s.type === 'nabung-harian') days[s.date] = true; });
    var d = new Date(validDate(date) + 'T12:00:00');
    if (!days[todayStr(d)]) d.setDate(d.getDate() - 1); // streak kemarin masih hidup pagi ini
    var streak = 0;
    while (days[todayStr(d)]) { streak++; d.setDate(d.getDate() - 1); }
    return streak;
  }

  /* Uang Rokok: jual & beli per BUNGKUS. Kantong terpisah; kas hanya bergerak bila recordCash true.
     Total boleh kosong bila bungkus x harga terisi (dihitung otomatis); harga terakhir diingat. */
  function rokokEntry(st, kind, amount, opts) {
    opts = opts || {};
    var bungkus = Math.abs(num(opts.bungkus));
    var harga = Math.max(0, num(opts.harga));
    var amt = Math.abs(num(amount));
    if (!amt && bungkus > 0 && harga > 0) amt = bungkus * harga;
    if (!amt) return { ok: false, error: 'Jumlah harus lebih dari Rp0. Isi bungkus dan harga, atau totalnya.' };
    var date = validDate(opts.date);
    var stockWarn = '';
    if (kind === 'manual') {
      addSaving(st, { pocket: 'rokok', type: 'manual', amount: amt, date: date, note: opts.note || 'Tambah manual uang rokok' });
    } else if (kind === 'jual') {
      if (harga > 0) rokokHarga(st).jual = harga;
      if (bungkus > 0 && adjustRokokStock(st, -bungkus).clamped) stockWarn = 'Stok rokok kurang dari penjualan, stok dipotong jadi 0 bungkus.';
      addSaving(st, { pocket: 'rokok', type: 'jual', amount: amt, date: date, note: opts.note || 'Penjualan rokok', bungkus: bungkus, harga: harga });
      if (opts.recordCash) addTx(st, { type: 'in', category: 'Penjualan lain', method: opts.method || 'Tunai', amount: amt, date: date, note: 'Penjualan rokok' });
    } else if (kind === 'stok') {
      if (harga > 0) rokokHarga(st).beli = harga;
      if (bungkus > 0) adjustRokokStock(st, bungkus);
      addSaving(st, { pocket: 'rokok', type: 'stok', amount: -amt, date: date, note: opts.note || 'Beli stok rokok', bungkus: bungkus, harga: harga });
      if (opts.recordCash) addTx(st, { type: 'out', category: 'Bahan baku', method: opts.method || 'Tunai', amount: amt, date: date, note: 'Beli stok rokok' });
    } else if (kind === 'ambil') {
      if (amt > pocketBalance(st, 'rokok')) return { ok: false, error: 'Saldo Uang Rokok tidak cukup.' };
      addSaving(st, { pocket: 'rokok', type: 'ambil', amount: -amt, date: date, note: opts.note || 'Ambil uang rokok' });
    } else return { ok: false, error: 'Jenis catatan rokok tidak dikenal.' };
    return { ok: true, balance: pocketBalance(st, 'rokok'), stock: rokokStock(st), warning: stockWarn };
  }

  /* Celengan Botolan: uang penitip, tidak pernah masuk kas.
     Harga per botol diingat per penitip; total setoran otomatis botol x harga bila total kosong. */
  function botolanPriceOf(st, name) { return Math.max(0, num(ensureSettings(st).botolanHarga[String(name || '').trim()])); }
  function setBotolanPrice(st, name, harga) {
    name = String(name || '').trim(); harga = Math.max(0, num(harga));
    if (name && harga > 0) ensureSettings(st).botolanHarga[name] = harga;
    return botolanPriceOf(st, name);
  }
  function botolanOwed(st) {
    var map = {};
    function slot(name) {
      if (!map[name]) map[name] = { name: name, owed: 0, bottles: 0, titipan: 0, deposited: 0, handed: 0, harga: botolanPriceOf(st, name), lastHandedDate: '', lastHandedAmount: 0 };
      return map[name];
    }
    st.savings.filter(function (s) { return s.pocket === 'botolan'; }).forEach(function (s) {
      var p = slot(s.name || 'Tanpa nama');
      p.owed += s.amount;
      if (s.type === 'setoran' || s.type === 'manual') { p.bottles += s.bottles || 0; p.deposited += s.amount; }
      if (s.type === 'titipan') p.titipan += s.bottles || 0;
      if (s.type === 'serahkan') {
        p.handed += -s.amount;
        if (s.date >= p.lastHandedDate) { p.lastHandedDate = s.date; p.lastHandedAmount = -s.amount; }
      }
    });
    // Penitip yang baru punya stok/harga (belum ada uang) tetap tampil kartunya.
    Object.keys(ensureStock(st).botolan).forEach(function (k) { slot(k); });
    Object.keys(ensureSettings(st).botolanHarga).forEach(function (k) { slot(k); });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.owed - a.owed; });
  }
  function botolanDeposit(st, name, amount, opts) {
    opts = opts || {};
    name = String(name || '').trim();
    if (!name) return { ok: false, error: 'Nama penitip wajib diisi.' };
    var bottles = Math.abs(num(opts.bottles));
    var harga = Math.max(0, num(opts.harga)) || botolanPriceOf(st, name);
    var amt = Math.abs(num(amount));
    if (!amt && bottles > 0 && harga > 0) amt = bottles * harga;
    if (!amt) return { ok: false, error: 'Jumlah setoran harus lebih dari Rp0. Isi botol terjual dan harga per botol, atau totalnya.' };
    if (harga > 0) setBotolanPrice(st, name, harga);
    var type = opts.manual ? 'manual' : 'setoran';
    addSaving(st, { pocket: 'botolan', type: type, amount: amt, date: validDate(opts.date), name: name, bottles: bottles, harga: harga, note: opts.note || (opts.manual ? 'Tambah manual botolan' : 'Setoran minuman titipan') });
    var warn = '';
    if (bottles > 0 && adjustBotolanStock(st, name, -bottles).clamped)
      warn = 'Stok botolan ' + name + ' kurang dari botol terjual, stok dipotong jadi 0 botol.';
    return { ok: true, amount: amt, harga: harga, stock: botolanStockOf(st, name), warning: warn };
  }
  /* Titipan masuk: botol titipan bertambah, tanpa uang. */
  function botolanTitipanMasuk(st, name, bottles, opts) {
    opts = opts || {};
    name = String(name || '').trim();
    if (!name) return { ok: false, error: 'Nama penitip wajib diisi.' };
    bottles = Math.abs(num(bottles));
    if (!bottles) return { ok: false, error: 'Jumlah botol titipan harus lebih dari 0.' };
    if (num(opts.harga) > 0) setBotolanPrice(st, name, opts.harga);
    adjustBotolanStock(st, name, bottles);
    addSaving(st, { pocket: 'botolan', type: 'titipan', amount: 0, date: validDate(opts.date), name: name, bottles: bottles, harga: botolanPriceOf(st, name), note: opts.note || 'Titipan minuman masuk' });
    return { ok: true, stock: botolanStockOf(st, name) };
  }
  function botolanHandOver(st, name, amount, opts) {
    opts = opts || {};
    var owed = 0;
    botolanOwed(st).forEach(function (p) { if (p.name === name) owed = p.owed; });
    var amt = amount == null ? owed : Math.min(Math.abs(num(amount)), owed);
    if (amt <= 0) return { ok: false, error: 'Tidak ada uang penitip ini yang harus diserahkan.' };
    addSaving(st, { pocket: 'botolan', type: 'serahkan', amount: -amt, date: validDate(opts.date), name: name, note: opts.note || 'Diserahkan ke penitip' });
    return { ok: true, handed: amt, remaining: owed - amt };
  }

  function csvEscape(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function txToCsv(st) {
    var rows = [['tanggal', 'jenis', 'kategori', 'metode', 'jumlah', 'catatan', 'waktu']];
    st.transactions.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (t) {
      rows.push([t.date, t.type === 'in' ? 'masuk' : 'keluar', t.category, t.method, t.amount, t.note, normShift(t)]);
    });
    return rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\n') + '\n';
  }
  function parseCsv(text) {
    var rows = [], row = [], cur = '', inQ = false, i, c;
    text = String(text || '').replace(/\r\n/g, '\n');
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (inQ) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c; }
      else if (c === '"') inQ = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.join('').trim() !== ''; });
  }
  function csvToTx(text) {
    var rows = parseCsv(text);
    if (!rows.length) return [];
    var head = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var idx = function (names) { for (var i = 0; i < names.length; i++) { var j = head.indexOf(names[i]); if (j >= 0) return j; } return -1; };
    var iDate = idx(['tanggal', 'date']), iType = idx(['jenis', 'type']), iCat = idx(['kategori', 'category']),
      iMethod = idx(['metode', 'method']), iAmt = idx(['jumlah', 'amount', 'nominal']), iNote = idx(['catatan', 'note']), iShift = idx(['waktu', 'shift']);
    var start = iAmt >= 0 ? 1 : 0;
    if (iAmt < 0) { iDate = 0; iType = 1; iCat = 2; iMethod = 3; iAmt = 4; iNote = 5; }
    return rows.slice(start).map(function (r) {
      return normTx({ date: r[iDate], type: r[iType], category: r[iCat], method: r[iMethod], amount: r[iAmt], note: r[iNote], shift: iShift >= 0 ? r[iShift] : '' });
    }).filter(Boolean);
  }

  function importCsvTx(st, text) {
    var txs = csvToTx(text), seen = {}, added = 0, skipped = 0;
    function sig(t) { return [t.date, t.type, t.category, t.method, t.amount, t.note, normShift(t)].join('|'); }
    st.transactions.forEach(function (t) { seen[sig(t)] = true; });
    txs.forEach(function (t) {
      if (seen[sig(t)]) { skipped++; return; }
      seen[sig(t)] = true; st.transactions.push(t); added++;
    });
    st.transactions.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    return { added: added, skipped: skipped, total: txs.length };
  }

  function monthSummary(st, ym) {
    var masuk = 0, keluar = 0;
    st.transactions.forEach(function (t) {
      if (t.date.slice(0, 7) !== ym) return;
      if (t.type === 'in') masuk += t.amount; else keluar += t.amount;
    });
    return { masuk: masuk, keluar: keluar, selisih: masuk - keluar };
  }

  return {
    STORAGE_KEY: STORAGE_KEY, CATEGORIES_IN: CATEGORIES_IN, CATEGORIES_OUT: CATEGORIES_OUT, METHODS: METHODS, SHIFTS: SHIFTS, SHIFT_LABELS: SHIFT_LABELS,
    shiftForHour: shiftForHour, shiftNow: shiftNow, normShift: normShift, salesByShift: salesByShift,
    adjustRokokStock: adjustRokokStock, setRokokStock: setRokokStock, rokokStock: rokokStock, rokokHarga: rokokHarga, rokokTerjualHariIni: rokokTerjualHariIni, botolanStockOf: botolanStockOf,
    botolanStockTotal: botolanStockTotal, adjustBotolanStock: adjustBotolanStock, setBotolanStock: setBotolanStock,
    uid: uid, num: num, todayStr: todayStr, emptyState: emptyState, normalizeState: normalizeState, mergeState: mergeState,
    cashBalance: cashBalance, addTx: addTx, bonRemaining: bonRemaining, bonStatus: bonStatus, totalUnpaid: totalUnpaid,
    payBon: payBon, pocketBalance: pocketBalance, addSaving: addSaving, nabungHariIni: nabungHariIni,
    POCKET_DEFS: POCKET_DEFS, pocketMeta: pocketMeta, allPockets: allPockets, addCustomPocket: addCustomPocket,
    renamePocket: renamePocket, deleteCustomPocket: deleteCustomPocket, customEntry: customEntry,
    dailyStreak: dailyStreak, rokokEntry: rokokEntry, botolanOwed: botolanOwed, botolanDeposit: botolanDeposit, botolanPriceOf: botolanPriceOf, setBotolanPrice: setBotolanPrice, botolanTitipanMasuk: botolanTitipanMasuk,
    botolanHandOver: botolanHandOver, txToCsv: txToCsv, csvToTx: csvToTx, importCsvTx: importCsvTx, monthSummary: monthSummary,
    normManualLists: normManualLists, manualListOf: manualListOf, addManualList: addManualList, renameManualList: renameManualList,
    deleteManualList: deleteManualList, addManualColumn: addManualColumn, renameManualColumn: renameManualColumn,
    deleteManualColumn: deleteManualColumn, addManualRow: addManualRow, editManualRow: editManualRow, deleteManualRow: deleteManualRow
  };
});
