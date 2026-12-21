# Berkontribusi ke SYNERA

[English](CONTRIBUTING.en.md)

Terima kasih telah membantu. Mulai dengan issue yang menjelaskan masalah, versi Windows, layanan AI, langkah reproduksi, hasil yang diharapkan, dan hasil yang terjadi. Hapus semua token, cookie, alamat email, chat pribadi, dan jalur folder sensitif dari log serta screenshot.

Untuk perubahan kode:
1. Buat branch dari main dan pertahankan perubahan fokus pada satu masalah.
2. Jalankan pemeriksaan yang relevan. Contoh: node src-tauri/runtime/qa-rpc.js; node src-tauri/runtime/gateway/group-broadcast-test.js; cargo test --locked pada src-tauri/muse-agent-engine; cargo check --locked pada src-tauri.
3. Jelaskan apa yang berubah, mengapa, cara mengujinya, dan batas pengujian pada pull request.
4. Jangan commit installer, binary runtime, direktori target, profil WebView2, AppData, atau kredensial.

Perubahan pada adapter layanan web mungkin rusak saat UI penyedia berubah. Sertakan reproduksi dan tes yang sesuai. Untuk perubahan akses terminal, file, dan Git, jelaskan cakupan izin dan dampaknya.
