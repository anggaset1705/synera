# SYNERA Design Studio

Design Studio adalah editor desain infinite canvas di dalam SYNERA. Anggota AI
(Muse, ChatGPT, Gemini, Claude) yang sudah login di SYNERA mendesain bersama
di kanvas yang sama lewat Canvas Tool API internal — tanpa API key tambahan,
tanpa berebut mouse Windows.

## Cara pakai

1. Buka menu **Design Studio**. Kanvas kosong bila belum ada garapan.
2. Buat artboard (Desktop/Tablet/Mobile) atau beri instruksi di chat grup,
   misalnya: "Tim, buat ekosistem aplikasi: Roland landing, SOUKLE dashboard,
   Baskara mobile, Aldo design system dan review."
3. Anggota bekerja paralel per artboard; kursor, warna, dan aktivitas tiap
   anggota terlihat di kanvas. Pemilik bisa ikut mengedit, menjeda, atau
   mengambil alih kapan pun.
4. Pilih elemen untuk mengubah posisi, ukuran, tipografi, warna, radius,
   bayangan, layout, dan target prototype di panel kanan.
5. **Export** menghasilkan kode nyata (HTML/CSS/JS, React TSX, Tailwind,
   SVG, PNG, design tokens JSON) ke folder proyek `design-export/`, lalu
   preview localhost dibuka untuk verifikasi visual.

## Arsitektur

- `src-tauri/runtime/gateway/design-canvas.js` — mesin kanvas: state JSON
  lokal atomik, validasi operasi, identitas anggota, riwayat perubahan,
  kunci konflik per elemen, design tokens bersama, ekspor kode.
- Alat anggota `design_*` masuk protokol tool yang sama dengan alat file dan
  Browser SYNERA (`workspace.js`), jadi semua provider memakai fungsi yang
  sama lewat akun yang sudah terhubung.
- `renderer/design-studio.js` + `.css` — editor: infinite canvas pan/zoom,
  panel halaman/lapisan/komponen/aset, toolbar, panel properti, minimap,
  kursor anggota hidup, mode prototype.
- Berjalan lokal tanpa server eksternal. Data desain tersimpan di folder data
  SYNERA di PC pengguna dan tetap ada sesudah aplikasi ditutup/dibuka.

## Batasan jujur

- Kualitas desain bergantung model AI masing-masing anggota.
- Anggota yang kuotanya habis dilaporkan terhalang; anggota lain tetap jalan.
- Ekspor PNG dihasilkan dari render artboard di aplikasi; kode frontend
  adalah hasil utama design-to-code, bukan screenshot.
