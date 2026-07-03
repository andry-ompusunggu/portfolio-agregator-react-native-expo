# 🏗 Architecture Documentation

Dokumen ini menjelaskan arsitektur **Portfolio Aggregator** — aplikasi React Native (Expo) untuk menggabungkan dan memantau portofolio saham dari berbagai broker.

> **Last updated**: July 2, 2026
> **Optimized for**: Infinix Note 50 Pro (8GB RAM) — lightweight, fast, long-term sustainable.

---

## 📐 Arsitektur Umum

```
┌─────────────────────────────────────────────────────┐
│                    User Interface                    │
│  ┌───────────────────┐  ┌─────────────────────────┐ │
│  │   Home Screen      │  │   Manage Screen         │ │
│  │   (index.tsx)      │  │   (manage.tsx)          │ │
│  │   ┌─────────────┐  │  │   ┌─────────────────┐  │ │
│  │   │ useMemo     │  │  │   │ CSV Export      │  │ │
│  │   │ useCallback │  │  │   │ CRUD Aset       │  │ │
│  │   └─────────────┘  │  │   │ Realized P&L    │  │ │
│  └────────┬──────────┘  │   │ Sell Modal      │  │ │
│           │             │   └─────────────────┘  │ │
│           └────────┬────────────────┘            │
│                    │                             │
│                    ▼                             │
│  ┌──────────────────────────────────────────────┐│
│  │         usePortfolioAggregator Hook           ││
│  │  - Fetch harga live (Yahoo Finance)           ││
│  │  - Agregasi multi-broker                      ││
│  │  - Hitung P&L (unrealized + realized)         ││
│  │  - Wealth history + auto-compression          ││
│  │  - Intra-session price cache (5 menit)        ││
│  └───────────────────┬──────────────────────────┘│
│                      │                           │
│                      ▼                           │
│  ┌──────────────────────────────────────────────┐│
│  │            AsyncStorage (lokal)               ││
│  │  portfolio_data | scenarios | history         ││
│  │  realized_trades | stock_meta                 ││
│  └──────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────┘
```

### Alur Data Utama

```
User Input (Manage)
  │
  ├─► savePortfolio() ──► AsyncStorage ──► fetchAndAggregate()
  │                                                │
  │              ┌─────────────────────────────────┘
  │              ▼
  │     Yahoo Finance API (harga live) — parallel fetch
  │         ├─ chart/{symbol}  → harga saham
  │         ├─ USDIDR=X        → kurs USD/IDR
  │         └─ search?q=       → cari saham
  │              │
  │              ▼
  │     Hitung PortfolioReport
  │         ├─ totalCashIDR
  │         ├─ totalInvestedIDR (fixed cost basis)
  │         ├─ currentAssetIDR (market value)
  │         ├─ profitLoss (current - invested)
  │         ├─ sectorAllocations
  │         └─ group by asset
  │              │
  │     ┌────────┴────────┐
  │     ▼                 ▼
  │  Update Screen    Auto-compress
  │  (Home)           history → AsyncStorage
  │
  └─► recordSell() ──► kurangi holding
                        └─► tambah cash
                        └─► simpan RealizedTrade
                        └─► savePortfolio → fetchAndAggregate
```

---

## ⚡ Strategi Optimasi Performa

### 1. Memoization (app/index.tsx)

Semua derived data di Home screen dibungkus `useMemo` untuk menghindari komputasi ulang sia-sia:

```typescript
// Hanya dihitung ulang saat history atau timeFilter berubah
const filteredHistory = useMemo(() => {
  // filter history berdasarkan timeFilter
}, [history, timeFilter]);

// Hanya dihitung ulang saat filteredHistory berubah
const chartDataValues = useMemo(() => filteredHistory.map(h => h.value), [filteredHistory]);
const dateLabels = useMemo(() => computeLabels(filteredHistory), [filteredHistory]);

// Fungsi callback distabilkan
const getCompanyName = useCallback((symbol: string) => {
  return stockMeta?.[symbol]?.name || symbol;
}, [stockMeta]);
```

### 2. History Compression (hooks/usePortfolioAggregator.ts)

Riwayat wealth di-compress otomatis setiap kali ada update baru untuk menjaga ukuran data tetap kecil:

| Periode | Frekuensi Sampling | Contoh |
|---------|-------------------|--------|
| 0–90 hari | **Daily** (setiap hari) | Data detail terkini |
| 91–365 hari | **Weekly** (1x per minggu) | History tahun berjalan |
| >365 hari | **Monthly** (1x per bulan) | Arsip jangka panjang |

```typescript
function compressHistory(history): HistoryEntry[] {
  if (history.length <= 100) return history; // skip jika masih kecil

  // daily: d >= 90 hari lalu
  // weekly: d >= 365 hari lalu (1 entry per ISO week)
  // monthly: sisanya (1 entry per bulan)
  return [...daily, ...weekly, ...monthly].sort(byDate);
}
```

Batas `100 entries` sebelum kompresi aktif memastikan data baru tetap lengkap dan halus untuk grafik.

### 3. Intra-session Price Cache

Harga saham dari Yahoo Finance di-cache di `useRef` dengan TTL 5 menit:

```typescript
const priceCacheRef = useRef<Record<string, { price: number; timestamp: number }>>({});
const CACHE_DURATION_MS = 5 * 60 * 1000;

// Pull-to-refresh: hanya fetch ulang symbol yang cache-nya expired
const symbolsToFetch = uniqueSymbols.filter(symbol => {
  const cached = priceCacheRef.current[symbol];
  if (cached && now - cached.timestamp < CACHE_DURATION_MS) {
    livePrices[symbol] = cached.price;
    return false; // skip fetch
  }
  return true;
});
```

### 4. Parallel Fetch

Semua fetch harga berjalan paralel via `Promise.all`:

```typescript
const fetchPromises = symbolsToFetch.map(symbol => fetchPriceWithRetry(symbol));
await Promise.all(fetchPromises);
```

Dengan retry 3x + exponential backoff (1s, 2s, 4s) per symbol.

---

## 📁 Struktur File Detail

```
portfolio-aggregator/
│
├── app/                              # Expo Router pages
│   ├── _layout.tsx                   # Root Stack navigator
│   ├── index.tsx                     # 🏠 Home screen (dengan useMemo optimization)
│   └── manage.tsx                    # ⚙️ Manage + CSV Export
│
├── hooks/
│   └── usePortfolioAggregator.ts     # 🔧 Business logic + compression + cache
│
├── types/
│   └── portfolio.ts                  # 📝 TypeScript interfaces
│
├── data/
│   └── portfolio.json                # 📄 Template data (kosong)
│
├── constants/
│   └── theme.ts                      # 🎨 Warna & font definitions
│
├── README.md                         # 📖 Panduan pengguna
├── ARCHITECTURE.md                   # 📖 Dokumentasi arsitektur (ini)
├── package.json                      # 📦 Dependencies
├── tsconfig.json                     # 🔧 TypeScript config
├── app.json                          # 📱 Expo config
└── eas.json                          # 🚀 EAS Build config
```

---

## 🧩 Type System (`types/portfolio.ts`)

```typescript
interface Holding {
  symbol: string;         // "BBRI.JK" | "AAPL"
  quantity: number;       // ID: lot (×100 lembar), US: unit
  average_cost: number;   // ID: IDR/lembar, US: USD/unit
  averageCostIDR?: number; // Fixed IDR cost basis untuk US stocks
}

interface BrokerData {
  broker_name: string;    // "Stockbit", "Ajaib", dll
  cash_base: number;      // Saldo IDR
  cash_usd: number;       // Saldo USD
  holdings: Holding[];
}

interface PortfolioReport {
  totalCashIDR: number;       // Total cash (IDR + USD×rate)
  totalInvestedIDR: number;   // Total modal (fixed cost basis)
  currentAssetIDR: number;    // Nilai pasar saat ini
  grandTotalIDR: number;      // Cash + Asset
  totalProfitIDR: number;     // Unrealized P&L
  totalProfitPct: number;     // Unrealized P&L %
  annualizedReturn: number | null; // Return tahunan (XIRR)
  assets: Record<string, GroupedAsset>;
  sectorAllocations: SectorAllocation[];
}

interface RealizedTrade {
  id: string;
  symbol: string;
  quantity: number;         // Lot terjual
  sellPrice: number;        // Harga jual per lembar/unit
  buyAvgCost: number;       // Harga beli rata-rata
  totalInvestedIDR: number; // Cost basis dalam IDR
  totalReceivedIDR: number; // Proceeds dalam IDR
  realizedPnLIDR: number;   // Realized P&L dalam IDR
  realizedPnLPct: number;   // Realized P&L %
  sellDate: string;         // "2026-07-01"
  isIDR: boolean;           // true = saham ID, false = USD
}
```

---

## 🔄 State Management

Semua state dikelola oleh satu **custom hook**: `usePortfolioAggregator`. Tidak ada state management library (Redux/Zustand) — aplikasi cukup sederhana untuk React state.

### State Key:

| State | Tipe | Persistensi | Ukuran | Optimasi |
|-------|------|-------------|--------|----------|
| `rawData` | `BrokerData[]` | ✅ AsyncStorage | Kecil (<10KB) | — |
| `report` | `PortfolioReport` | ❌ (dihitung ulang) | — | useMemo di consumer |
| `scenarios` | `Record<string, string>` | ✅ AsyncStorage | Kecil | — |
| `history` | `{date, value}[]` | ✅ AsyncStorage | **Auto-compressed** | Daily → Weekly → Monthly |
| `realizedTrades` | `RealizedTrade[]` | ✅ AsyncStorage | Kecil (<100 entries) | — |
| `stockMeta` | `Record<string, StockMeta>` | ✅ AsyncStorage | Kecil | — |
| `loading` | `boolean` | ❌ | — | — |
| `error` | `string \| null` | ❌ | — | — |

### Estimated Storage Size (setelah 5 tahun penggunaan):

| Data | Tanpa Compression | Dengan Compression |
|------|------------------|-------------------|
| History (5 tahun) | ~1,826 entries (~120KB) | ~200 entries (~15KB) |
| Total persistent | ~150KB | ~45KB |

---

## 🌐 API Integration

### Yahoo Finance Endpoints

| Endpoint | Fungsi | Retry | Timeout | Cache |
|----------|--------|-------|---------|-------|
| `v8/finance/chart/{symbol}` | Harga saham live | 3x (exp backoff) | 10s | 5 menit (in-memory) |
| `v1/finance/search` | Cari saham by name/code | 1x | 10s | Tidak di-cache |
| `USDIDR=X` | Kurs USD/IDR via chart endpoint | 3x | 10s | 5 menit (in-memory) |

### Error Handling Strategy

```
fetchPriceWithRetry(symbol, retries=3)
  │
  ├─ attempt 1 ──► success → return price
  │               └──► fail → wait 1s
  ├─ attempt 2 ──► success → return price
  │               └──► fail → wait 2s
  └─ attempt 3 ──► success → return price
                  └──► fail → return 0 (fallback)
```

- Jika harga gagal di-fetch → pakai `averageCost` sebagai estimasi harga
- Jika `USDIDR=X` gagal → pakai fallback rate 15.500
- Search gagal → tampilkan "Tidak ditemukan"
- Semua error non-bloking — UI tetap responsif

---

## 💼 Business Logic Detail

### 1. Perhitungan Investasi (Cost Basis)

**Saham Indonesia (`.JK`):**
```
invested = quantity × 100 × averageCostIDR
```
- `quantity` dalam lot (1 lot = 100 lembar)
- `averageCostIDR` = harga beli per lembar dalam IDR

**Saham US (non-`.JK`):**
```
invested = quantity × averageCostIDR
```
- `quantity` dalam unit (bisa pecahan, misal 0.8276)
- `averageCostIDR` = harga beli per unit × kurs saat beli (fixed)

### 2. Perhitungan Nilai Pasar (Market Value)

**Saham Indonesia:**
```
currentValueIDR = quantity × 100 × currentPrice
```
- `currentPrice` dari Yahoo Finance (IDR)

**Saham US:**
```
currentValueIDR = quantity × currentPrice × usdToIdrRate
```
- `currentPrice` dari Yahoo Finance (USD)
- `usdToIdrRate` kurs live dari `USDIDR=X`

### 3. Unrealized P&L

```
profitLossIDR = currentValueIDR - totalInvestedIDR
profitLossPct = (profitLossIDR / totalInvestedIDR) × 100
```

### 4. Realized P&L (Sell)

```
sellProceeds (ID)   = sellQty × 100 × sellPrice
sellProceeds (USD)  = sellQty × sellPrice × usdToIdrRate

costBasis (ID)      = sellQty × 100 × averageCostIDR
costBasis (USD)     = sellQty × averageCostIDR

realizedPnL = sellProceeds - costBasis
```

Saat jual:
1. Holding dikurangi (atau dihapus jika quantity = 0)
2. Cash broker ditambah (IDR atau USD sesuai jenis saham)
3. Trade tercatat di `RealizedTrade[]`
4. Portfolio di-refresh dengan harga terbaru

### 5. Wealth History

Setiap kali `fetchAndAggregate()` dipanggil, nilai `grandTotalIDR` dicatat dengan tanggal hari ini:
- Jika sudah ada entry hari ini → update value
- Jika belum → push entry baru
- **Auto-compression**: Daily (90 hari pertama) → Weekly (1 tahun) → Monthly (sisanya)

### 6. Sektor Alokasi

```
allocationPct = sectorValue / grandTotalIDR × 100
```

Sektor didapat dari:
1. **StockMeta** (dari hasil search Yahoo Finance) — prioritas
2. **sectorDictionary** (hardcoded fallback)
3. **"Others / Unclassified"** — default

### 7. Annualized Return (XIRR)

```
totalReturn = (lastValue - firstValue) / firstValue
years = daysDiff / 365.0
annualizedReturn = (1 + totalReturn)^(1/years) - 1
```

Dihitung dari data wealth history.

---

## 🎨 Dark Mode Implementation

Aplikasi menggunakan `useColorScheme()` dari React Native untuk mendeteksi tema sistem.

**Pendekatan:**
1. `useColorScheme()` mengembalikan `"light"` | `"dark"`
2. Tiap komponen menghitung `theme` object dengan warna sesuai tema
3. Warna diterapkan ke style via `{ color: theme.text, backgroundColor: theme.bg }`
4. Warna aksen (hijau/merah untuk P&L, orange untuk hero card) tetap konsisten di kedua tema

**Theme Object:**
```typescript
const theme = {
  bg: isDark ? "#111827" : "#F8F9FA",
  surface: isDark ? "#1F2937" : "#FFFFFF",
  text: isDark ? "#F9FAFB" : "#111827",
  textSecondary: isDark ? "#9CA3AF" : "#6B7280",
  textMuted: isDark ? "#6B7280" : "#9CA3AF",
  border: isDark ? "#374151" : "#F3F4F6",
  modalBg: isDark ? "#1F2937" : "#FFFFFF",
  navBg: isDark ? "#374151" : "#111827",
  filterBg: isDark ? "#374151" : "#F3F4F6",
  sectorBg: isDark ? "#374151" : "#F9FAFB",
  pillBg: isDark ? "#374151" : "#F3F4F6",
  inputBg: isDark ? "#374151" : "#F9FAFB",
}
```

---

## 📱 Navigation

Aplikasi menggunakan **Expo Router** dengan struktur sederhana:

```
Stack Navigator (headerShown: false)
  ├── / (index.tsx)       → Home Screen
  └── /manage (manage.tsx) → Manage Assets Screen
```

Navigasi antar screen menggunakan `router.push()` dari `expo-router` instance.

Di dalam screen, interaksi detail menggunakan **Modal bottom sheet** (bukan push navigation) untuk menjaga konteks pengguna tetap pada screen utama.

---

## 💾 Data Persistence

Semua data disimpan di **AsyncStorage** dengan key prefix `@portfolio_`:

| Key | Data | Format | Ukuran (est.) |
|-----|------|--------|---------------|
| `@portfolio_data` | Broker + holdings | JSON `BrokerData[]` | <10KB |
| `@portfolio_scenarios` | Catatan per aset | JSON `Record<string, string>` | <5KB |
| `@portfolio_history` | Wealth history harian | JSON `{date, value}[]` | **~15KB (compressed)** |
| `@portfolio_realized_trades` | Riwayat transaksi jual | JSON `RealizedTrade[]` | <10KB |
| `@portfolio_stock_meta` | Nama & sektor dari search | JSON `Record<string, StockMeta>` | <5KB |

> **Catatan**: Semua data tersimpan **lokal** di perangkat pengguna. Tidak ada data yang dikirim ke server eksternal.
> **Total estimated storage**: ~45KB setelah 5 tahun penggunaan (dengan compression).

### Export Data

Pengguna dapat mengekspor data ke CSV dari Manage screen untuk dianalisa di Excel / Google Sheets:

```
EXPORT CSV → Share sheet → Save to file / Send ke email / Buka di Excel
```

Format CSV:
```csv
Broker,Simbol,Quantity,Avg Cost,Cash IDR,Cash USD
Stockbit,BBRI.JK,10,5200,10000000,0
...

Realized Trades
Symbol,Quantity,Sell Price,Buy Avg Cost,Realized PnL IDR,Date
BBRI.JK,2,5800,5200,120000,2026-06-15
```

---

## 🧪 Error Handling Flow

```
fetchAndAggregate()
  │
  ├─ fetch harga Yahoo Finance ──► gagal? → harga = 0 (fallback)
  │                                  └─► cache tidak diupdate (retry next refresh)
  │
  ├─ hitung report ──► sukses? → setReport()
  │                    └──► error? → setError(message)
  │
  └─ update history ──► compress → AsyncStorage setItem
                        └──► gagal? → console.error (non-bloking)
```

### Error States di UI:

| Kondisi | Tampilan |
|---------|----------|
| Loading awal | Spinner + skeleton screen |
| Error fetch | Icon cloud-offline + pesan error + tombol "COBA LAGI" |
| Refresh (pull) | Spinner kecil di status bar |
| Search gagal | "Tidak ditemukan untuk '{query}'" |
| Save holding gagal | Alert "Error: ..." |
| Sell gagal | Alert error message |

---

## 🔐 Security & Privacy

1. **No hardcoded credentials** — tidak ada API key, token, atau password di codebase
2. **Data template kosong** — `portfolio.json` tidak berisi data pribadi
3. **Lokal storage** — semua data di AsyncStorage perangkat
4. **Yahoo Finance API** — endpoint publik tanpa autentikasi
5. **Siap public GitHub** — aman untuk di-push ke repository publik

---

## 🚧 Known Limitations

| Area | Keterangan |
|------|------------|
| **Data source** | Menggunakan Yahoo Finance API (unofficial) — bisa berubah/diblokir |
| **Offline mode** | Tidak ada cache harga untuk mode offline (harga = 0) |
| **Dividend tracking** | Belum ada fitur pencatatan dividen |
| **Stock splits** | Tidak ada mekanisme deteksi stock split otomatis |
| **Multiple lot prices** | Hanya menyimpan average cost, bukan tiap lot individual |
| **Tax reporting** | Belum ada fitur perhitungan pajak |
| **Unit tests** | Belum ada test coverage |
| **Real-time updates** | Harga hanya update saat refresh manual atau pull-to-refresh |
| **Multi-currency cash** | Cash hanya IDR dan USD, belum support mata uang lain |

---

## 🚀 Deployment

Untuk build production (APK/IPA):

```bash
# Build Android
eas build --platform android --profile production

# Build iOS (perlu Apple Developer account)
eas build --platform ios --profile production
```

Konfigurasi build ada di `eas.json` dan `app.json`.
