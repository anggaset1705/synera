# SYNERA

**Satu aplikasi desktop Windows untuk tim akun AI â€” Muse, ChatGPT, Gemini, dan Claude â€” yang bekerja bersama di PC Anda sendiri.**

Tambahkan anggota sebanyak yang Anda mau, campuran apa pun: semua Muse, semua Gemini, semua ChatGPT, semua Claude, atau gabungan semuanya. Beri tiap anggota nama dan peran, masukkan ke grup, dan biarkan mereka bekerja paralel pada folder proyek lokal â€” tanpa server, tanpa relay, tanpa kode pairing. Pasang SYNERA, login ke akun Anda sendiri, pilih folder, dan tim mulai bekerja di PC itu.

[English](README.md) Â· [Unduh installer Windows](https://github.com/anggaset1705/synera/releases/latest) Â· [Panduan kontribusi](CONTRIBUTING.md) Â· [Panduan pengembangan](DEVELOPMENT.md)

> **Rilis 1.0.9:** rilis stabilitas dan keandalan di atas garis stabil pertama 1.0.0/1.0.1. Sejak 1.0.1 SYNERA mendapat perbaikan performa melawan lag, mode skill (Otomatis / Manual / Hybrid / Nonaktif) dengan skill dan peran kustom, ganti provider/akun tanpa menghapus anggota, penanganan tugas baca **dan** tulis ringkas untuk akun dengan batas pesan kecil, pemakaian ulang konteks, pemulihan giliran Design Studio dan pengikatan ke artboard yang sudah ada, perbaikan receipt gerbang Master, dan satu pekerjaan tim live terpadu yang selesai ujung-ke-ujung di PC pemilik. Ruang kerja mencakup **Ringkasan, Percakapan, Anggota, Proyek, Design Studio, Skill, Aktivitas, dan Setelan** dengan tema terang/gelap dan antarmuka Bahasa Indonesia/Inggris. Kontrol provider tetap bebas bahasa - selektor struktural lebih dulu, label multibahasa (termasuk Jerman) sebagai cadangan. Versi aplikasi sama dengan rilisnya, dan installer resmi membawa **21 skill bawaan** yang aktif sejak pertama dibuka (paket skill-nya sendiri tidak ada di repo ini). Batasan jujur ada di bawah - baca dulu sebelum memasang. Catatan lengkap: [docs/release-notes-v1.0.9.md](docs/release-notes-v1.0.9.md).

SYNERA adalah proyek komunitas mandiri. Aplikasi ini **bukan produk resmi** Muse, OpenAI, Google, atau Anthropic. Gunakan akun sesuai ketentuan masing-masing layanan.

## Tampilan aplikasi

Screenshot di bawah adalah ruang kerja asli dari set rilis publik sebelumnya; itu menunjukkan susunannya, bukan setiap detail 1.0.9.

Ringkasan â€” status ruang kerja dan aktivitas terbaru:

![Ringkasan SYNERA](docs/screenshots/overview.png)

Percakapan grup dengan seluruh tim:

![Percakapan grup SYNERA](docs/screenshots/group-chat.png)

DM dengan anggota, dengan tombol **Buka chat asli** di samping **Kerjakan proyek**:

![DM SYNERA](docs/screenshots/direct-message.png)

Anggota, masing-masing dengan layanan, peran, dan status koneksi:

![Anggota SYNERA](docs/screenshots/members.png)

Proyek â€” folder lokal, papan kerja, dan progres terverifikasi:

![Proyek SYNERA](docs/screenshots/project.png)

Design Studio â€” anggota mendesain barengan di satu kanvas tak berujung, tiap anggota dengan kursor dan artboard sendiri:

![Design Studio SYNERA](docs/screenshots/design-studio.png)

Skill â€” skill bawaan dan skill `SKILL.md` terpasang, masing-masing bisa dinyalakan/dimatikan:

![Skill SYNERA](docs/screenshots/skills.png)

Aktivitas â€” log bukti di balik setiap baris status:

![Aktivitas SYNERA](docs/screenshots/activity.png)

Setelan â€” tema, bahasa, otomasi, dan update:

![Setelan SYNERA](docs/screenshots/settings.png)

Tema gelap, antarmuka Inggris:

![Tema gelap SYNERA](docs/screenshots/dark-theme.png)

## Kemampuan utama

### Campuran akun AI apa pun

- Tambah anggota dari **Muse, ChatGPT, Gemini, dan Claude** dalam satu aplikasi.
- Campur bebas: empat akun Muse, empat Gemini, empat ChatGPT, empat Claude â€” atau satu dari tiap layanan. Tiap anggota punya profil browser sendiri dan login manual, jadi SYNERA tidak pernah memegang password Anda.
- Tiap anggota diberi nama dan peran (frontend, backend, DevOps, SEO, UI/UX, QA, mobile, dan sebagainya). Anda yang menentukan siapa bergabung dan mengerjakan apa.
- Instalasi baru mulai tanpa grup sama sekali â€” Anda membuat grup sendiri dan memilih anggotanya.

### Percakapan grup dan DM di dalam SYNERA

- Grup dan DM memakai chat SYNERA sendiri yang bersih. Pesan Anda terkirim persis seperti diketik â€” tidak ada konteks tersembunyi yang ditempelkan.
- Mention adalah routing: `` `@nama` `` mengirim pesan hanya ke anggota itu. Yang lain tetap standby, jadi balasan tidak berantai jadi banjir.
- Di DM, sesudah anggota login dan terhubung, tombol **Buka chat asli** muncul di samping **Kerjakan proyek** supaya Anda bisa melihat atau memakai chat asli layanan kapan pun. Grup tetap di chat SYNERA.
- Kebisingan proses tidak memenuhi chat. Tiap anggota yang bekerja menampilkan satu baris status hidup â€” "Aldo sedang mengetikâ€¦", "Roland sedang bekerjaâ€¦" â€” dalam bahasa antarmuka pilihan Anda, dan hilang begitu mereka selesai, terhalang, atau kehabisan kuota. Hanya pesan Anda dan hasil akhir yang jadi gelembung chat; detail lengkapnya ada di Aktivitas.

### Kerja paralel yang selesai tanpa dijaga terus

- Tugas grup dibagi per peran dan anggota bekerja **bersamaan**, bukan bergantian: SEO mengerjakan SEO, frontend frontend, UI/UX desain, backend backend.
- Serah terima terarah: anggota yang selesai menyebut berikutnya (`` `@Aldo` backend selesai ``), integrator menggabungkan bagian-bagiannya, menjalankan tes lokal, dan QA mengembalikan yang salah ke pemiliknya.
- Pengawas SYNERA memegang seluruh pekerjaan: pesan yang gagal mendarat dikirim ulang, anggota yang macet diingatkan, dan kegagalan dilaporkan dengan titik putus yang persis, bukan diam menggantung. Anda tidak perlu bertanya "sudah selesai belum?" agar tim tetap bergerak.
- Hasil diverifikasi sebelum disebut selesai â€” file dibaca kembali dan diperiksa, dan ringkasan terverifikasi itulah yang dihitung, bukan klaim anggota.

### Design Studio â€” desain paralel di kanvas tak berujung, kini bisa melihat dan sinkron kode

- Editor desain penuh di dalam SYNERA: kanvas tak berujung dengan geser, zoom, pas-layar, minimap, snap grid dan panduan perataan, serta artboard Desktop / Tablet / Mobile berdampingan. Kanvas kosong bila belum ada garapan; frame muncul saat anggota mulai bekerja.
- Anggota Muse, ChatGPT, Gemini, dan Claude Anda mendesain **bersamaan** di kanvas yang sama lewat Canvas Tool API internal SYNERA â€” tanpa API key tambahan dan tanpa berebut mouse Windows. Satu anggota landing page, satu dashboard desktop, satu layar mobile, satu design system dan review.
- Tiap anggota punya kursor berwarna, nama, dan aktivitas hidupnya sendiri di kanvas ("Membuat frame", "Menambah teks", "Meninjau desain"), jadi terlihat siapa mengedit apa. Kunci elemen mencegah saling menimpa, artboard lain tetap jalan paralel.
- **Anggota melihat hasil desainnya sendiri.** Sesudah menggambar, anggota menerima render asli artboard lalu memperbaiki yang terlihat salah; master menilai gambar yang sama sebelum menyetujui (paling banyak dua putaran perbaikan). Setiap render punya kode acak di pita atas yang hanya ada di gambar, jadi anggota yang tidak membuka gambarnya ketahuan dan penilaiannya dibuang. Temuan tampil di **Periksa > Penilaian gambar** sebagai butir yang bisa diklik untuk menandai areanya di kanvas. Bisa dimatikan di **Setelan > Otomatisasi**.
- **Desain dan kode tetap sama.** Tab Kode menghubungkan satu artboard dengan satu halaman HTML/CSS di folder proyek â€” dibuat dari desain, dihubungkan ke halaman yang sudah ada, atau sebaliknya. Elemen dan tag dicocokkan lewat `data-synera-id`, perubahan diteruskan dua arah, yang bentrok menunggu pilihan Anda, dan lima sinkron terakhir bisa dibatalkan. **Bandingkan gambarnya** memotret desain dan halaman jadinya lalu melaporkan berapa persen bedanya.
- Anda tetap memegang kendali: ikut mengedit selagi anggota bekerja, menjeda anggota, atau mengambil alih bagiannya kapan pun. Status jujur â€” Bekerja hanya saat benar-benar bekerja, selebihnya Standby.
- **Design system bersama**: palet warna, tipografi, spacing, radius, bayangan, dan breakpoint sebagai design token. Token berubah, semua elemen yang memakainya ikut. Komponen bisa dipakai ulang antar-artboard.
- **Design to code**: ekspor kode nyata yang bisa dijalankan â€” HTML/CSS/JS, komponen React TSX, Tailwind, SVG, PNG, dan design tokens JSON â€” ke folder proyek `design-export/`, lalu pratinjau di localhost dan bandingkan dengan kanvas. Bukan screenshot: kode yang bisa dijalankan dan diedit.
- Cara pakai: buka **Design Studio**, buat artboard atau beri instruksi di chat grup, misalnya "Tim, buat ekosistem aplikasi: Roland landing, SOUKLE dashboard, Baskara mobile, Aldo design system dan review." Desain tersimpan otomatis dan tetap ada sesudah aplikasi ditutup, dengan undo/redo dan riwayat perubahan. Panduan lengkap: [docs/design-studio.md](docs/design-studio.md).

### Skill â€” 21 bawaan, ditambah milik Anda sendiri

- Installer resmi membawa **21 skill bawaan** (master orchestrator, project manager, system architect, frontend, backend, mobile, desktop, database, UI/UX, AI automation, API integration, SEO, ASO/marketing, DevOps, cybersecurity, QA, performance, code review, documentation, dan lainnya). Skill itu di-seed sekali saat pertama dibuka dan langsung aktif. Paket skill adalah bagian installer saja â€” **tidak ada di repo ini**, jadi build dari source publik mulai tanpa skill bawaan.
- Seeding menghormati Anda sesudahnya: skill bawaan yang Anda hapus tetap hilang, yang Anda matikan tetap mati, dan editan Anda tidak pernah ditimpa update atau restart.
- Pasang skill lain tiga jalur: unggah folder / `SKILL.md` / ZIP sendiri di menu **Skill**, kirim ZIP di chat dan suruh anggota memasangnya, atau suruh anggota mencari skill di GitHub â€” SYNERA mengunduhnya dan menunggu persetujuan Anda sebelum aktif.
- Skill adalah folder berisi `SKILL.md` dan file pendukungnya, tersimpan lokal di SYNERA. Skill dari anggota, ZIP, dan pencarian selalu menunggu persetujuan pemilik; tiap skill bisa dinyalakan, dimatikan, dan dihapus. File sensitif (`.env`, kunci, kredensial) tidak pernah ikut tersalin, dan SYNERA tidak menjalankan skrip skill sendiri.
- Pengambilannya otomatis: saat tugas berjalan, SYNERA mencocokkan tugas dengan nama, deskripsi, dan pemicu skill terpasang, lalu menyisipkan aturan skill yang cocok ke instruksi tugas anggota itu. Chat tetap bersih. Paksa satu skill dengan "pakai skill <nama>" atau `` `@skill:<nama>` ``. Panduan lengkap: [docs/skills.md](docs/skills.md).

### Kontrol provider yang tidak bergantung bahasa UI

- Anggota mengendalikan chat web layanan, dan chat itu bisa berbahasa apa pun. SYNERA menemukan tombol kirim, tombol berhenti, kontrol unggah, dan kolom pesan **secara struktural lebih dulu** (test id stabil dan kontrol dalam lingkupnya), dengan label multibahasa sebagai cadangan â€” Inggris, Indonesia, Jerman, Prancis, Spanyol, Portugis, Jepang, Korea, Tionghoa, Arab â€” hanya bila struktur tidak cukup.
- Ini berawal dari laporan nyata: di v0.14.4 pengguna dengan antarmuka Gemini berbahasa Jerman tidak bisa mengirim sama sekali. Kirim normal di UI Jerman dikonfirmasi berfungsi oleh pelapor itu. Di 1.0.1 tugas baca file mereka jalan, tetapi tugas tulis kecil masih terhalang sebelum Send. Sejak itu jalur ringkas mencakup tugas baca **dan** tulis, composer diisi bertahap dan diverifikasi sebelum kirim, dan konteks dipakai ulang alih-alih dikirim ulang penuh. Pekerjaan itu ada di 1.0.9 dan teruji lokal, termasuk tugas tulis Gemini dengan readback isi persis - tetapi **belum** diklaim beres untuk pelapor sampai mereka tes ulang rilis ini. Lihat Batasan jujur.

### Auto reasoning hemat kuota

- Untuk layanan yang punya pemilih model/reasoning (ChatGPT, Gemini, Claude), SYNERA membaca opsi yang benar-benar tampil di chat web akun itu â€” bukan daftar model yang dikunci di kode â€” lalu memilih yang cukup untuk tugasnya: tugas ringan opsi tercepat, sedang menengah, berat terkuat. Kuota menipis, tingkatnya turun.
- Anda bisa mengunci batas tertinggi tiap anggota (Rendah / Sedang / Tinggi); auto reasoning tidak pernah melewatinya. Anggota Muse tidak disentuh â€” tidak ada pemilih untuk dikendalikan.

### Kendali PC lokal, per anggota, tanpa relay

- Anggota bisa bekerja langsung di PC Anda: PowerShell, membaca dan menulis file, screenshot, membuka aplikasi, klik, ketik, dialog file, Docker, dan tes localhost.
- Izin per anggota: **satu folder proyek**, **penuh**, atau **chat saja**. Default aman adalah satu folder dengan file sensitif (`.env`, kunci SSH, kredensial) terblokir. Anggota yang mencoba menulis di luar folder izin ditolak dan dicatat.
- Semuanya berjalan lokal. Tidak ada server relay dan tidak ada kode pairing: pasang SYNERA di sebuah PC dan tim bekerja di PC itu.
- SYNERA mengenali folder proyek yang Anda pilih untuk tiap DM atau grup dan menjawab pertanyaan folder sendiri dengan jujur, bukan membiarkan anggota menebak dari ingatan lama.

### Browser yang terlihat dan bisa dikendalikan anggota

- SYNERA menyediakan browser sendiri yang dikendalikan anggota secara live. Perintah seperti "buka browser, masuk ke situs ini, dan kabari kalau perlu login" menampilkan **satu kartu Browser** di chat â€” status **Mengerjakan**, pratinjau hidup, **Buka tab** â€” dan jendelanya tetap tersembunyi sampai Anda klik Buka tab. Kartu yang sama berubah di tempat dari menyiapkan sampai status akhir.
- Anggota benar-benar mengendalikannya langkah demi langkah, terlihat di pratinjau: alamat diketik, situs dibuka, tautan diklik, kolom pencarian diklik lalu pencariannya diketik, formulir diisi, file diunggah. Mereka bekerja sampai tujuan perintah tercapai â€” **Selesai** hanya sesudah itu, bukan hanya karena halaman pertama terbuka.
- Mentok login, kata sandi, kode OTP, captcha, atau persetujuan yang hanya Anda bisa beri, kartu menampilkan **Menunggu bantuan** dan anggota mengabari natural dengan kata-katanya sendiri sesuai halaman yang tampil. Anda klik Buka tab dan memasukkan sendiri â€” anggota tidak pernah memegang password atau kode Anda â€” lalu kembalikan ke anggota dan mereka lanjut sampai tuntas.
- **Ambil alih** kapan pun dengan **Buka tab**: anggota berhenti mengendalikan dan kartu menampilkan "Diambil alih pemilik". Tekan **Kembalikan ke anggota** dan mereka lanjut dari posisi halaman terakhir.

### Project intelligence dan quality gates (opsional)

- Untuk checkout Git bersih yang terpasang, SYNERA bisa membagikan dokumen proyek ter-commit Anda (README, roadmap, blueprint, arsitektur, kebijakan kualitas) ke tim dengan izin eksplisit, membekukannya selama pekerjaan berjalan, dan bekerja di file paralel terisolasi dengan peninjau terpisah. Lihat [docs/PROJECT-INTELLIGENCE.md](docs/PROJECT-INTELLIGENCE.md).
- Kebijakan `synera-quality.json` ter-commit bisa mewajibkan assertions, tes Node pemilik, build Node terdeklarasi, pemeriksaan pratinjau Chromium statis ukuran mobile dan desktop, serta pemindaian rahasia â€” semuanya diperiksa pada revisi terintegrasi yang persis sebelum branch review lokal diterbitkan untuk persetujuan Anda. Tanpa push, merge, atau deploy otomatis. Lihat [docs/QUALITY-GATES-V2.md](docs/QUALITY-GATES-V2.md).
- Alur produksi opsional menjalankan tes/build pemilik di image Docker lokal yang dipin (tanpa jaringan, non-root, read-only) dengan pemeriksaan interaksi web deklaratif dan lima atestasi review pemilik sebelum publikasi lokal, dengan rollback eksplisit. Lihat [docs/PRODUCTION-WORKFLOW.md](docs/PRODUCTION-WORKFLOW.md). Gate ini adalah bukti, bukan sertifikasi menyeluruh â€” dokumennya menyebut batasannya terus terang.

### Kenyamanan dan update

- **Tema gelap dan terang**, serta antarmuka **Bahasa Indonesia / Inggris** â€” menu, panel, notifikasi, dan baris status hidup mengikuti pilihan Anda. Balasan anggota mengikuti bahasa yang Anda tulis.
- Ringkasan, Percakapan, Anggota, Proyek, Design Studio, Skill, Aktivitas, dan Setelan dalam satu jendela. Mesinnya bekerja di belakang layar dan Aktivitas menyimpan buktinya.
- **Update dalam aplikasi:** lencana pada lonceng menunjukkan versi baru tersedia; update terpasang diam-diam, aplikasi mulai ulang, dan data Anda tetap utuh. Versi yang tampil di aplikasi selalu sama dengan rilis asalnya.

## Yang berubah sejak 1.0.1 (v1.0.2-v1.0.9)

- **Performa:** perbaikan melawan lag / "Not Responding" selama pekerjaan tim panjang, dengan kesehatan antrean dan engine tetap terlihat di Aktivitas.
- **Skill dan peran:** mode skill Otomatis / Manual / Hybrid (default) / Nonaktif, skill kustom, dan peran kustom; pencocokan dicatat sehingga tugas menunjukkan aturan skill mana yang dipakai.
- **Ganti provider:** ganti provider atau akun anggota tanpa menghapus anggota, nama, peran, dan tempatnya di tim tetap.
- **Tugas file ringkas:** bila akun provider hanya menerima pesan pendek, tugas baca dan tulis jatuh ke prompt ringkas; teks tugas penuh diverifikasi di composer sebelum Send ditekan, dan draf terpotong tidak pernah dikirim.
- **Pemakaian ulang konteks:** konteks proyek yang berulang dipakai ulang alih-alih dikirim ulang penuh tiap giliran.
- **Pemulihan Design Studio:** giliran desain yang terputus bisa pulih, dan pekerjaan lanjutan terikat ke artboard yang sudah ada alih-alih membuat duplikat.
- **Gerbang Master:** penanganan receipt persetujuan orkestrator diperbaiki sehingga keputusan gerbang yang selesai tercatat dan dijalankan.
- **Pekerjaan live terpadu:** satu pekerjaan tim penuh dijalankan live sampai selesai di PC pemilik dengan build produksi 1.0.9.
## Memulai

1. Unduh `SYNERA_1.0.9_x64-setup.exe` dari [Releases](https://github.com/anggaset1705/synera/releases/latest) lalu pasang. Windows mungkin memberi peringatan karena installer belum ditandatangani; cocokkan unduhan dengan aset rilis resmi. SHA-256 installer resmi: `550c19a27e408912f778951550e38be599cdca0b69d673dc292d3c48a588d5ff` (30.530.009 byte).
2. Buka SYNERA dan tambahkan anggota pertama: pilih layanan (Muse, ChatGPT, Gemini, atau Claude), beri nama dan peran, lalu login manual di jendela yang terbuka.
3. Tambahkan anggota lain campuran apa pun, lalu buat grup Anda sendiri dan pilih isinya.
4. Pilih folder proyek untuk grup atau DM, atur izin PC tiap anggota (mulai dari satu folder), dan beri tim tugas â€” atau sekadar ngobrol.

## Cara kerja tugas tim

1. Anda menjelaskan pekerjaan di grup, menyebut anggota atau peran.
2. Anggota memulai bagiannya masing-masing secara paralel, di area sendiri-sendiri agar file tidak bentrok. Bagian yang benar-benar bergantung hasil anggota lain menunggu; sisanya terus bergerak.
3. Bagian selesai diserahterimakan dengan mention (`` `@nama` ``). Integrator menggabungkan, mengetes di localhost, dan QA memeriksa hasilnya; yang salah kembali ke pemiliknya.
4. SYNERA memverifikasi bukti, pengawas mengulang yang macet, dan laporan akhir terverifikasi mendarat di chat sesudah semuanya lulus.

## Batasan jujur

- **Windows saja** untuk saat ini (Tauri + WebView2). Belum ada installer macOS atau Linux.
- **Installer belum ditandatangani kode.** SmartScreen Windows mungkin memberi peringatan; verifikasi unduhan terhadap aset rilis resmi dan digest SHA-256-nya.
- **Anggota ChatGPT dan Claude belum terbukti live oleh pemilik**, yang sehari-hari menjalankan akun Muse dan Gemini. Adapter-nya ada dan tercakup tes otomatis, tetapi anggap perilaku ChatGPT/Claude belum sekuat buktinya dan laporkan yang Anda lihat.
- Dari issue #1: kirim normal di **antarmuka Gemini berbahasa Jerman** dikonfirmasi berfungsi oleh pelapor, dan di 1.0.1 membaca file lokal jalan sementara tugas tulis kecil masih terhalang sebelum Send. 1.0.9 membawa jalur baca/tulis ringkas, pengisian composer bertahap dengan verifikasi, dan pemakaian ulang konteks, teruji lokal - sampai pelapor tes ulang rilis ini di VM Windows UI Jerman mereka, issue #1 **tidak** diklaim beres.
- Uji soak 24 jam build produksi 1.0.9 dimulai 2027-01-01 16:57 WIB dan masih berjalan saat rilis ini disiapkan; selesai paling cepat 2027-01-02 16:57 WIB. Hasilnya akan dilaporkan jujur bila ada yang gagal.
- Anda login ke tiap layanan sendiri. SYNERA tidak membobol login, kuota, atau batas layanan â€” akun kehabisan kuota dilaporkan apa adanya dan baris status anggota itu hilang, bukan menggantung.
- Anggota mengendalikan chat web layanan, jadi perubahan antarmuka layanan bisa mematahkan alur sampai SYNERA diperbarui.
- Kendali PC itu kuat. Pertahankan izin satu folder kecuali Anda percaya anggota dengan lebih dari itu, dan tinjau Aktivitas untuk melihat yang dikerjakan.
- 21 skill bawaan hanya ada di installer resmi dan tidak ada di repo ini; build dari source publik mulai tanpa skill bawaan (Anda bisa memasang sendiri).

## Build dan kontribusi

Lihat [DEVELOPMENT.md](DEVELOPMENT.md) untuk membangun dari source dan [CONTRIBUTING.md](CONTRIBUTING.md) untuk berkontribusi. SYNERA berlisensi MIT; lihat [LICENSE](LICENSE).

Catatan rilis versi ini: [docs/release-notes-v1.0.9.md](docs/release-notes-v1.0.9.md). Sebelumnya: [docs/release-notes-v1.0.1.md](docs/release-notes-v1.0.1.md).
