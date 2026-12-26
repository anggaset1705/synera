# SYNERA

**Ruang kerja desktop Windows untuk tim AI dari Muse, ChatGPT, Gemini, dan Claude.** Satukan anggota dengan peran berbeda, percakapan grup, DM dengan tampilan chat asli setiap layanan, folder proyek lokal, terminal, Git, dan pemeriksaan hasil dalam satu aplikasi.

[English](README.md) · [Unduh installer Windows](https://github.com/anggaset1705/synera/releases/latest) · [Panduan kontribusi](CONTRIBUTING.md) · [Panduan pengembangan](DEVELOPMENT.md)

> **Status rilis 0.6.2:** auto reasoning hemat kuota untuk anggota ChatGPT, Gemini, dan Claude — SYNERA membaca pilihan model/reasoning yang benar-benar tampil di web chat tiap anggota dan memilih yang cepat untuk tugas ringan, menengah untuk tugas biasa, terkuat hanya untuk tugas berat, turun tingkat otomatis saat kuota menipis. Batas tertinggi per anggota bisa dikunci atau diganti Manual di halaman Anggota. Anggota Muse tidak perlu pemilih model/reasoning dan tidak disentuh. Sekalian diperbaiki: jawaban panjang anggota tidak lagi terpotong dan blok kode tampil bersih. Terbukti live di anggota Gemini pemilik; ChatGPT dan Claude memakai mesin umum yang sama tetapi belum terbukti live karena pemilik sedang tidak punya akunnya. Status sebelumnya 0.6.1: 21 skill spesialis bawaan ikut di dalam installer dan langsung terpasang aktif saat pertama dibuka (master orchestrator plus spesialis proyek, arsitektur, frontend, backend, mobile, desktop, database, UI/UX, otomasi AI, API, SEO, ASO, DevOps, keamanan, QA, performa, code review, dan dokumentasi). Matikan atau hapus di menu Skill; update tidak menimpa perubahan pengguna. Paket skill-nya sendiri tidak ada di repo ini. Status sebelumnya 0.6.0: kini dengan **Skill** — pasang SKILL.md nyata (folder, ZIP, cari di GitHub, atau suruh anggota mencari dan memasang; pemilik menyetujui sebelum aktif) dan skill yang cocok diambil otomatis tiap tugas. Status sebelumnya 0.5.0: source terbuka dan installer Windows tersedia, kini dengan **Design Studio** — editor desain infinite canvas tempat anggota Muse, ChatGPT, Gemini, dan Claude mendesain barengan dengan kursor masing-masing, design system bersama, dan ekspor jadi kode nyata. Pemilik telah menguji login dan balasan dari keempat layanan, percakapan grup, dan penerimaan Design Studio di PC-nya. Hapus akun terkonfirmasi pemilik membuang draf/pesan belum terkonfirmasi dan membersihkan sesi/profil lokal. Perilaku UI web, kuota, dan izin akun dapat berubah. Lihat bukti perubahan proyek sebelum menganggap sebuah tugas selesai.

## Isi halaman

- [Kemampuan utama](#kemampuan-utama)
- [Design Studio](#design-studio)
- [Tampilan aplikasi](#tampilan-aplikasi)
- [Memulai](#memulai)
- [Cara kerja tim dan proyek lokal](#cara-kerja-tim-dan-proyek-lokal)
- [Panduan tiap menu](#panduan-tiap-menu)
- [DM tiap layanan](#dm-tiap-layanan)
- [Terminal, Git, dan review](#terminal-git-dan-review)
- [Pemecahan masalah](#pemecahan-masalah)
- [Arsitektur](#arsitektur)
- [Keamanan dan batasan](#keamanan-dan-batasan)
- [Build, pengujian, dan kontribusi](#build-pengujian-dan-kontribusi)

## Kemampuan utama

| Area | Yang tersedia |
| --- | --- |
| Anggota AI | Tambah akun Muse, ChatGPT, Gemini, atau Claude; beri nama dan peran; profil browser terpisah; login manual. |
| Percakapan grup | Pesan biasa diarahkan ke semua anggota grup; gunakan `@nama` untuk tugas terarah. Balasan muncul pada ruang tim. |
| DM | Tampilkan antarmuka chat asli layanan yang dipilih, termasuk kontrol, pilihan model yang disediakan layanan, dan riwayat akunnya. |
| Proyek lokal | Pilih folder proyek pada DM atau grup. Mesin tugas lokal SYNERA membaca dan mengubah file sesuai pekerjaan yang dijalankan. |
| Pengawas kerja | Pembagian tugas, progres, validasi, dan review hasil tersedia di halaman Proyek. |
| Terminal dan Git | Terminal pada folder proyek, status/perubahan Git, serta opsi otomasi branch, push, PR, dan merge sesudah review. |
| Review visual | Preview dan screenshot untuk proyek yang mempunyai URL lokal yang dapat dibuka. |
| Desktop | Host Tauri dengan WebView2 pada Windows; penggunaan memori bergantung pada jumlah layanan aktif. |

SYNERA adalah proyek komunitas mandiri. Aplikasi ini **bukan produk resmi** Muse, OpenAI, Google, atau Anthropic. Gunakan akun sesuai ketentuan masing-masing layanan.

## Design Studio

Design Studio adalah editor desain **infinite canvas** di dalam SYNERA, seperti kanvas multi-agen di video referensi: artboard Desktop, Tablet, dan Mobile berdampingan dalam satu kanvas, bisa digeser dan di-zoom, lengkap dengan minimap, snap grid, dan panduan perataan. Kanvas kosong bila belum ada garapan; frame muncul saat anggota mulai bekerja.

- Anggota Muse, ChatGPT, Gemini, dan Claude mendesain **barengan** di kanvas yang sama lewat Canvas Tool API internal SYNERA — tanpa API key tambahan dan tanpa berebut mouse Windows. Satu anggota landing page, satu dashboard desktop, satu layar mobile, satu design system dan review.
- Tiap anggota punya kursor berwarna, nama, dan aktivitas hidupnya sendiri di kanvas, jadi terlihat siapa mengedit apa. Kunci elemen mencegah saling menimpa, artboard lain tetap jalan paralel.
- Pemilik tetap memegang kendali: ikut mengedit, menjeda anggota, atau mengambil alih kapan pun. Status jujur — Bekerja hanya saat benar-benar bekerja, selebihnya Standby.
- **Design system bersama**: palet warna, tipografi, spacing, radius, bayangan, dan breakpoint sebagai design token. Token berubah, semua elemen yang memakainya ikut. Komponen bisa dipakai ulang antar-artboard.
- **Design to code**: ekspor kode nyata yang bisa dijalankan — HTML/CSS/JS, komponen React TSX, Tailwind, SVG, PNG, dan design tokens JSON — ke folder proyek `design-export/`, lalu pratinjau di localhost dan bandingkan dengan kanvas. Bukan screenshot: kode yang bisa dijalankan dan diedit.
- Cara pakai: buka menu **Design Studio**, buat artboard atau beri instruksi di chat grup, misalnya "Tim, buat ekosistem aplikasi: Roland landing, SOUKLE dashboard, Baskara mobile, Aldo design system dan review." Desain tersimpan otomatis dan tetap ada sesudah aplikasi ditutup, dengan undo/redo dan riwayat perubahan. Panduan lengkap: [docs/design-studio.md](docs/design-studio.md).

![SYNERA Design Studio](docs/screenshots/design-studio.png)

## Browser anggota — live seperti Muse

- Perintah seperti "buka browser dan masuk ke shellauction.net dan nanti jika perlu login kabarin saya" menampilkan **satu kartu Browser** di chat: status **Mengerjakan**, pratinjau hidup, tombol **Buka tab**. Jendela browser tidak terbuka sendiri; baru keluar kalau pemilik klik Buka tab. Kartu yang sama berubah di tempat dari menyiapkan sampai status akhir.
- Anggota benar-benar mengendalikan browser langkah demi langkah dan terlihat di pratinjau: alamat diketik, situs dibuka, tautan diklik, kolom pencarian diklik lalu pencariannya diketik, formulir diisi, file diunggah. Mereka bekerja sampai tujuan perintah tercapai — **Selesai** hanya sesudah itu, bukan hanya karena halaman pertama terbuka.
- Mentok login, kata sandi, kode OTP, captcha, atau persetujuan: kartu **Menunggu bantuan** dan anggota mengabari natural dengan kata-katanya sendiri sesuai halaman yang tampil. Pemilik klik Buka tab, memasukkan sendiri, lalu Kembalikan ke anggota dan mereka lanjut sampai tuntas. Berlaku untuk semua anggota, DM maupun grup `@nama`.

## Skill

- Installer sudah membawa 21 skill spesialis bawaan, langsung terpasang aktif saat pertama dibuka. Matikan atau hapus seperti skill lain; update tidak menimpa perubahan pengguna. unggah folder / `SKILL.md` / ZIP sendiri di menu **Skill**, kirim ZIP di chat dan suruh anggota memasangnya, atau suruh anggota mencari skill di GitHub — SYNERA mengunduhnya dan menunggu persetujuan pemilik sebelum aktif.
- Skill adalah folder berisi `SKILL.md` dan file pendukungnya, tersimpan lokal di SYNERA. Skill dari anggota, ZIP, dan pencarian selalu menunggu persetujuan pemilik; tiap skill bisa dinyalakan, dimatikan, dan dihapus.
- Pengambilannya otomatis: saat tugas berjalan, SYNERA mencocokkan tugas dengan nama, deskripsi, dan pemicu skill terpasang, lalu menyisipkan aturan skill yang cocok ke instruksi tugas anggota itu. Chat tetap bersih. Paksa satu skill dengan "pakai skill <nama>" atau `@skill:<nama>`.
- Bukan pajangan: pasang skill, beri tugas yang cocok, hasil anggota mengikuti skill; matikan skill-nya, tugas yang sama kembali biasa. Panduan lengkap: [docs/skills.md](docs/skills.md).

## Tampilan aplikasi

Gambar diambil dari aplikasi yang diuji pemilik. Contoh akun, percakapan, dan jalur folder pada gambar adalah keadaan saat pengambilan, bukan data demo bawaan installer.

### Menu utama

| Menu | Screenshot | Kegunaan |
| --- | --- | --- |
| Ringkasan | ![Ringkasan SYNERA](docs/screenshots/ringkasan.png) | Aktivitas dan status ruang kerja. |
| Percakapan grup | ![Percakapan grup SYNERA](docs/screenshots/percakapan.png) | Koordinasi anggota dalam satu ruang. |
| Anggota | ![Anggota AI SYNERA](docs/screenshots/anggota.png) | Akun, peran, koneksi, dan kuota yang tersedia. |
| Proyek | ![Proyek lokal SYNERA](docs/screenshots/proyek.png) | Papan kerja, instruksi, progres, dan review. |
| Terminal | ![Terminal SYNERA](docs/screenshots/terminal.png) | Perintah pada proyek lokal. |
| Git | ![Git SYNERA](docs/screenshots/git.png) | Perubahan dan alur repo. |
| Setelan | ![Setelan SYNERA](docs/screenshots/setelan.png) | Preferensi aplikasi dan otomasi. |
| Installer | ![Installer Windows SYNERA](docs/screenshots/installer-preview.png) | Instalasi dengan identitas SYNERA. |

### DM dengan tampilan asli layanan

| Layanan | Screenshot | Catatan |
| --- | --- | --- |
| Muse (SOUKLE) | ![DM Muse di SYNERA](docs/screenshots/dm-muse.png) | Chat Muse berada di panel SYNERA; kartu proyek menunjukkan folder yang dipilih. |
| Gemini (Roland) | ![DM Gemini di SYNERA](docs/screenshots/dm-gemini.png) | Tampilan dan kontrol Gemini tetap berasal dari layanannya. |
| ChatGPT (Aldo) | ![DM ChatGPT di SYNERA](docs/screenshots/dm-chatgpt.png) | Riwayat lama tetap ada; kartu proyek Data di kanan adalah folder yang dipilih saat gambar diambil, sedangkan percakapan terbuka membahas proyek lain. |
| Claude (Baskara) | ![DM Claude di SYNERA](docs/screenshots/dm-claude.png) | Tampilan Claude tampil bersama konteks dan status proyek SYNERA. |

## Memulai

### 1. Persyaratan

- Windows 10/11 x64.
- Microsoft Edge WebView2 Runtime.
- Koneksi internet dan akun pada layanan AI yang ingin digunakan.
- Folder lokal yang memang ingin Anda izinkan untuk tugas proyek.
- Git dan autentikasi remote bila akan memakai alur Git jarak jauh.

### 2. Instalasi

1. Unduh `SYNERA_0.6.2_x64-setup.exe` dari [Releases](https://github.com/anggaset1705/synera/releases/latest).
2. Jalankan installer. Nama aplikasi, pintasan, dan jendela rilis adalah **SYNERA**.
3. Buka menu **Anggota**, tambahkan layanan, lalu login sendiri pada tiap akun. Password dan profil akun tidak disertakan dalam source.
4. Buka **Percakapan** untuk DM atau grup. Untuk tugas PC, pilih folder melalui **Kerjakan proyek** atau **Proyek tim**.

Installer Windows menggunakan wizard NSIS dengan logo dan gambar SYNERA, dalam bahasa Indonesia. Build rilis tidak menampilkan jendela CMD untuk host maupun proses Node yang dibundel. Binary saat ini belum memiliki tanda tangan kode Windows; SmartScreen dapat memberi peringatan.

### 3. Contoh penggunaan

- **Tanya satu anggota:** buka DM anggota, pilih folder proyek bila diperlukan, lalu kirim pertanyaan di chat aslinya.
- **Koordinasi semua anggota:** pilih grup, hubungkan folder lewat **Proyek tim**, lalu tulis pesan biasa. Grup mengarahkan pesan ke semua anggota.
- **Tugas terarah:** tulis `@Roland periksa bagian backend` atau sebut anggota sesuai kebutuhan.
- **Pekerjaan file:** beri instruksi yang jelas, lalu lihat progres dan file berubah pada **Proyek**. Periksa hasil validasi sebelum menerima klaim selesai.

## Cara kerja tim dan proyek lokal

### Anggota, ruang, dan routing

Setiap anggota memakai profil layanan sendiri. DM memakai tampilan chat asli layanan itu; grup memakai ruang percakapan SYNERA untuk mengumpulkan balasan anggota. Pesan grup biasa ditujukan ke semua anggota. Mention dapat mengarahkan pesan kepada anggota tertentu.

Folder proyek untuk sebuah DM dapat berbeda dari folder proyek tim. Pilih folder pada ruang yang tepat. Nama dan jalur folder yang ditampilkan adalah konteks dari SYNERA, bukan bukti bahwa layanan web memperoleh akses langsung ke disk Windows.

### Eksekusi file di PC

Mesin lokal menerima tugas pada folder yang dipilih, menjadwalkan pekerja, dan menjalankan operasi file/alat yang diizinkan oleh alur tugas. Pengawas mencatat progres, validasi, dan hasil review. Jawaban AI dalam DM saja tidak membuktikan adanya file yang dibuat atau diubah; lihat halaman **Proyek**, file di disk, dan diff Git.

Pada tugas baca saja, jangan berharap file berubah. Pada tugas pengembangan, tentukan hasil yang diinginkan dan kriteria pemeriksaan. Jika pekerja terhalang login, kuota, UI layanan, izin, atau validasi, status dapat tetap perlu tindakan meskipun chat memberi jawaban.

### Riwayat dan sesi

DM asli menampilkan riwayat yang tersimpan pada akun layanan. Profil browser disimpan secara lokal per akun pengguna Windows. Login dapat memerlukan pengulangan jika sesi layanan kedaluwarsa. Proyek dan percakapan grup SYNERA memakai data aplikasi lokal; source publik tidak memuat profil, cookie, token, atau chat pemilik.

## Panduan tiap menu

### Ringkasan

Ringkasan membantu melihat keadaan aplikasi dan aktivitas terbaru sebelum mulai bekerja. Status terhubung berarti profil layanan tersedia, bukan jaminan bahwa kuota cukup atau suatu pekerjaan lokal telah lulus validasi.

### Percakapan

Panel kiri berisi grup dan DM. Pilih grup untuk diskusi tim atau anggota untuk membuka chat asli layanannya. Header ruang menunjukkan anggota atau nama grup, peran, serta proyek yang terpilih. Panel kanan menampilkan anggota dan kartu proyek ruang. Folder yang dipilih pada satu DM tidak otomatis mengganti folder grup atau DM lain.

Untuk sebuah tugas tim: buka grup, pilih **Proyek tim**, tetapkan folder lokal, lalu kirim instruksi. Pesan biasa menjangkau semua anggota grup. Gunakan mention bila hanya satu anggota yang diperlukan. Balasan setiap anggota muncul dengan identitasnya; bila ada peringatan antrean, draf, atau halaman percakapan berubah, periksa status anggota dan ulangi setelah penyebabnya selesai.

Untuk sebuah tugas DM: buka anggota, pilih **Kerjakan proyek** bila ingin bekerja pada folder tertentu, lalu gunakan kolom pesan asli layanan. Konteks folder dapat diberikan kepada chat, sedangkan pekerjaan file yang nyata harus ditangani mesin lokal dan dibuktikan di proyek. Memilih folder saja tidak membuat tugas baru atau mengubah file.

### Anggota

Tambahkan layanan dan nama anggota, lalu login secara manual. Kartu anggota menampilkan peran, status akun, dan kuota bila adapter dapat membacanya. Kuota yang belum tersedia tidak boleh ditafsirkan sebagai sisa 100%. Gunakan pengaturan anggota untuk mengubah identitas atau peran; menghapus akun dapat memengaruhi profil lokal anggota tersebut.

### Proyek

Halaman ini menampilkan folder aktif, papan antrean/dikerjakan/selesai, instruksi, progres terverifikasi, review visual, dan log pengawas. Pilih jenis tugas sesuai hasil yang dibutuhkan. Progres 100% pada kartu dan balasan chat harus tetap dicocokkan dengan file, validasi, serta status review. Tugas yang memerlukan screenshot perlu aplikasi preview atau URL yang berjalan.

### Terminal

Terminal adalah alat untuk proyek lokal, termasuk pemeriksaan struktur folder, build, dan tes. Jalankan perintah hanya pada proyek yang Anda pilih. Perintah dapat mempunyai efek di disk; baca output dan pastikan direktori kerja sebelum operasi yang mengubah file.

### Git

Tab Git membantu membaca status, diff, branch, dan remote. Alur otomatis bergantung pada repo Git, autentikasi remote, izin push, aturan branch, dan hasil review. Repo tanpa remote tidak dapat membuat PR. Merge dapat ditolak oleh aturan perlindungan branch meskipun review lokal lulus.

### Setelan

Setelan mengatur perilaku aplikasi dan opsi kerja. Sesuaikan otomasi dengan proyek yang memang boleh diubah. Akses terminal bebas dan push/merge otomatis memberi kemampuan luas pada pekerjaan lokal, jadi tinjau hasilnya pada repo yang penting.

## DM tiap layanan

- **Muse:** tampilan chat dan media mengikuti Muse. Tugas folder Windows dieksekusi melalui mesin lokal SYNERA, bukan VM web Muse.
- **ChatGPT:** tampilan akun ChatGPT asli ada di DM; pilihan model dan riwayat bergantung pada akun. Pesan web tidak otomatis menjadi operasi file PC tanpa alur tugas SYNERA.
- **Gemini:** tampilan dan model tersedia sesuai akun serta UI Gemini. Perubahan UI penyedia bisa memengaruhi adapter.
- **Claude:** tampilan Claude asli ada di DM. Jalur proyek yang disebut dalam chat adalah informasi dari SYNERA; verifikasi file tetap melalui mesin lokal. Login pihak ketiga dan kuota dapat bergantung pada pembatasan penyedia.

Label nama seperti SOUKLE, Aldo, Roland, dan Baskara adalah contoh anggota pemilik, bukan akun bawaan bagi instalasi baru.

## Terminal, Git, dan review

Terminal menjalankan perintah dalam konteks folder proyek yang dipilih. Gunakan tab **Git** untuk meninjau perubahan, branch, dan remote. Opsi otomasi Git dapat membuat commit, push branch, PR, dan merge sesudah review lulus jika remote dan autentikasi telah dikonfigurasi. Untuk repo penting, tinjau diff, hasil tes, serta aturan perlindungan branch.

Review visual memerlukan URL aplikasi yang berjalan atau langkah preview yang disiapkan proyek. Screenshot tidak dapat dihasilkan untuk folder kosong tanpa aplikasi atau URL. Status validasi harus dibaca sesuai jenis tugas.

## Pemecahan masalah

| Gejala | Pemeriksaan awal |
| --- | --- |
| Anggota tidak membalas | Periksa login, kuota, koneksi, draf yang masih ada, dan apakah halaman chat berubah. Muat ulang ruang setelah masalah akun selesai. |
| Chat tahu nama proyek, tetapi tidak melihat file | Nama folder adalah konteks. Periksa status mesin proyek, file nyata, dan hasil validasi; chat web tidak membuka disk PC sendiri. |
| Tugas masih “Perlu tindakan” | Buka log pengawas dan alasan pekerja terhalang. Validasi atau screenshot mungkin belum tersedia untuk jenis proyek itu. |
| Kuota tidak muncul | Adapter mungkin belum dapat membaca kuota pada akun atau UI layanan tersebut. Lihat kuota langsung pada layanan bila diperlukan. |
| Login melalui Google gagal di jendela tersemat | Coba metode login lain yang disediakan layanan atau buka alur akun sesuai pembatasan penyedia. Jangan menyalin cookie ke repo. |
| PR atau merge otomatis tidak terjadi | Periksa remote, autentikasi Git, izin repo, status review, dan perlindungan branch. |
| Preview kosong | Jalankan proyek lebih dahulu, isi URL preview yang benar, dan pastikan localhost dapat dibuka. |
| Windows memberi peringatan saat instalasi | Binary 0.6.0 belum ditandatangani sertifikat penerbit. Cocokkan unduhan dengan aset Release resmi dan digest SHA-256 yang ditampilkan GitHub. |

## Arsitektur

| Bagian | Lokasi source | Tanggung jawab |
| --- | --- | --- |
| Renderer | `renderer/` | UI desktop, ruang, anggota, proyek, terminal, dan Git. |
| Host | `src-tauri/src/` | Jendela Tauri, WebView2, IPC, profil akun, dan integrasi Windows. |
| Gateway | `src-tauri/runtime/main.js`, `src-tauri/runtime/gateway/` | Routing pesan, adapter layanan, media, antrean, dan pengawas. |
| Mesin proyek | `src-tauri/muse-agent-engine/` | Eksekusi tugas Rust melalui jalur stdio privat dengan batasan pekerjaan. |
| Build | `scripts/build-windows.ps1`, `.github/workflows/` | Build engine, bundle runtime, installer Windows, dan rilis tag. |

Mesin proyek memakai komponen `muse-agent` dan `muse-store` yang diadaptasi dari [Muse CLI](https://github.com/anggaset1705/muse-cli) di bawah MIT; lihat pemberitahuan lisensinya di source. Komponen tersebut tidak menjalankan server HTTP atau profil akun kedua. Adapter layanan web lain berada di gateway SYNERA.

## Keamanan dan batasan

- Pilih hanya folder yang ingin Anda berikan kepada mesin proyek. Perintah terminal dan otomasi Git dapat mengubah file atau remote.
- Login akun dilakukan manual. Jangan unggah cookie, token, password, profil WebView2, AppData, atau log yang memuat rahasia.
- UI penyedia AI dapat berubah tanpa pemberitahuan. Chat, kuota, model, login, dan media bergantung pada layanan serta paket akun.
- Tampilan chat asli layanan tidak dengan sendirinya memiliki akses ke file PC. Perubahan file harus dibuktikan oleh mesin lokal, validasi, dan diff.
- Konsumsi RAM/CPU bergantung pada jumlah tab WebView2 dan pekerjaan aktif. Tauri mengurangi overhead host dibanding Electron, tetapi layanan web tetap memakai memori.
- Rilis 0.6.0 adalah tahap awal. Pengujian pemilik tidak menjamin setiap kombinasi akun, proyek, dan remote Git akan berhasil.

### Hal yang belum dijanjikan oleh rilis ini

Tidak ada installer macOS/Linux, server kolaborasi bersama yang menyinkronkan akun antar-PC, maupun jaminan bahwa semua fitur layanan web akan terus bekerja setelah penyedia mengubah UI. Ketersediaan kuota per akun dan login pihak ketiga dapat berbeda. Isu baru dan perbaikan diprioritaskan melalui GitHub Issues.

## Build, pengujian, dan kontribusi

Untuk membangun dari source, siapkan Rust stable, Visual Studio C++ Build Tools, WebView2 Runtime, Node.js x64, dan npm pada Windows. Jalankan `powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1` dari root repo. Binary Node dan mesin proyek dibuat atau disediakan saat build; keduanya tidak di-commit. Lihat [DEVELOPMENT.md](DEVELOPMENT.md) untuk perintah serta struktur lengkap.

Tes Node gateway dan Cargo tersedia di source. CI GitHub membangun installer pada branch `main` dan menerbitkan aset `.exe` untuk tag `v*`. Akun layanan sungguhan diperlukan untuk pengujian integrasi; jalankan dengan akun Anda sendiri.

Kontribusi diterima melalui issue dan pull request. Lihat [CONTRIBUTING.md](CONTRIBUTING.md) atau [English contribution guide](CONTRIBUTING.en.md). Perubahan adapter, keamanan akses proyek, validasi, dan dokumentasi sangat membantu. Sertakan langkah reproduksi serta hasil tes tanpa data akun pribadi.

## Lisensi dan kredit

Kode SYNERA memakai [MIT](LICENSE). Komponen Muse CLI yang diadaptasi mempertahankan [pemberitahuan lisensinya](src-tauri/muse-agent-engine/LICENSE-MUSE-CLI). Dependensi pihak ketiga mengikuti lisensi masing-masing.