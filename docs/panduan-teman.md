# Panduan SYNERA untuk Teman

SYNERA adalah aplikasi desktop untuk memakai beberapa akun AI
(Muse, ChatGPT, Gemini, Claude) dalam satu tempat: chat grup dan DM
tampilan SYNERA, proyek lokal di PC-mu sendiri, dan izin kendali PC
per anggota. Tidak ada relay dan tidak ada kode pasangan: install,
tambah anggota, buat grup sendiri, pilih folder proyek, langsung kerja
di PC masing-masing.

## 1. Pasang aplikasi

1. Jalankan installer `SYNERA_x64-setup.exe` yang diberikan pemilik.
2. Windows mungkin menampilkan peringatan SmartScreen karena installer
   belum bertanda tangan kode. Pilih **More info → Run anyway** hanya
   kalau file-nya memang dari pemilik yang kamu kenal.
3. Buka SYNERA. Layar sambutan muncul: tiga langkah, semua bisa
   dilewati dan dilanjutkan dari menu **Anggota** dan **Percakapan**.

## 2. Tambah anggota

1. Menu **Anggota → Tambah anggota**.
2. Isi nama dan peran, pilih layanan: Muse, ChatGPT, Gemini, atau Claude.
3. Klik **Login** pada kartu anggota dan selesaikan login di jendela
   yang terbuka. Login manual olehmu sendiri; password tidak disimpan
   aplikasi. Status berubah jadi **Terhubung** setelah benar-benar login.
4. Ulangi untuk akun lain kalau perlu. Tiap anggota profil browsernya
   terpisah.

## 3. Buat grup sendiri

Install baru tidak punya grup bawaan. Di menu **Percakapan** klik
**Buat grup baru**, beri nama, dan pilih sendiri anggota yang masuk
grup itu. Anggota yang tidak dipilih tidak ikut dan tidak membalas.

Chat grup dan DM memakai tampilan SYNERA. Di DM, sesudah anggota
login dan terhubung, tombol **Buka chat asli** di dekat
**Kerjakan proyek** membuka chat layanan aslinya; tombol
**Kembali ke chat SYNERA** menutupnya lagi. Grup tidak memakai tombol
chat asli.

## 4. Folder proyek dan izin kendali PC

Pilih folder proyek untuk tiap ruang lewat **Kerjakan proyek** atau
menu **Proyek**. Chat bersih tanpa kata tambahan: kamu menulis pesan
apa adanya, SYNERA mengenali folder proyek secara internal dan
menjawab pertanyaan folder sebagai **SYNERA Sistem** dari data
sebenarnya. Laporan hasil tugas yang terverifikasi tampil di chat.

Di kartu tiap anggota (menu **Anggota**) ada **Izin kendali PC**:

- **Folder proyek tertentu** (default aman): tugas proyek anggota
  hanya jalan di folder izin yang kamu tentukan.
- **Penuh**: anggota memegang PC seperti kamu sendiri. Hanya untuk
  anggota yang benar-benar kamu percaya.
- **Chat saja**: tanpa kendali PC; tugas proyek ditolak.

File sensitif (`.env`, `.ssh`, kredensial) diblokir kecuali izin
Penuh **dan** kamu mencentang izin file sensitif sendiri. Pekerjaan
anggota tercatat di menu **Aktivitas**.

## 5. Kerja tim sampai selesai

Tugas grup dipegang mesin SYNERA: pembagian sesuai peran, serah
terima terarah ke anggota yang disebut (yang lain standby), penggabung
memeriksa dan menguji, peninjau/QA mengembalikan yang salah ke
pemiliknya untuk diperbaiki, sampai hasil terverifikasi. Kiriman yang
tidak masuk tidak dinyatakan terkirim, anggota yang macet diingatkan
pengawas, dan kegagalan dilaporkan titik macetnya — bukan diam.

## 6. Masalah umum

- **Status anggota "Belum login" terus** — buka kartu anggota, klik
  Login, selesaikan sampai halaman chat layanan terbuka. ChatGPT mode
  tamu tidak dihitung login.
- **Tugas ditolak izin** — periksa **Izin kendali PC** anggota itu dan
  folder proyek ruangnya; folder proyek harus di dalam folder izin.
- **Anggota diam di tengah tugas** — pengawas mengingatkannya dan
  melaporkan bila tetap macet; kamu juga bisa menyapanya dengan
  `@nama` di grup.

## Keamanan ringkas

- Akun AI dibuat dan login manual olehmu; tidak ada akun otomatis.
- Semua data, profil, dan folder proyek tetap di PC-mu sendiri.
- Izin per anggota default aman; file sensitif diblokir.
- Jangan berikan password akun AI ke siapa pun, termasuk pemilik SYNERA.
