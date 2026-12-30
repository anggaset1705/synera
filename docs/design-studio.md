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

## Agent melihat hasil desainnya (0.18.0)

- Setelah menggambar, agent menerima gambar artboard yang sebenarnya, lalu
  memperbaiki yang terlihat salah. Master juga menilai gambarnya sebelum
  menyetujui, paling banyak dua putaran perbaikan.
- Setiap gambar punya kode acak di pita gelap paling atas. Kode itu hanya ada
  di gambar, jadi agent yang tidak membuka gambarnya ketahuan dan penilaiannya
  tidak dipakai. Artboard yang gambarnya kosong tidak pernah disetujui.
- Hasilnya ada di tab **Periksa > Penilaian gambar**: gambar yang dinilai,
  temuan yang bisa diklik untuk menandai areanya di kanvas, dan tombol untuk
  menjadikannya tugas perbaikan. Pemilik juga bisa meminta satu anggota
  menilai artboard terpilih; permintaan itu tidak mengubah desain.
- Gambar diunggah ke akun layanan agent yang menilai. Bisa dimatikan di
  **Setelan > Otomatisasi > Agent melihat gambar desain**.
- Bila gambar gagal diunggah, pekerjaan tetap jalan dengan pemeriksaan data
  dan SYNERA mengatakannya terus terang.

## Desain dan kode tetap sama (0.19.0)

- Tab **Kode** menghubungkan satu artboard dengan satu halaman HTML dan CSS di
  folder proyek: dibuat dari desain, dihubungkan ke halaman yang sudah ada,
  atau sebaliknya, halaman yang ada dijadikan artboard yang bisa diedit.
- Elemen dan tag dicocokkan lewat atribut `data-synera-id`. Agent menerima
  daftar hubungan itu, baik saat mendesain maupun saat menulis kode, jadi
  pekerjaan bisa berpindah antara chat, Studio, dan kode.
- SYNERA mengingat isi terakhir yang sama. Perubahan di satu sisi diteruskan ke
  sisi lain. Yang berubah di dua tempat atau dihapus di satu sisi menunggu
  pilihan pemilik. Tidak ada yang ditulis kalau desain, halaman, atau CSS-nya
  bergeser saat sedang dibandingkan.
- Lima sinkron terakhir bisa dibatalkan selama hasilnya belum diubah lagi.
- Kalimat seperti "samakan kode dengan desain" atau "cek apakah desain dan kode
  sama" di chat dijalankan langsung oleh SYNERA, tanpa memakai kuota agent.
- **Bandingkan gambarnya** mengambil foto desain dan foto halaman jadinya, lalu
  menunjukkan berapa persen yang berbeda. Satu anggota bisa diminta menilainya.

Yang belum bisa: halaman yang isinya digambar JavaScript (React, Vue) ditolak
dan dikerjakan agent; halaman buatan SYNERA berukuran tetap, belum menyesuaikan
layar; pada halaman yang susunannya mengalir, posisi tidak disamakan; kalimat
yang terpotong beberapa tag diubah lewat agent.

## Batasan jujur

- Kualitas desain bergantung model AI masing-masing anggota.
- Anggota yang kuotanya habis dilaporkan terhalang; anggota lain tetap jalan.
- Ekspor PNG dihasilkan dari render artboard di aplikasi; kode frontend
  adalah hasil utama design-to-code, bukan screenshot.
