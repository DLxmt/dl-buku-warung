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
  L.rokokEntry(st, 'jual', 85000, { batang: 34, recordCash: false, date: '2026-12-24' });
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

console.log('\nSemua ' + passed + ' tes logika lulus.');
