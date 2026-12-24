## 0.4.3
- Perbaiki tipe grantedScopes plugin GoogleAuth (List<String>).

## 0.4.2
- Perbaiki import PluginMethod plugin GoogleAuth (build 0.4.1 gagal compile).

## 0.4.1
- Kategori uang keluar ditambah Wifi dan Belanja.

## 0.4.0
- Login Google jadi pemilih akun native ala WhatsApp (Google Identity Services): ketuk Pilih akun, dialog daftar akun Google di HP muncul; tidak lagi membuka browser yang kena Error 400. Token diperbarui diam-diam, pemilih akun hanya muncul saat Pilih/Ganti akun atau izin belum diberikan.

## 0.3.9
- Versi aplikasi kini sinkron di semua tempat (Pengembang, Pembaruan, APK) + penjaga otomatis di CI yang menggagalkan build bila versi tidak sama.
- Ukuran APK dioptimalkan: gambar splash dikonversi PNG ke WebP dan duplikat densitas dihapus (±1,12 MB → ±0,14 MB), resource bahasa dibatasi id/en, file META-INF usang dikecualikan dari paket.

## 0.3.8
- Ikon dan teks navigator bawah membesar perlahan mengikuti skala di atas 100% (sampai 135%), tidak lagi tetap sementara bar-nya naik. Termasuk perbaikan 0.3.7 (nav aman dari nav bar HP, toast biru muda) yang build-nya gagal karena Maven 429.

## 0.3.7
- Navigator bawah tidak lagi menutupi nav bar HP/konten di skala 70–135%: latar solid, jarak aman bawah diperbesar, ruang konten bawah ditambah.
- Background toast chip jadi biru muda.

# Catatan Perubahan

## 0.3.6 — 24 Desember 2026

- 🆔 **ID aplikasi diganti jadi `com.dl.bukuwarung`** agar tidak bentrok dengan aplikasi BukuWarung yang sudah ada di Play Store. Karena ID berubah, Android menganggapnya aplikasi baru: backup JSON dari aplikasi lama, pasang 0.3.6, impor cadangan, cek data, baru uninstal aplikasi lama. Nama paket di OAuth client Android Google Cloud juga perlu diganti ke ID baru (SHA-1 sama).
- 🔔 Toast pemberitahuan jadi **chip kecil panel terang rapi di atas layar**.
- 🔍 **Skala tampilan 70–135% diperbaiki agar tidak cacat di semua skala**: tombol, kolom, teks, kartu Cadangan, daftar Kas, dan kartu kantong menyesuaikan lebar efektif; navigator bawah ukurannya tetap nyaman diketuk dan tidak lagi menutupi konten.

## 0.3.5 — 24 Desember 2026

- 🚬 **Uang Rokok kini per bungkus, bukan satuan lama**: stok tampil "Stok rokok: 19 bungkus" (+1/−1/Atur dalam bungkus). Stok lama otomatis dikonversi sekali ke bungkus (mis. 228 ÷ 12 = 19 bungkus), termasuk dari cadangan lama yang diimpor/digabung.
- 🧮 Formulir **Penjualan rokok**: jumlah bungkus + harga jual per bungkus (harga terakhir diingat) → total otomatis, tetap bisa diubah manual; stok berkurang per bungkus; pilihan catat ke kas tetap ada. **Beli stok** sama: bungkus + harga beli per bungkus (diingat) → total otomatis, stok bertambah.
- 📊 Kartu rokok ringkas: terjual hari ini (bungkus + Rp), harga jual/modal, **untung ±Rp/bungkus** bila keduanya diketahui, chip peringatan **stok menipis** (≤3 bungkus) / **stok habis**.
- 🍾 **Celengan Botolan dilengkapi**: harga per botol diingat per penitip; setoran = botol terjual × harga (total otomatis, bisa diubah), stok botol penitip berkurang. Tombol **＋ Titipan masuk** per penitip menambah stok botol tanpa uang (bisa sekalian atur harga).
- 👤 Kartu penitip ringkas: stok botol, harga/botol, terjual total, terkumpul, **harus diserahkan**, terakhir diserahkan (tanggal + jumlah), peringatan stok habis; tombol Serahkan/Setoran/Titipan masuk/Atur stok. Riwayat penyerahan tampil di riwayat botolan.
- 📊 Laporan menambah baris stok rokok (bungkus) & stok botolan. Semua harga/stok ikut cadangan & sinkron; tambah manual, edit nama/chip warna, dan mata sembunyi saldo tetap bekerja.

## 0.3.4 — 24 Desember 2026

- ☁️ **Kartu Cadangan gaya WhatsApp** di tab Data: status "Catatan Anda dicadangkan" / "Catatan belum dicadangkan ke Google Drive", "Cadangan terakhir: waktu · ukuran file", tombol **Cadangkan Sekarang** (bila belum terhubung, mulai login dulu).
- 👤 **Akun Google bisa dipilih sendiri**: baris Akun Google menampilkan email terhubung + tombol **Pilih akun / Ganti akun**; login selalu menampilkan pemilih akun Google (`prompt=select_account consent`). Ganti akun tidak menghapus data lokal. Catatan jujur di UI: selama mode Testing, akun yang dipilih harus test user di Google Cloud, akun lain ditolak Google.
- 🗄️ **Kelola penyimpanan Google**: mencoba membaca kuota Drive (`about?fields=storageQuota`) dan menampilkan "X GB dari Y GB sudah terpakai"; bila Google menolak (scope aplikasi terbatas), tampil teks jujur + tombol **Buka** ke halaman penyimpanan Google — angka tidak dikarang.
- ⚙️ **Pengaturan Cadangan**: frekuensi **Manual / Harian / Mingguan** + toggle sinkron otomatis yang sudah ada. Harian/mingguan dicadangkan saat aplikasi dibuka bila cadangan terakhir sudah lewat intervalnya (bukan layanan latar belakang).
- ♻️ Tombol **Pulihkan dari cadangan** di kartu Cadangan; backup/restore manual dan sinkron otomatis tetap bekerja seperti sebelumnya.
- Termasuk perbaikan 0.3.3: menekan Cek pembaruan tidak lagi membuat halaman melompat ke atas, dan kotak Sore di Beranda diganti Total Celengan Harian.

## 0.3.2 — 24 Desember 2026

- 👁️ **Fitur mata sembunyi saldo**: tombol mata di header; semua nominal di aplikasi jadi Rp•••••• (saldo, Beranda, Kas, Bon, Celengan, Laporan), pilihan tersimpan. Angka yang sedang diketik di formulir tetap terlihat, stok batang/botol tetap terlihat.
- 📋 **Daftar manual**: buat daftar sendiri di tab Celengan, tentukan kolom sendiri (tambah/ganti nama/hapus kolom, maks. 8), isi baris manual (tambah/edit/hapus), nama + chip label warna bisa diganti, ikut cadangan/sinkron.
- Kolom yang memakan ruang diringkas: kartu kantong Beranda, transaksi terakhir (tombol edit/hapus jadi ikon kecil), header, hero, kartu Data, navigasi bawah.
- Logo 🚬 rokok & 🍾 botolan dihapus; chip label catatan manual dirapikan (ukuran seragam, tanpa logo tambahan).
- Perbaikan bug: halaman tidak lagi melompat ke atas saat mencari/menyaring/tema/mata; impor CSV yang sama tidak lagi dobel (dilewati + dilaporkan); jumlah Rp0 tidak bisa tersimpan di transaksi/bon/nabung manual; tanggal tidak valid (mis. 2026-13-45) ditolak jadi hari ini; hero bon tidak bocor terang di tema gelap; sheet formulir tidak kepotong saat skala besar.

## 0.3.1 — 24 Desember 2026

- 🐷 Celengan ringkas: kartu Uang Rokok & Celengan Botolan (dan Harian) lebih kecil, riwayat 3 terakhir + tombol lihat semua. Nama tiap catatan bisa diedit (✏️) dengan chip label berwarna yang warnanya bisa diganti dari palet. Bisa **＋ Tambah catatan sendiri** (nama bebas + warna chip, saldo/tambah manual/ambil/riwayat/hapus sendiri), tampil juga di Beranda & Laporan, ikut cadangan/sinkron.
- Input angka uang otomatis memakai titik ribuan saat mengetik (contoh: 10000 menjadi 10.000) di semua formulir jumlah.
- 🔍 Skala tampilan 70%–150% di Pengaturan aplikasi, tersimpan dan langsung diterapkan.
- 🎨 Tema terang & gelap (navy) di Pengaturan aplikasi, tersimpan; status bar Android menyatu dengan latar aplikasi mengikuti tema (@capacitor/status-bar + styles.xml).
- 🔄 Pembaruan dipindah ke bawah (setelah Pengembang) dan diperkecil jadi satu baris ringkas.
- 🧾 Daftar kas per hari: satu kartu ringkas dua kolom — kiri 🌅 Pagi + 🌇 Sore, kanan 🌙 Malam — dengan subtotal per waktu dan total hari; tidak lagi menumpuk kartu penuh per transaksi.

## 0.3.0 — 24 Desember 2026

- Hasil penjualan hari ini terpisah kanan-kiri: kiri Pagi, kanan Sore + Malam (tab Kas; ringkasan di Beranda). Transaksi punya waktu pagi/sore/malam, otomatis dari jam, bisa diganti; data lama tanpa waktu dianggap pagi.
- Tampilan bon lebih ringkas: satu baris ringkasan, sisa menonjol, tombol lebih kecil.
- Menu Celengan: tombol ＋ Tambah manual untuk Celengan Harian, Uang Rokok, dan Celengan Botolan per penitip.
- Stok rokok (batang + bungkus) dan stok botolan (total + per penitip) tertera, bisa diatur manual, otomatis berubah saat jual/beli, tidak bisa minus (peringatan bila kurang), ikut cadangan & sinkron.
- Logo aplikasi baru di ikon, splash, header, dan halaman Pengembang (menggantikan cangkir).
- Teks Pengembang diperbarui, lebih menarik, tanpa kalimat lama.
- Fitur **Cek update** di Pengaturan aplikasi (tab Data): memeriksa versi terbaru dari repo GitHub dan membuka halaman unduh bila ada versi baru.
- Optimasi ukuran APK: arm64-v8a saja, minify + shrink resources dengan aturan keep Capacitor/plugin/AppAuth.

## 0.2.1 — 24 Desember 2026

- Perbaikan login Google Error 400 invalid_request: redirect OAuth diganti ke skema reverse Client ID (`com.googleusercontent.apps.703450052661-bcg59nv59c9p06s321svo43ou0d6isjl:/oauth2redirect`) di app.js dan appAuthRedirectScheme AndroidManifest, sesuai syarat OAuth client Android Google. Fitur lain sama dengan 0.2.0.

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
