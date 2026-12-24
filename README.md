# Buku Warung

Catatan keluar-masuk warung kopi dalam bentuk aplikasi Android: kas, daftar bon pelanggan, dan kantong celengan yang terpisah-pisah supaya uang tidak tercampur.

**Aplikasi ini dibuat & dikembangkan oleh Mamat.**

- Nama aplikasi: **Buku Warung**
- Versi: **0.1.0**
- Package id: `com.bukuwarung`
- Teknologi: Capacitor 7 (HTML/CSS/JavaScript vanilla) + folder `android/`
- Data: tersimpan offline di perangkat, mulai **kosong** (tidak ada data contoh)
- Tampilan: **Model F — Bank Digital** (pilihan Vivi): latar putih bersih, layout sangat lega dan slim seperti aplikasi bank digital, aksen biru utama, hijau untuk uang masuk, merah untuk uang keluar, kartu abu-abu sangat muda, kartu bon biru muda. Aksen warna per kantong (Celengan Harian hijau, Uang Rokok ungu/pink, Celengan Botolan cyan), per kategori, dan label status bon tetap dipertahankan supaya tidak monoton.
- Ikon aplikasi: **Buku Warung** (gambar dari Vivi), dipakai sebagai ikon APK semua ukuran layar dan ikon header; aslinya di `assets/icon-1024.png`.

## Fitur

1. **Kas uang masuk/keluar** — kategori warung (penjualan kopi, penjualan lain, beli biji kopi, bahan baku, sewa, listrik/air, transport, gaji, lain-lain), metode Tunai/QRIS/Transfer, tombol nominal cepat, tanggal, catatan, edit/hapus, cari, saring masuk/keluar dan bulan.
2. **Daftar Bon pelanggan** — nama, rincian pesanan, total, tanggal, catatan; bayar sebagian (cicil) atau lunas, sisa bon, bar kemajuan, label **BELUM BAYAR / DICICIL / LUNAS**, total belum lunas, cari nama, saring status, edit/hapus.
3. **Celengan Harian** — target nabung per hari, tombol **Nabung Hari Ini** sekali ketuk yang tidak bisa dobel di hari yang sama, hitungan hari berturut-turut, total bulan ini, nabung jumlah lain, ambil tabungan, riwayat.
4. **Uang Rokok** — kantong terpisah dari kas; catat penjualan rokok (bisa jumlah batang), beli stok (bisa jumlah bungkus), ambil uang rokok, riwayat.
5. **Celengan Botolan** — uang setoran dari orang yang menitip minuman ke warung. Dicatat per nama penitip (uang terkumpul + botol terjual), terlihat berapa yang harus diserahkan ke tiap penitip, tombol **Serahkan** sebagian/semua sampai kewajiban Rp0, riwayat penyerahan. **Uang penitip ini bukan uang kas warung dan tidak pernah dihitung pemasukan kas.**
6. **Laporan** — ringkasan bulan ini, grafik selisih kas 7 hari terakhir, rincian per kategori dan per metode pembayaran, total bon belum lunas, ringkasan kantong terpisah (tidak dicampur ke saldo kas).
7. **Data** — ekspor cadangan JSON lengkap (kas, bon, Celengan Harian, Uang Rokok, Celengan Botolan, target harian), ekspor CSV kas, impor JSON (gabung atau ganti semua dengan konfirmasi), impor CSV kas. Di APK, ekspor membuka menu bagikan/simpan file Android.
8. **Pengembang** — di tab Data ada bagian Pengembang: aplikasi ini dibuat & dikembangkan oleh Mamat, beserta nama aplikasi dan versi 0.1.0.

## Pengaturan awal yang dipilih

- Target **Celengan Harian** awalnya **Rp10.000 per hari**. Bisa diganti di tab Celengan → tombol 🎯 Target.
- Saat **membayar bon**, switch *"Catat juga sebagai uang masuk kas"* awalnya **menyala (ON)**. Matikan kalau penjualan bon itu sudah pernah kamu catat sebagai uang masuk, supaya tidak dobel.
- Saat mencatat **penjualan/beli stok rokok**, switch *"Catat juga ke kas warung"* awalnya **mati (OFF)**, karena uangnya masuk kantong Uang Rokok yang terpisah. Nyalakan hanya kalau mau sekalian tercatat di kas.

## Cara membuat APK lewat GitHub Actions (dari Termux, tanpa Android Studio)

### 1. Buat repo GitHub baru

Di browser, buat repository baru bernama `dl-buku-warung`. **Jangan** centang "Add a README file" — repo harus kosong supaya push pertama tidak bentrok.

### 2. Ekstrak zip di Termux

Unduh `DL-Buku-Warung-0.1.0.zip`, lalu jalankan satu perintah ini:

```bash
unzip ~/storage/downloads/DL-Buku-Warung-0.1.0.zip -d ~/storage/downloads
```

Masuk ke folder project-nya:

```bash
cd ~/storage/downloads/dl-buku-warung
```

Pastikan isinya benar (harus ada `www`, `android`, `.github`, `package.json`, `README.md`):

```bash
ls -a
```

### 3. Push ke GitHub

Satu perintah per langkah:

```bash
git init
```

```bash
git add .
```

```bash
git commit -m "Buku Warung 0.1.0"
```

```bash
git branch -M main
```

Ganti `USERNAME` dengan username GitHub kamu:

```bash
git remote add origin https://github.com/USERNAME/dl-buku-warung.git
```

```bash
git push -u origin main
```

Kalau GitHub minta login saat push, pakai Personal Access Token sebagai password (bukan password akun).

### 4. Jalankan workflow build

Push ke `main` otomatis menjalankan workflow **Build APK Debug**. Bisa juga dijalankan manual: buka repo di GitHub → tab **Actions** → **Build APK Debug** → **Run workflow**.

Workflow ini: memasang Node.js 22 + JDK 21 + Android SDK 35, menjalankan `npm ci`, menguji logika uang (`npm run check`), `npx cap sync android`, lalu `./gradlew assembleDebug`.

### 5. Unduh dan pasang APK

Kalau workflow hijau, buka run-nya → bagian **Artifacts** → unduh artifact bernama persis:

```
buku-warung-debug-apk
```

Di dalamnya ada file `Buku-Warung-0.1.0-debug.apk`. Buka file itu di HP untuk memasang. Kalau Android minta izin "instal aplikasi dari sumber ini", izinkan untuk aplikasi file manager/browser yang kamu pakai.

Tes pertama setelah terpasang: buka tab **Bon**, catat bon contoh kecil, bayar sebagian, lalu cek sisanya. Hapus lagi bon contoh itu setelah yakin benar.

## Pindah data dari catatan lama (space) ke APK

1. Di catatan lama, buka tab **Data** → **Ekspor cadangan JSON**, simpan file-nya.
2. Pasang APK, buka tab **Data** → **Impor JSON (gabung)** kalau mau menggabungkan dengan data yang sudah ada di APK, atau **Impor JSON (ganti semua)** kalau APK masih kosong dan mau persis seperti file cadangan.
3. Pilih file JSON tadi. Aplikasi membaca format cadangan lama secara toleran (termasuk cadangan yang belum punya kantong celengan) dan tidak akan blank karenanya.

Ekspor CSV kas bisa dibuka di Excel/Google Sheets untuk dilihat, dan bisa diimpor kembali lewat **Impor CSV kas**.

## Debug vs release

APK dari workflow ini adalah **debug APK**: cukup untuk tes dan dipakai sendiri, bisa langsung dipasang, tanpa keystore dan tanpa secret apa pun.

Release bertanda tangan (untuk dibagikan luas/Play Store) adalah langkah terpisah nanti: perlu membuat keystore sendiri, menyimpan password-nya sendiri, dan memasang secret di GitHub Actions. Jangan pernah mengirim file keystore atau password-nya ke siapa pun. Selama belum release, setiap build debug baru bisa dipasang menimpa yang lama dan data di perangkat tetap ada — tapi tetap ekspor cadangan JSON secara berkala.

## Struktur project

```
dl-buku-warung/
├── www/                  tampilan + logika aplikasi (HTML/CSS/JS)
│   ├── index.html
│   ├── css/style.css
│   └── js/logic.js       logika uang murni (bisa diuji)
│       js/app.js         tampilan dan interaksi
├── android/              project Android hasil Capacitor
├── tests/logic.test.js   tes logika uang (npm test)
├── .github/workflows/build-apk.yml
├── capacitor.config.json
├── package.json
├── README.md
└── CHANGELOG.md
```

## Pengembang

Aplikasi **Buku Warung** versi 0.1.0 ini dibuat & dikembangkan oleh **Mamat**.
