# 9Router PyForge

Fork pribadi dari [9Router](https://github.com/decolua/9router) — gateway AI OpenAI-compatible: satu endpoint untuk banyak provider, dengan fallback otomatis.

Kredit dan lisensi: 9Router © 2024-2026 decolua and contributors, MIT. Teks lisensi lengkap ada di [LICENSE](LICENSE) dan tetap berlaku untuk seluruh kode di repo ini.

## Bedanya dengan upstream

| | Upstream | Repo ini |
|---|---|---|
| Image | `decolua/9router` | `ghcr.io/pyforgedev/9router-py` (arm64) |
| Build | release mereka | GitHub Actions, native `ubuntu-24.04-arm` |
| Patch | — | commit di source, dikunci unit test (`tests/unit/fork-patches.test.js`) |
| Notifikasi update | npm `9router` | dua kanal: build fork + rilis upstream |

## Menjalankan

```yaml
services:
  router:
    image: ghcr.io/pyforgedev/9router-py:latest
    ports:
      - "20128:20128"
    volumes:
      - ./data:/app/data
    environment:
      # Kiro/IdC menolak handshake X25519-only; kurva yang lebih luas dipakai
      # sebagai default di image ini, dan bisa ditimpa di sini.
      NINEROUTER_TLS_ECDH_CURVE: X25519:prime256v1:secp384r1
    restart: unless-stopped
```

Data (SQLite, `jwt-secret`, katalog model) ada di `./data`. Image publik — `docker pull` tidak butuh kredensial.

## Update

- **Build fork**: tag `v<upstream>-py.N` (mis. `v0.5.124-py.1`) memicu build image. `/api/version` memberi tahu kalau build lebih baru tersedia; sidebar menampilkan perintah deploy-nya.
- **Upstream**: rilis baru upstream muncul sebagai baris terpisah di sidebar, bukan sebagai tombol update. Alurnya merge manual — lihat di bawah.

## Branch

| Branch | Isi |
|---|---|
| `master` | kode yang dipakai build (default) |
| `upstream-master` | mirror `decolua/9router`, hanya fast-forward |

Sync upstream:

```bash
git fetch upstream --tags
git checkout upstream-master && git merge --ff-only upstream/master && git push
git checkout master && git merge upstream-master
```

Merge, jangan rebase. Setiap patch lokal punya test pengunci — kalau merge membuat patch tidak berlaku, test merah.

## Struktur

```
open-sse/    inti routing, translator antar-format, adapter provider
src/app/     Next.js: dashboard, API routes (/v1/*, /api/*)
tests/       vitest; unit test tidak butuh network
.github/     build.yml (image + smoke), test.yml (unit)
```

## Lisensi

MIT — lihat [LICENSE](LICENSE). Dokumen upstream lain (`i18n/`, `gitbook/`, `README.zh-CN.md`) sengaja dibiarkan apa adanya agar merge dari upstream tetap bersih; isinya menjelaskan proyek asal, bukan fork ini.
