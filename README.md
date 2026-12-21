# SYNERA

SYNERA adalah ruang kerja desktop Windows untuk mengoordinasikan beberapa akun AI dalam satu tim. Aplikasi ini menggabungkan DM dengan tampilan chat asli layanan, percakapan grup SYNERA, folder proyek lokal, terminal, Git, serta pemeriksaan hasil kerja.

**Status:** source versi 0.2.0. Aplikasi yang dipakai pemilik telah diuji dengan akun Muse, Gemini, ChatGPT, dan Claude serta balasan ke grup. Perilaku layanan web, izin akun, kuota, dan alur Git jarak jauh dapat berubah; uji lagi pada lingkungan Anda sebelum memakainya untuk data penting.

## Apa yang membedakan SYNERA?

- **Satu tim, beberapa layanan:** Muse, ChatGPT, Gemini, dan Claude dapat menjadi anggota dengan nama dan peran masing-masing. Pesan grup biasa ditujukan ke semua anggota; mention dapat mengarahkan tugas ke anggota tertentu.
- **DM dengan chat asli:** percakapan pribadi menampilkan antarmuka layanan masing-masing. Riwayat tetap berada pada akun layanan itu; SYNERA menyediakan konteks dan alur proyek lokal di sekelilingnya.
- **Kerja di PC:** pilih folder proyek untuk ruang atau DM. Mesin lokal SYNERA menangani akses file dan pelaksanaan tugas di PC. Jawaban chat web semata bukan bukti file telah berubah; lihat hasil dan validasi proyek.
- **Koordinasi pekerjaan:** pembagian peran, progres, review, dan validasi tersedia di halaman Proyek; tugas dapat dijalankan melalui mesin lokal dengan pengawasan.
- **Terminal, Git, dan review visual:** jalankan perintah pada proyek, lihat status dan perubahan Git, serta gunakan preview/screenshot bila proyek mempunyai URL yang bisa ditinjau.
- **Otomasi Git opsional:** pengaturan kerja dapat mengaktifkan commit, push branch, pembuatan PR, dan merge setelah review lulus. Hubungkan remote dan kredensial sendiri, lalu uji alur sebelum digunakan pada repo penting.
- **Tauri untuk desktop:** memakai WebView2 Windows dan profil akun terpisah. Konsumsi RAM tetap bergantung pada jumlah layanan yang aktif.

SYNERA adalah proyek komunitas mandiri, bukan produk resmi Muse, OpenAI, Google, atau Anthropic. Gunakan akun dan izin sesuai aturan tiap layanan.

## Galeri

Gambar berikut diambil langsung dari aplikasi yang diuji pemilik. Nama akun, percakapan, dan contoh folder mengikuti keadaan uji saat pengambilan gambar.

| Menu | Tampilan |
| --- | --- |
| Ringkasan | ![Ringkasan SYNERA](docs/screenshots/ringkasan.png) |
| Percakapan grup | ![Percakapan tim SYNERA](docs/screenshots/percakapan.png) |
| Anggota | ![Anggota AI SYNERA](docs/screenshots/anggota.png) |
| Proyek | ![Proyek lokal SYNERA](docs/screenshots/proyek.png) |
| Terminal | ![Terminal SYNERA](docs/screenshots/terminal.png) |
| Git | ![Git SYNERA](docs/screenshots/git.png) |
| Setelan | ![Setelan SYNERA](docs/screenshots/setelan.png) |
| Installer Windows | ![Installer SYNERA](docs/screenshots/installer-preview.png) |

## Memulai

1. Gunakan Windows 10/11 x64 dengan WebView2 Runtime.
2. Unduh installer Windows dari Releases setelah tersedia, atau bangun source menurut DEVELOPMENT.md.
3. Buka aplikasi, tambahkan anggota di menu Anggota, lalu login secara manual pada akun masing-masing.
4. Di Proyek atau ruang percakapan, pilih folder lokal yang memang Anda izinkan untuk dikerjakan.
5. Berikan tugas di DM atau grup. Periksa perubahan file, hasil validasi, dan Git sebelum memakai hasilnya.

Jangan memasukkan password, cookie, token, folder data pribadi, atau profil browser ke issue dan pull request.

## Bangun dari source

Persyaratan: Rust stable dan Cargo, Visual Studio C++ Build Tools, WebView2 Runtime, Node.js x64. Lihat DEVELOPMENT.md untuk langkah detail. Frontend aktif ada di renderer/; host Tauri di src-tauri/src/; gateway Node yang dibundel ada di src-tauri/runtime/; mesin tugas Rust ada di src-tauri/muse-agent-engine/.

Source tidak menyertakan node.exe, binary hasil build, sesi akun, maupun berkas AppData. Jalankan scripts/build-windows.ps1 pada Windows untuk menyiapkan runtime dan membangun installer.

## Kontribusi

Lihat CONTRIBUTING.md. Isu yang bermanfaat antara lain stabilitas adapter layanan, audit akses file dan terminal, pengujian Git remote, kuota, performa WebView2, dan dokumentasi. Jangan unggah sesi login atau screenshot berisi informasi pribadi.

## Lisensi dan kredit

Kode SYNERA: MIT (LICENSE). Komponen muse-agent dan muse-store yang diadaptasi dari Muse CLI memakai MIT; pemberitahuan aslinya ada di src-tauri/muse-agent-engine/LICENSE-MUSE-CLI. Dependensi pihak ketiga tetap mengikuti lisensinya masing-masing.
