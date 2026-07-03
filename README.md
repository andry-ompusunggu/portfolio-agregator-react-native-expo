# Portfolio Aggregator — React Native Expo

Aplikasi mobile untuk **menggabungkan dan memantau portofolio saham** dari berbagai broker (Indonesia & global) dalam satu tampilan. Mendukung data real-time dari Yahoo Finance, tracking unrealized & realized P&L, serta analisis sektor dan wealth growth.

> Dibangun dengan **Expo (React Native)** — berjalan di Android, iOS, dan Web.
> Dioptimalkan untuk **performa jangka panjang**: memory-efficient, auto-compression, render minimal.

---

## ✨ Fitur Utama

| Fitur | Deskripsi |
|-------|-----------|
| **Multi-Broker** | Gabung portofolio dari Stockbit, Ajaib, GoTrade, dll |
| **Multi-Valas** | Dukung IDR dan USD dalam satu dashboard |
| **Harga Live** | Harga saham real-time dari Yahoo Finance API (dengan retry otomatis) |
| **Unrealized P&L** | Laba/rugi yang belum direalisasi per aset & total |
| **Realized P&L** | Catat transaksi jual dan lihat laba/rugi terealisasi |
| **Search Saham** | Cari saham Indonesia & global by name atau kode |
| **Wealth Analytics** | Grafik pertumbuhan kekayaan dengan filter 1M/3M/1Y/3Y/5Y/ALL |
| **Alokasi Sektor** | Pie chart sektor + breakdown detail dengan progress bar |
| **Skenario & Catatan** | Catat target jual, area support, alasan hold per aset |
| **Dark Mode** | Otomatis mengikuti tema sistem (light/dark) |
| **Privasi** | Sembunyikan saldo dengan satu tap (eye toggle) |
| **Persistensi** | Semua data tersimpan lokal di AsyncStorage |
| **Export CSV** | Export data portfolio untuk dianalisa di Excel/Google Sheets |

---

## ⚡ Optimasi Performa

Aplikasi dirancang untuk kinerja jangka panjang di perangkat dengan RAM terbatas:

| Optimasi | Detail |
|----------|--------|
| **History Compression** | Riwayat wealth otomatis diprune: daily (90 hari) → weekly (1 tahun) → monthly (>1 tahun). Tidak ada data yang hilang, ukuran tetap ringan. |
| **Memoization** | Semua derived data (chart, filter, label) dihitung ulang hanya saat dependency berubah — tidak sia-siakan CPU. |
| **Intra-session Price Cache** | Harga live di-cache 5 menit dalam session. Pull-to-refresh tidak perlu re-fetch semua data. |
| **Parallel Fetch** | Semua fetch harga saham berjalan paralel dengan Promise.all — tidak sequential. |
| **Minimal Re-render** | Stateless calculations dipindah ke useMemo, fungsi callback distabilkan dengan useCallback. |

---

## 📱 Screens

| Screen | File | Fungsi |
|--------|------|--------|
| **Home** | `app/index.tsx` | Dashboard utama: net worth, grafik sektor, daftar aset, wealth analytics |
| **Manage** | `app/manage.tsx` | Kelola aset: tambah/edit/hapus holding, edit cash, jual saham, export CSV |

---

## 🚀 Cara Menjalankan

### 1. Prasyarat

- Node.js >= 18
- Expo Go (di HP) atau emulator (Android Studio / Xcode)

### 2. Install & Jalankan

```bash
# Install dependencies
npm install

# Start aplikasi
npx expo start
```

Scan QR code dengan **Expo Go** (Android/iOS) atau tekan:
- `a` → Android emulator
- `i` → iOS simulator
- `w` → Web browser

### 3. Input Data Pertama Kali

1. Buka tab **Manage** (icon wallet di nav bawah)
2. Tap **TAMBAH AKUN BROKER** untuk setiap broker
3. Tap **TAMBAH ASET** di akun broker
4. **Cari saham** — ketik nama perusahaan atau kode (misal: "Bank", "BBCA", "Apple")
5. Tap hasil search → simbol terisi otomatis
6. Isi **Quantity (lot)** dan **Avg Cost**
7. Tap **SIMPAN**
8. Edit **cash balance** tiap broker jika perlu (tap **Cash**)
9. Kembali ke Home untuk lihat hasil

---

## 📂 Struktur Project

```
portfolio-aggregator/
├── app/                      # Expo Router pages
│   ├── _layout.tsx           # Root layout (Stack navigator)
│   ├── index.tsx             # Home screen — portfolio dashboard
│   └── manage.tsx            # Manage screen — CRUD aset + jual + export
├── hooks/
│   └── usePortfolioAggregator.ts  # Hook utama: fetch, agregasi, P&L, compression
├── types/
│   └── portfolio.ts          # TypeScript interfaces
├── data/
│   └── portfolio.json        # Template data (kosong — isi sendiri)
├── constants/
│   └── theme.ts              # Warna & font theme
├── package.json
├── tsconfig.json
├── app.json                  # Expo config
└── ARCHITECTURE.md           # Dokumentasi arsitektur detail
```

---

## 🧠 Business Logic Ringkas

| Konsep | Cara Kerja |
|--------|------------|
| **Saham ID** | Quantity dalam **lot** (1 lot = 100 lembar). Harga dalam IDR. |
| **Saham US** | Quantity dalam **unit** (bisa pecahan). Harga dalam USD. |
| **Cost Basis** | Untuk saham USD, kurs saat beli di-capture → fixed IDR cost. P&L tidak fluktuatif karena kurs. |
| **Realized P&L** | Saat jual: holding dikurangi, cash ditambah, trade tercatat. |
| **Harga Live** | Yahoo Finance API (query1) — retry 3x + timeout 10s per symbol, parallel fetch. |
| **Wealth History** | Snapshot total net worth tiap hari, auto-compression agar data tetap ringan. |
| **Export** | CSV bisa di-share ke Excel / Google Sheets untuk analisis lanjutan. |

---

## 🔒 Privasi & Keamanan

- **`data/portfolio.json`** berisi template **kosong** — tidak ada data pribadi
- Semua data pengguna tersimpan **lokal** di AsyncStorage HP
- **Tidak ada data yang dikirim** ke server eksternal (selain fetch harga pasar dari Yahoo Finance)
- **Siap untuk public GitHub** — tidak ada API key, token, atau credentials

---

## 🛠 Tech Stack

| Teknologi | Versi | Fungsi |
|-----------|-------|--------|
| [Expo](https://expo.dev) | ~54 | Framework React Native |
| [Expo Router](https://docs.expo.dev/router/introduction/) | ~6 | File-based routing |
| [React Native](https://reactnative.dev) | 0.81 | Mobile framework |
| [TypeScript](https://www.typescriptlang.org) | ~5.9 | Type safety |
| [AsyncStorage](https://docs.expo.dev/versions/latest/sdk/async-storage/) | ~2 | Persistensi data lokal |
| [react-native-chart-kit](https://github.com/indiespirit/react-native-chart-kit) | ^6 | Grafik pie & line |
| [Yahoo Finance API](https://finance.yahoo.com) | — | Harga saham live (unofficial) |
| [@expo/vector-icons](https://icons.expo.fyi) | ^15 | Ikon (Ionicons) |

---

## 🌐 API Dependencies

Aplikasi menggunakan **Yahoo Finance API** (unofficial) untuk:

1. **Harga saham live**: `query1.finance.yahoo.com/v8/finance/chart/{symbol}`
2. **Search saham**: `query2.finance.yahoo.com/v1/finance/search?q={query}`
3. **Kurs USD/IDR**: `USDIDR=X`

Semua endpoint menggunakan `User-Agent: Mozilla/5.0` header. Retry 3x dengan exponential backoff jika gagal.

---

## 📄 Lisensi

Private project — all rights reserved.

---

## 📬 Kontak

Dibuat dengan ❤️ untuk kebutuhan investasi pribadi.
