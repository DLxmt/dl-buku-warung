'use strict';
const assert = require('assert');
const L = require('../www/js/logic.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

// Bon sebagian
check('bayar bon sebagian: sisa, status, total belum lunas', () => {
  const st = L.emptyState();
  st.bons.push({ id: 'b1', name: 'Budi', detail: 'kopi', total: 45000, paid: 0, date: '2026-12-24', note: '', payments: [] });
  st.bons.push({ id: 'b2', name: 'Ani', detail: 'teh', total: 15000, paid: 0, date: '2026-12-24', note: '', payments: [] });
  const r = L.payBon(st, 'b1', 20000, { recordCash: true, date: '2026-12-24' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.remaining, 25000);
  assert.strictEqual(r.status, 'DICICIL');
  assert.strictEqual(L.totalUnpaid(st), 40000);
  assert.strictEqual(L.cashBalance(st), 20000);
  const r2 = L.payBon(st, 'b1', 999999, { recordCash: false, date: '2026-12-24' });
  assert.strictEqual(r2.paid, 25000);
  assert.strictEqual(r2.status, 'LUNAS');
  assert.strictEqual(L.cashBalance(st), 20000, 'switch mati: kas tidak bergerak');
});

// Botolan serahkan sampai Rp0, tidak menyentuh kas
check('celengan botolan: serahkan sampai kewajiban Rp0, kas utuh', () => {
  const st = L.emptyState();
  L.addTx(st, { type: 'in', category: 'Penjualan kopi', amount: 100000, date: '2026-12-24' });
  assert.strictEqual(L.botolanDeposit(st, 'Pak Haji', 60000, { bottles: 20, date: '2026-12-24' }).ok, true);
  assert.strictEqual(L.cashBalance(st), 100000);
  let owed = L.botolanOwed(st);
  assert.strictEqual(owed[0].owed, 60000);
  assert.strictEqual(owed[0].bottles, 20);
  const part = L.botolanHandOver(st, 'Pak Haji', 25000, { date: '2026-12-24' });
  assert.strictEqual(part.remaining, 35000);
  const rest = L.botolanHandOver(st, 'Pak Haji', null, { date: '2026-12-24' });
  assert.strictEqual(rest.handed, 35000);
  assert.strictEqual(rest.remaining, 0);
  assert.strictEqual(L.botolanOwed(st)[0].owed, 0);
  assert.strictEqual(L.pocketBalance(st, 'botolan'), 0);
  assert.strictEqual(L.cashBalance(st), 100000, 'uang penitip tidak pernah masuk kas');
});

// Nabung harian tidak dobel + streak
check('nabung harian dua kali di hari sama tidak dobel', () => {
  const st = L.emptyState();
  assert.strictEqual(st.settings.dailyTarget, 10000);
  assert.strictEqual(L.nabungHariIni(st, '2026-12-23').ok, true);
  assert.strictEqual(L.nabungHariIni(st, '2026-12-24').ok, true);
  const again = L.nabungHariIni(st, '2026-12-24');
  assert.strictEqual(again.ok, false);
  assert.strictEqual(L.pocketBalance(st, 'harian'), 20000);
  assert.strictEqual(L.dailyStreak(st, '2026-12-24'), 2);
});

// Rokok kantong terpisah
check('uang rokok: switch kas mati tidak mengubah saldo kas', () => {
  const st = L.emptyState();
  L.addTx(st, { type: 'in', category: 'Penjualan kopi', amount: 50000, date: '2026-12-24' });
  L.rokokEntry(st, 'jual', 85000, { bungkus: 5, recordCash: false, date: '2026-12-24' });
  assert.strictEqual(L.pocketBalance(st, 'rokok'), 85000);
  assert.strictEqual(L.cashBalance(st), 50000);
  L.rokokEntry(st, 'stok', 30000, { bungkus: 2, recordCash: false, date: '2026-12-24' });
  assert.strictEqual(L.pocketBalance(st, 'rokok'), 55000);
  assert.strictEqual(L.cashBalance(st), 50000);
  L.rokokEntry(st, 'jual', 10000, { recordCash: true, date: '2026-12-24' });
  assert.strictEqual(L.cashBalance(st), 60000, 'switch nyala: kas ikut tercatat');
});

// Impor cadangan lama tanpa kantong tidak blank
check('impor cadangan lama/tidak lengkap tetap membuka', () => {
  const lama = { transactions: [{ type: 'masuk', kategori: 'Penjualan kopi', jumlah: 25000, tanggal: '2026-12-20' }], bons: [{ nama: 'Budi', total: 10000, dibayar: 4000 }] };
  const st = L.normalizeState(lama);
  assert.strictEqual(L.cashBalance(st), 25000);
  assert.strictEqual(L.totalUnpaid(st), 6000);
  assert.strictEqual(L.pocketBalance(st, 'harian'), 0);
  assert.strictEqual(st.settings.dailyTarget, 10000);
  assert.deepStrictEqual(L.normalizeState(null), L.emptyState());
  assert.deepStrictEqual(L.normalizeState('rusak'), L.emptyState());
  assert.deepStrictEqual(L.normalizeState({ data: { transactions: 'bukan array' } }).transactions, []);
});

// Gabung impor tidak mendobel id yang sama
check('impor gabung tidak mendobel catatan yang sama', () => {
  const st = L.emptyState();
  L.addTx(st, { id: 'x1', type: 'in', category: 'Penjualan kopi', amount: 5000, date: '2026-12-24' });
  const merged = L.mergeState(st, JSON.parse(JSON.stringify({ data: st })));
  assert.strictEqual(merged.transactions.length, 1);
});

// CSV bolak-balik
check('CSV kas ekspor lalu impor kembali', () => {
  const st = L.emptyState();
  L.addTx(st, { type: 'in', category: 'Penjualan kopi', method: 'QRIS', amount: 15000, date: '2026-12-24', note: 'kopi, susu' });
  L.addTx(st, { type: 'out', category: 'Bahan baku', method: 'Tunai', amount: 7000, date: '2026-12-24', note: '' });
  const back = L.csvToTx(L.txToCsv(st));
  assert.strictEqual(back.length, 2);
  assert.strictEqual(back.reduce((s, t) => s + (t.type === 'in' ? t.amount : -t.amount), 0), 8000);
  assert.strictEqual(back.filter(t => t.type === 'in')[0].note, 'kopi, susu');
});

// Keputusan sinkron Google Drive (murni, tanpa jaringan)
const S = require('../www/js/sync.js');
check('sinkron: belum ada file Drive -> upload', () => {
  assert.strictEqual(S.decideSync({ localUpdatedAt: '2026-12-24T02:00:00Z', lastSyncedUpdatedAt: '', remoteUpdatedAt: '', hasRemote: false }), 'upload');
});
check('sinkron: Drive lebih baru, lokal diam -> download', () => {
  assert.strictEqual(S.decideSync({ localUpdatedAt: '2026-12-24T02:00:00Z', lastSyncedUpdatedAt: '2026-12-24T02:00:00Z', remoteUpdatedAt: '2026-12-24T03:00:00Z', hasRemote: true }), 'download');
});
check('sinkron: lokal berubah, Drive diam -> upload', () => {
  assert.strictEqual(S.decideSync({ localUpdatedAt: '2026-12-24T04:00:00Z', lastSyncedUpdatedAt: '2026-12-24T02:00:00Z', remoteUpdatedAt: '2026-12-24T02:00:00Z', hasRemote: true }), 'upload');
});
check('sinkron: tidak ada perubahan -> none', () => {
  assert.strictEqual(S.decideSync({ localUpdatedAt: '2026-12-24T02:00:00Z', lastSyncedUpdatedAt: '2026-12-24T02:00:00Z', remoteUpdatedAt: '2026-12-24T02:00:00Z', hasRemote: true }), 'none');
});
check('sinkron: konflik, yang lebih baru menang', () => {
  assert.strictEqual(S.decideSync({ localUpdatedAt: '2026-12-24T05:00:00Z', lastSyncedUpdatedAt: '2026-12-24T02:00:00Z', remoteUpdatedAt: '2026-12-24T03:00:00Z', hasRemote: true }), 'conflict-local');
  assert.strictEqual(S.decideSync({ localUpdatedAt: '2026-12-24T03:00:00Z', lastSyncedUpdatedAt: '2026-12-24T02:00:00Z', remoteUpdatedAt: '2026-12-24T05:00:00Z', hasRemote: true }), 'conflict-remote');
});

// Shift pagi/sore/malam
check('shift: batas jam pagi/sore/malam', () => {
  assert.strictEqual(L.shiftForHour(4), 'pagi'); assert.strictEqual(L.shiftForHour(11), 'pagi');
  assert.strictEqual(L.shiftForHour(12), 'sore'); assert.strictEqual(L.shiftForHour(17), 'sore');
  assert.strictEqual(L.shiftForHour(18), 'malam'); assert.strictEqual(L.shiftForHour(3), 'malam');
});
check('hasil penjualan per shift + data lama tanpa shift', () => {
  const st = L.normalizeState({ transactions: [
    { type: 'in', category: 'Penjualan kopi', amount: 10000, date: '2026-12-24' },
    { type: 'in', category: 'Penjualan kopi', amount: 20000, date: '2026-12-24', shift: 'malam' },
    { type: 'out', category: 'Bahan baku', amount: 5000, date: '2026-12-24', shift: 'pagi' }
  ], bons: [{ nama: 'Pak us', total: 10000, dibayar: 0 }] });
  const by = L.salesByShift(st, '2026-12-24');
  assert.strictEqual(by.pagi.total, 10000); assert.strictEqual(by.malam.total, 20000); assert.strictEqual(by.sore.total, 0);
  assert.strictEqual(L.totalUnpaid(st), 10000, 'bon lama tetap terbaca');
  assert.strictEqual(st.stock.rokokBungkus, 0, 'stok default untuk data lama');
});

// Stok rokok & botolan
check('stok rokok per bungkus: beli nambah, jual ngurang, total otomatis, harga diingat, tidak minus', () => {
  const st = L.emptyState();
  const beli = L.rokokEntry(st, 'stok', 0, { bungkus: 2, harga: 15000, date: '2026-12-24' });
  assert.strictEqual(beli.stock, 2);
  assert.strictEqual(L.pocketBalance(st, 'rokok'), -30000, 'total otomatis 2 x 15.000');
  assert.strictEqual(L.rokokHarga(st).beli, 15000, 'harga beli diingat');
  const r = L.rokokEntry(st, 'jual', 0, { bungkus: 1, harga: 17000, date: '2026-12-24' });
  assert.strictEqual(r.stock, 1);
  assert.strictEqual(L.pocketBalance(st, 'rokok'), -13000, 'total otomatis 1 x 17.000');
  assert.strictEqual(L.rokokHarga(st).jual, 17000, 'harga jual diingat');
  assert.deepStrictEqual(L.rokokTerjualHariIni(st, '2026-12-24'), { bungkus: 1, total: 17000 });
  const over = L.rokokEntry(st, 'jual', 10000, { bungkus: 99, date: '2026-12-24' });
  assert.strictEqual(over.stock, 0); assert.ok(over.warning, 'peringatan stok kurang');
  assert.strictEqual(L.adjustRokokStock(st, -1).clamped, true);
  L.setRokokStock(st, 7); assert.strictEqual(L.rokokStock(st), 7);
  const manual = L.rokokEntry(st, 'manual', 15000, { date: '2026-12-24' });
  assert.strictEqual(manual.ok, true);
  const round = L.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.strictEqual(L.rokokStock(round), 7, 'stok bungkus ikut cadangan, tidak dikonversi lagi');
  assert.strictEqual(L.rokokHarga(round).jual, 17000, 'harga ikut cadangan');
});
check('migrasi stok lama satuan lama -> bungkus sekali saja', () => {
  const lama = L.normalizeState({ stock: { rokokBatang: 228, rokokPerBungkus: 12, botolan: {} } });
  assert.strictEqual(L.rokokStock(lama), 19, '228 / 12 = 19 bungkus');
  const lagi = L.normalizeState(JSON.parse(JSON.stringify(lama)));
  assert.strictEqual(L.rokokStock(lagi), 19, 'migrasi tidak jalan dua kali');
  const bulat = L.normalizeState({ stock: { rokokBatang: 230, rokokPerBungkus: 12 } });
  assert.strictEqual(L.rokokStock(bulat), 19, 'dibulatkan');
  const kosong = L.normalizeState({ stock: { rokokBatang: 0, rokokPerBungkus: 12 } });
  assert.strictEqual(L.rokokStock(kosong), 0);
  const gabung = L.mergeState(L.emptyState(), { stock: { rokokBatang: 228, rokokPerBungkus: 12 } });
  assert.strictEqual(L.rokokStock(gabung), 19, 'cadangan lama yang digabung ikut termigrasi');
});
check('botolan: harga per botol diingat, total otomatis, titipan masuk tanpa uang', () => {
  const st = L.emptyState();
  const t = L.botolanTitipanMasuk(st, 'Pak Haji', 20, { harga: 3000, date: '2026-12-24' });
  assert.strictEqual(t.stock, 20);
  assert.strictEqual(L.pocketBalance(st, 'botolan'), 0, 'titipan masuk tanpa uang');
  assert.strictEqual(L.botolanPriceOf(st, 'Pak Haji'), 3000);
  assert.strictEqual(L.botolanOwed(st)[0].name, 'Pak Haji', 'penitip baru tampil walau belum ada uang');
  const d = L.botolanDeposit(st, 'Pak Haji', 0, { bottles: 6, date: '2026-12-24' });
  assert.strictEqual(d.amount, 18000, 'total otomatis 6 x 3.000 dari harga tersimpan');
  assert.strictEqual(d.stock, 14, 'stok berkurang botol terjual');
  const serah = L.botolanHandOver(st, 'Pak Haji', null, { date: '2026-12-25' });
  assert.strictEqual(serah.handed, 18000);
  const owed = L.botolanOwed(st)[0];
  assert.strictEqual(owed.owed, 0);
  assert.strictEqual(owed.bottles, 6, 'terjual total');
  assert.strictEqual(owed.lastHandedDate, '2026-12-25', 'riwayat penyerahan terakhir');
  assert.strictEqual(owed.lastHandedAmount, 18000);
  const round = L.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.strictEqual(L.botolanPriceOf(round, 'Pak Haji'), 3000, 'harga botol ikut cadangan');
  assert.strictEqual(L.botolanStockOf(round, 'Pak Haji'), 14);
  assert.strictEqual(round.savings.filter(x => x.type === 'titipan').length, 1, 'titipan ikut cadangan');
  assert.strictEqual(L.cashBalance(round), 0, 'tidak menyentuh kas');
});
check('stok botolan per penitip + manual + tidak minus', () => {
  const st = L.emptyState();
  L.setBotolanStock(st, 'Pak Haji', 20);
  const d = L.botolanDeposit(st, 'Pak Haji', 30000, { bottles: 6, date: '2026-12-24' });
  assert.strictEqual(d.stock, 14);
  const m = L.botolanDeposit(st, 'Pak Haji', 10000, { bottles: 99, date: '2026-12-24', manual: true });
  assert.strictEqual(m.stock, 0); assert.ok(m.warning);
  assert.strictEqual(L.botolanOwed(st)[0].owed, 40000);
  assert.strictEqual(L.botolanStockTotal(st), 0);
  const round = L.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.strictEqual(round.stock.botolan['Pak Haji'], 0, 'stok ikut cadangan/sinkron');
});

// Catatan sendiri + edit nama/warna chip
check('catatan sendiri: tambah, saldo, ambil, rename warna, normalize, hapus', () => {
  const st = L.emptyState();
  const r = L.addCustomPocket(st, 'Uang Galon', '#db2777');
  assert.strictEqual(r.ok, true);
  const id = r.id;
  assert.strictEqual(L.customEntry(st, id, 'manual', '50.000', { date: '2026-12-24' }).balance, 50000);
  assert.strictEqual(L.customEntry(st, id, 'ambil', 20000, { date: '2026-12-24' }).balance, 30000);
  assert.strictEqual(L.customEntry(st, id, 'ambil', 99999, { date: '2026-12-24' }).ok, false);
  assert.strictEqual(L.renamePocket(st, 'rokok', 'Rokokku', '#dc2626').ok, true);
  assert.strictEqual(L.pocketMeta(st, 'rokok').name, 'Rokokku');
  assert.strictEqual(L.pocketMeta(st, 'rokok').color, '#dc2626');
  assert.strictEqual(L.pocketMeta(st, 'botolan').name, 'Celengan Botolan', 'default tidak berubah');
  const round = L.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.strictEqual(L.pocketBalance(round, id), 30000, 'saldo catatan sendiri ikut cadangan');
  assert.strictEqual(L.pocketMeta(round, id).color, '#db2777');
  assert.strictEqual(L.pocketMeta(round, 'rokok').name, 'Rokokku', 'nama edit ikut cadangan');
  const old = L.normalizeState({ savings: [{ pocket: 'rokok', type: 'manual', amount: 1000, date: '2026-12-24' }] });
  assert.strictEqual(L.pocketBalance(old, 'rokok'), 1000, 'data lama tanpa catatan sendiri tetap terbaca');
  assert.deepStrictEqual(old.settings.customPockets, []);
  assert.strictEqual(L.deleteCustomPocket(round, id).ok, true);
  assert.strictEqual(round.savings.filter(s => s.pocket === id).length, 0);
  assert.strictEqual(L.deleteCustomPocket(round, 'rokok').ok, false, 'bawaan tidak bisa dihapus');
});

// Daftar manual: buat, kolom, baris, normalize cadangan, data lama
check('daftar manual: buat, tambah kolom baris menyesuaikan, edit/hapus baris, normalize', () => {
  const st = L.emptyState();
  const r = L.addManualList(st, 'Daftar Stok', '#0d9488', ['Nama', 'Jumlah']);
  assert.strictEqual(r.ok, true);
  const id = r.id;
  assert.strictEqual(L.addManualRow(st, id, ['Kopi', '5']).ok, true);
  assert.strictEqual(L.addManualColumn(st, id, 'Keterangan').ok, true);
  assert.deepStrictEqual(L.manualListOf(st, id).rows[0], ['Kopi', '5', ''], 'baris lama menyesuaikan kolom baru');
  assert.strictEqual(L.editManualRow(st, id, 0, ['Kopi', '7', 'baru']).ok, true);
  assert.strictEqual(L.renameManualColumn(st, id, 1, 'Stok').ok, true);
  assert.strictEqual(L.addManualRow(st, id, ['', '', '']).ok, false, 'baris kosong ditolak');
  const round = L.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.strictEqual(L.manualListOf(round, id).name, 'Daftar Stok');
  assert.deepStrictEqual(L.manualListOf(round, id).columns, ['Nama', 'Stok', 'Keterangan'], 'daftar ikut cadangan');
  assert.deepStrictEqual(L.manualListOf(round, id).rows[0], ['Kopi', '7', 'baru']);
  assert.strictEqual(L.deleteManualColumn(round, id, 2).ok, true);
  assert.deepStrictEqual(L.manualListOf(round, id).rows[0], ['Kopi', '7']);
  assert.strictEqual(L.deleteManualRow(round, id, 0).ok, true);
  assert.strictEqual(L.manualListOf(round, id).rows.length, 0);
  const old = L.normalizeState({ transactions: [] });
  assert.deepStrictEqual(old.settings.manualLists, [], 'data lama tanpa daftar manual tetap terbaca');
  assert.strictEqual(L.deleteManualList(round, id).ok, true);
});

// Impor CSV tidak dobel + tanggal tidak valid
check('impor CSV dobel dilewati, tanggal tidak valid jadi hari ini', () => {
  const st = L.emptyState();
  const csv = 'tanggal,jenis,kategori,metode,jumlah,catatan,waktu\n2026-12-24,masuk,Penjualan kopi,Tunai,100000,,pagi\n';
  assert.deepStrictEqual(L.importCsvTx(st, csv), { added: 1, skipped: 0, total: 1 });
  assert.deepStrictEqual(L.importCsvTx(st, csv), { added: 0, skipped: 1, total: 1 }, 'impor ulang tidak dobel');
  assert.strictEqual(st.transactions.length, 1);
  const bad = L.normalizeState({ transactions: [{ type: 'in', category: 'X', amount: 1000, date: '2026-13-45' }] });
  assert.strictEqual(bad.transactions[0].date, L.todayStr(), 'tanggal mustahil ditolak');
});

console.log('\nSemua ' + passed + ' tes logika lulus.');
