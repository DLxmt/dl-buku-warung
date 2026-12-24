# Catatan Perubahan

## 0.2.0 — 24 Desember 2026

- **Sinkron otomatis Google Drive**: login Google sekali (OAuth2 authorization code + PKCE via plugin `@capacitor-community/generic-oauth2` 7.1.0, scope `drive.appdata`), refresh token disimpan lokal dan access token diperbarui otomatis. File tunggal `buku-warung-sync.json` di folder khusus aplikasi Drive berisi state lengkap + metadata `updatedAt`/`deviceId`. Upload otomatis ter-debounce ±3 detik sesudah setiap perubahan data; saat aplikasi dibuka dan saat kembali online versi Drive yang lebih baru diterapkan; konflik dua sisi dimenangkan versi lebih baru dengan pemberitahuan dan salinan lokal sebelum ditimpa. UI tab Data: status terhubung + email, toggle Sinkron otomatis, waktu sinkron terakhir, tombol Hubungkan/Sinkron sekarang/Putuskan, pesan error Bahasa Indonesia. Backup/restore manual 0.1.1 tetap ada.
- Client ID OAuth diisi di `www/js/config.js` (kosong secara bawaan; panduan Google Cloud Console di README). Selama kosong, sinkron otomatis menampilkan "belum dikonfigurasi".
- Keystore **debug tetap** khusus project (`android/app/debug.keystore`, PKCS12, password standar debug) supaya SHA-1 stabil untuk OAuth dan APK baru bisa menimpa APK lama. Bukan keystore release.

## 0.1.1 — 24 Desember 2026

- **Backup & restore Google Drive** di tab Data: Backup membuka menu bagikan Android untuk disimpan ke Drive (file `buku-warung-backup-drive-<tanggal>.json`, waktu backup terakhir ditampilkan), Restore memilih file backup dari Drive dan mengganti data setelah konfirmasi ringkasan isi file. Tanpa login tambahan, memakai aplikasi Google Drive di HP.
- Perbaikan workflow build: langkah `android-actions/setup-android` yang gagal di build #2 diganti memakai Android SDK bawaan runner GitHub (`sdkmanager` langsung), jadi build tidak bergantung action itu lagi.

## 0.1.0 — 24 Desember 2026

Rilis pertama **Buku Warung** (APK debug untuk tes dan pakai sendiri).

- Kas uang masuk/keluar: kategori warung, metode Tunai/QRIS/Transfer, nominal cepat, cari, saring masuk/keluar dan bulan, edit/hapus.
- Daftar Bon pelanggan: bayar sebagian atau lunas, sisa bon, bar kemajuan, label BELUM BAYAR/DICICIL/LUNAS, total belum lunas, cari nama, saring status, edit/hapus.
- Celengan Harian: target per hari (awal Rp10.000), tombol Nabung Hari Ini yang tidak dobel, hitungan hari berturut-turut, total bulan ini, nabung jumlah lain, ambil tabungan, riwayat.
- Uang Rokok: kantong terpisah dari kas, penjualan per batang, beli stok per bungkus, ambil uang, riwayat.
- Celengan Botolan: setoran penitip minuman per nama penitip, botol terjual, tombol Serahkan sebagian/semua sampai kewajiban Rp0, riwayat penyerahan. Uang penitip tidak pernah masuk kas warung.
- Laporan: ringkasan bulan, grafik selisih kas 7 hari, rincian per kategori dan per metode pembayaran, ringkasan kantong terpisah.
- Data: ekspor cadangan JSON lengkap, ekspor CSV kas, impor JSON (gabung atau ganti semua), impor CSV kas.
- Bagian **Pengembang** di tab Data: aplikasi ini dibuat & dikembangkan oleh Mamat.
- Data mulai kosong, tersimpan offline di perangkat.
- Tampilan **Model F — Bank Digital**: putih bersih, sangat lega/slim, aksen biru utama, kartu abu-abu sangat muda, kartu bon biru muda; aksen warna per kantong, kategori, dan status bon tetap dipertahankan.

- Ikon aplikasi **Buku Warung** (gambar dari Vivi) dipakai sebagai ikon APK semua ukuran layar dan ikon di header aplikasi; file aslinya di `assets/icon-1024.png`.
- Nama aplikasi resmi **Buku Warung** di semua tempat (judul, header, Pengembang, package `com.bukuwarung`, repo `dl-buku-warung`, artifact `buku-warung-debug-apk`).
