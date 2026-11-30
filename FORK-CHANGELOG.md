# 9Router.py — fork changelog

Perubahan khusus fork ini. Catatan rilis upstream ada di bagian bawah dialog,
diambil dari `CHANGELOG.md` repo asal (`decolua/9router`).

## Belum dirilis

### Providers

- Provider bisa **di-pin**: kartu yang di-pin dipindahkan ke blok **Pinned
  Providers** (urutan mengikuti urutan pin), dikeluarkan dari seksi asalnya
  supaya tidak tampil dobel.
- Provider bisa **di-hide**: kartu hilang dari daftar, bisa dimunculkan lagi
  lewat tombol *Show hidden* di kanan atas.
- Pin/hide disimpan di server (`GET/PUT /api/providers/prefs`) sehingga bertahan
  setelah refresh, dan menempel pada instalasi ini, bukan pada browser.
- Grid provider 3 kolom di layar lebar supaya nama provider tidak terpotong;
  baris status dan kolom kontrol kini sejajar antar kartu.
- Provider custom menyimpan **model id** yang dipakai saat dibuat, lalu
  mengisinya otomatis sebagai *default model* ketika menambah akun/API key
  berikutnya.
- Tombol *Add OpenAI Compatible* dan *Add Anthropic Compatible* disamakan
  gayanya dan memakai ikon merek masing-masing.

### Shell

- Nama tampilan menjadi **9Router.py** (id, cookie, env prefix dan User-Agent
  yang dilihat provider tidak berubah).
- Tombol *Donate* di header dihapus.
- Item *Theme* di menu dihapus — toggle terang/gelap di header tetap ada.
- Dialog *Change Log* membaca changelog fork ini lebih dulu, lalu catatan
  upstream.

### Alat pengembangan

- `scripts/dev-preview.sh` — menjalankan build produksi di port terpisah dengan
  `DATA_DIR` sendiri dan cloudflared quick tunnel untuk melihat UI sebelum
  membuat tag. Refresh token dimatikan agar salinan data produksi tidak
  memutar token asli.

## v0.5.123-py.3 (2026-11-30)

- Embeddings: kirim ulang vendor NVIDIA pada id model sebelum request
  (menyelaraskan dengan perilaku produksi sebelumnya).
- TTS OpenRouter: daftarkan model gratis (`fish-audio/s2.1-pro-free:free`,
  `heygen/heygen-voice-1-turbo:free`) dan arahkan ke `/v1/audio/speech`.

## v0.5.123-py.2 (2026-11-30)

- TTS OpenRouter: registry memuat model gratis, tidak hanya model berbayar.

## v0.5.123-py.1 (2026-11-30)

Rilis fork pertama:

- Patch lokal dipindahkan dari bind-mount chunk minified ke source, dikunci
  dengan unit test: caps `hy4-flash*`, embeddings (`truncate`, `modality`),
  TTS OpenRouter.
- `package-lock.json` di-track dan build memakai `npm ci` (reproducible).
- CI: test di `master`, image dibangun saat tag `v*-py.*`; 21 test upstream yang
  gagal di runner bersih dikarantina di `tests/vitest.ci.config.js`.
- Update checker memisahkan kanal fork dan upstream.