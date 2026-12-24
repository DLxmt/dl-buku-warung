/* Konfigurasi Buku Warung.
 *
 * GOOGLE_OAUTH_CLIENT_ID: isi dengan OAuth Client ID tipe "Android" dari
 * Google Cloud Console (package com.dl.bukuwarung + SHA-1 sertifikat debug
 * project ini). Panduan lengkap ada di README bagian
 * "Sinkron otomatis Google Drive".
 *
 * Selama masih kosong, sinkron otomatis menampilkan pesan
 * "belum dikonfigurasi" dan backup/restore manual tetap berfungsi.
 * Client ID bukan rahasia (memang tertanam di aplikasi), jadi aman di-commit.
 * JANGAN pernah menaruh client secret / password keystore di file ini.
 */
window.BukuWarungConfig = {
  GOOGLE_OAUTH_CLIENT_ID: '703450052661-bcg59nv59c9p06s321svo43ou0d6isjl.apps.googleusercontent.com'
};
