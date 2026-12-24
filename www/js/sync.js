/* Keputusan sinkron Buku Warung - murni, bisa diuji di Node dan dipakai di browser.
 * Memutuskan arah sinkron dari tiga waktu (ISO string / null):
 *   localUpdatedAt      - kapan data lokal terakhir berubah
 *   lastSyncedUpdatedAt - updatedAt versi yang terakhir berhasil disinkronkan
 *   remoteUpdatedAt     - updatedAt file di Google Drive (null bila belum ada)
 * Hasil: 'upload' | 'download' | 'none' | 'conflict-local' | 'conflict-remote'
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BukuWarungSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function ts(v) {
    var t = v ? Date.parse(v) : NaN;
    return isNaN(t) ? 0 : t;
  }

  function decideSync(input) {
    input = input || {};
    var local = ts(input.localUpdatedAt);
    var synced = ts(input.lastSyncedUpdatedAt);
    var remote = ts(input.remoteUpdatedAt);
    var hasRemote = !!input.hasRemote && remote > 0;

    if (!hasRemote) return 'upload'; // belum ada file di Drive: buat dari lokal

    var localChanged = local > synced;
    var remoteChanged = remote > synced;

    if (localChanged && remoteChanged) {
      // Dua-duanya berubah sejak sinkron terakhir: yang lebih baru menang.
      return local >= remote ? 'conflict-local' : 'conflict-remote';
    }
    if (remoteChanged) return 'download';
    if (localChanged) return 'upload';
    return 'none';
  }

  return { decideSync: decideSync };
});
