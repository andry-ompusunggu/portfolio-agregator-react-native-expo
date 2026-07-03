import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import portfolioDataRaw from "../data/portfolio.json";
import {
  BrokerData,
  DividendRecord,
  PortfolioReport,
  RealizedTrade,
  SectorAllocation,
} from "../types/portfolio";

const STORAGE_KEY = "@portfolio_data";
const SCENARIO_STORAGE_KEY = "@portfolio_scenarios";
const HISTORY_STORAGE_KEY = "@portfolio_history";
const TRADES_STORAGE_KEY = "@portfolio_realized_trades";
const STOCK_META_KEY = "@portfolio_stock_meta";
const DIVIDENDS_STORAGE_KEY = "@portfolio_dividends";

export interface StockMeta {
  name: string;
  sector: string;
}

const round4 = (num: number): number => Math.round(num * 10000) / 10000;
const round2 = (num: number): number => Math.round(num * 100) / 100;
const roundW = (num: number): number => Math.round(num);

const USDIDR_FALLBACK = 15500;

const sectorDictionary: Record<string, string> = {
  // ── Indonesian Banks ──
  "BBRI.JK": "Financials (Banking)",
  "BBCA.JK": "Financials (Banking)",
  "BBNI.JK": "Financials (Banking)",
  "BMRI.JK": "Financials (Banking)",
  "BNGA.JK": "Financials (Banking)",
  "BDMN.JK": "Financials (Banking)",
  "NISP.JK": "Financials (Banking)",
  "BNLI.JK": "Financials (Banking)",
  "AGRO.JK": "Financials (Banking)",
  "MAYA.JK": "Financials (Banking)",
  "BJBR.JK": "Financials (Banking)",
  "BJTM.JK": "Financials (Banking)",
  "PNBN.JK": "Financials (Banking)",
  "BTPN.JK": "Financials (Banking)",
  "MEGA.JK": "Financials (Banking)",
  "NICA.JK": "Financials (Banking)",
  // ── Indonesian Multi-Finance ──
  "ADMF.JK": "Financial Services",
  "BFIN.JK": "Financial Services",
  "MFIN.JK": "Financial Services",
  "SMMA.JK": "Financial Services",
  // ── Indonesian Telco & Tower ──
  "TLKM.JK": "Telecommunications",
  "ISAT.JK": "Telecommunications",
  "EXCL.JK": "Telecommunications",
  "FREN.JK": "Telecommunications",
  "MTEL.JK": "Telecommunications",
  "CENT.JK": "Telecommunications",
  "TBIG.JK": "Telecommunications",
  "TOWR.JK": "Infrastructure",
  "WIFI.JK": "Information Technology",
  // ── Indonesian Consumer Goods ──
  "UNVR.JK": "Consumer Goods",
  "ICBP.JK": "Consumer Goods",
  "INDF.JK": "Consumer Goods",
  "GGRM.JK": "Consumer Goods",
  "HMSP.JK": "Consumer Goods",
  "KLBF.JK": "Consumer Goods",
  "SIDO.JK": "Consumer Goods",
  "ADES.JK": "Consumer Goods",
  // ── Indonesian Retail ──
  "ACES.JK": "Consumer Cyclical",
  "RALS.JK": "Consumer Cyclical",
  "LPPF.JK": "Consumer Cyclical",
  "ERAA.JK": "Consumer Cyclical",
  "TURI.JK": "Consumer Cyclical",
  // ── Indonesian Infrastructure & Construction ──
  "JSMR.JK": "Infrastructure",
  "PGAS.JK": "Infrastructure",
  "PTPP.JK": "Infrastructure",
  "WIKA.JK": "Infrastructure",
  "ADHI.JK": "Infrastructure",
  "TOTL.JK": "Infrastructure",
  "WTON.JK": "Infrastructure",
  "AKRA.JK": "Infrastructure",
  // ── Indonesian Property & Real Estate ──
  "BSDE.JK": "Property & Real Estate",
  "PWON.JK": "Property & Real Estate",
  "CTRA.JK": "Property & Real Estate",
  "SMRA.JK": "Property & Real Estate",
  // ── Indonesian Mining & Energy ──
  "ADRO.JK": "Mining & Energy",
  "PTBA.JK": "Mining & Energy",
  "ITMG.JK": "Mining & Energy",
  "INDY.JK": "Mining & Energy",
  "MEDC.JK": "Mining & Energy",
  "UNTR.JK": "Mining & Energy",
  "DSSA.JK": "Mining & Energy",
  // ── Indonesian Plantation ──
  "AALI.JK": "Plantation",
  "LSIP.JK": "Plantation",
  "SGRO.JK": "Plantation",
  "JTPS.JK": "Plantation",
  // ── Indonesian Automotive & Components ──
  "ASII.JK": "Automotive",
  "AUTO.JK": "Automotive",
  "SMSM.JK": "Automotive",
  // ── Indonesian Industrials ──
  "IPCC.JK": "Industrials (Logistics)",
  "SMGR.JK": "Industrials (Cement)",
  "INTP.JK": "Industrials (Cement)",
  "SMCB.JK": "Industrials (Cement)",
  // ── Indonesian Healthcare ──
  "MIKA.JK": "Healthcare",
  "SILO.JK": "Healthcare",
  // ── Indonesian Tech ──
  "GOTO.JK": "Information Technology",
  "BUKA.JK": "Information Technology",
  // ── US Tech ──
  AAPL: "Information Technology",
  MSFT: "Information Technology",
  GOOGL: "Information Technology",
  AMZN: "Consumer Cyclical",
  META: "Information Technology",
  TSLA: "Automotive",
  NVDA: "Information Technology",
  NFLX: "Communication Services",
};

/**
 * Helper: resolve sector name for a symbol.
 * Priority: stockMeta (from search) > sectorDictionary > "Others / Unclassified"
 */
function resolveSector(
  symbol: string,
  meta: Record<string, StockMeta>,
): string {
  return (
    meta?.[symbol]?.sector ||
    sectorDictionary[symbol] ||
    "Others / Unclassified"
  );
}

/**
 * Fetch sector & industry info from Yahoo Finance quoteSummary endpoint.
 * Returns { sector, industry } or null on failure.
 */
async function fetchSectorFromYahoo(
  symbol: string,
): Promise<{ sector: string; industry: string } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=assetProfile`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    clearTimeout(timeout);

    if (!response.ok) return null;
    const data = await response.json();
    const profile = data?.quoteSummary?.result?.[0]?.assetProfile;
    if (!profile?.sector) return null;

    return {
      sector: profile.sector,
      industry: profile.industry || "",
    };
  } catch {
    return null;
  }
}

/**
 * Compress history untuk menjaga performa jangka panjang dengan pruning:
 * - 90 hari terakhir → daily (keep all)
 * - 91–365 hari → weekly (keep 1 entry per minggu)
 * - >365 hari → monthly (keep 1 entry per bulan)
 * Ini memastikan data tetap ringan untuk dimuat kapan pun.
 */
function compressHistory(
  history: { date: string; value: number }[],
): { date: string; value: number }[] {
  if (history.length <= 100) return history;

  const now = new Date();
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);

  const daily: { date: string; value: number }[] = [];
  const weekly: { date: string; value: number }[] = [];
  const monthly: { date: string; value: number }[] = [];

  // Track what we've already added per period
  const seenWeeks = new Set<string>();
  const seenMonths = new Set<string>();

  for (const entry of history) {
    const d = new Date(entry.date);
    if (d >= ninetyDaysAgo) {
      daily.push(entry);
    } else if (d >= oneYearAgo) {
      // Weekly: get the ISO week string
      const weekKey = getWeekKey(d);
      if (!seenWeeks.has(weekKey)) {
        seenWeeks.add(weekKey);
        weekly.push(entry);
      }
    } else {
      // Monthly
      const monthKey = `${d.getFullYear()}-${d.getMonth()}`;
      if (!seenMonths.has(monthKey)) {
        seenMonths.add(monthKey);
        monthly.push(entry);
      }
    }
  }

  return [...daily, ...weekly, ...monthly].sort(
    (a, b) => a.date.localeCompare(b.date),
  );
}

function getWeekKey(d: Date): string {
  const startOfYear = new Date(d.getFullYear(), 0, 1);
  const diff = d.getTime() - startOfYear.getTime();
  const week = Math.ceil(
    (diff / (1000 * 60 * 60 * 24) + startOfYear.getDay() + 1) / 7,
  );
  return `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function getWealthMetrics(
  filteredHistory: { date: string; value: number }[],
) {
  if (filteredHistory.length === 0)
    return {
      startingValue: 0,
      currentValue: 0,
      changeRp: 0,
      changePct: 0,
      highest: 0,
      lowest: 0,
    };

  const values = filteredHistory.map((h) => h.value);
  const startingValue = values[0];
  const currentValue = values[values.length - 1];
  const changeRp = currentValue - startingValue;
  const changePct =
    startingValue > 0 ? round2((changeRp / startingValue) * 100) : 0;
  const highest = Math.max(...values);
  const lowest = Math.min(...values);

  return { startingValue, currentValue, changeRp, changePct, highest, lowest };
}

/**
 * Fetch harga dengan retry & timeout.
 * Retry 3x dengan delay exponential, total ~7 detik maksimal
 * sebelum akhirnya fallback ke 0.
 */
async function fetchPriceWithRetry(
  symbol: string,
  retries = 3,
): Promise<number> {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);

      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d`;
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (typeof price !== "number" || isNaN(price)) {
        throw new Error("Invalid price data");
      }
      return price;
    } catch (err) {
      if (attempt < retries - 1) {
        // Exponential backoff: 1s, 2s, 4s...
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
      }
    }
  }
  return 0; // fallback setelah semua retry gagal
}

export const usePortfolioAggregator = () => {
  const [rawData, setRawData] = useState<BrokerData[]>([]);
  const [report, setReport] = useState<PortfolioReport | null>(null);
  const [scenarios, setScenarios] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<{ date: string; value: number }[]>([]);
  const [realizedTrades, setRealizedTrades] = useState<RealizedTrade[]>([]);
  const [dividends, setDividends] = useState<DividendRecord[]>([]);
  const [stockMeta, setStockMeta] = useState<Record<string, StockMeta>>({});

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const usdToIdrRef = useRef<number>(USDIDR_FALLBACK);
  const stockMetaRef = useRef<Record<string, StockMeta>>({});
  const priceCacheRef = useRef<Record<string, { price: number; timestamp: number }>>({});
  const CACHE_DURATION_MS = 5 * 60 * 1000; // 5 menit

  // Keep ref in sync with state
  useEffect(() => {
    stockMetaRef.current = stockMeta;
  }, [stockMeta]);

  // ──────────────────────────────────────────────
  // TOTAL REALIZED PROFIT/LOSS
  // ──────────────────────────────────────────────
  const totalRealizedPnL = realizedTrades.reduce(
    (sum, t) => sum + t.realizedPnLIDR,
    0,
  );

  const totalRealizedInvested = realizedTrades.reduce(
    (sum, t) => sum + t.totalInvestedIDR,
    0,
  );

  const totalRealizedPnLPct =
    totalRealizedInvested > 0
      ? round2((totalRealizedPnL / totalRealizedInvested) * 100)
      : 0;

  // ──────────────────────────────────────────────
  // TOTAL DIVIDEND INCOME
  // ──────────────────────────────────────────────
  const totalDividendIncome = dividends.reduce(
    (sum, d) => sum + d.totalNetIDR,
    0,
  );

  // ──────────────────────────────────────────────
  // FETCH & AGGREGATE
  // ──────────────────────────────────────────────
  const fetchAndAggregate = useCallback(
    async (
      dataToProcess: BrokerData[],
      loadedHistory?: { date: string; value: number }[],
    ) => {
      try {
        setLoading(true);
        setError(null);

        const uniqueSymbols = new Set<string>();
        dataToProcess.forEach((broker) =>
          broker.holdings.forEach((h) => uniqueSymbols.add(h.symbol)),
        );
        // USD/IDR rate — pake USDIDR=X
        uniqueSymbols.add("USDIDR=X");

        // Fetch semua harga live secara parallel dengan retry + cache intra-session
        const now = Date.now();
        const livePrices: Record<string, number> = {};
        const symbolsToFetch = Array.from(uniqueSymbols).filter((symbol) => {
          const cached = priceCacheRef.current[symbol];
          if (cached && now - cached.timestamp < CACHE_DURATION_MS) {
            livePrices[symbol] = cached.price;
            return false;
          }
          return true;
        });

        const fetchPromises = symbolsToFetch.map(async (symbol) => {
          const price = await fetchPriceWithRetry(symbol);
          if (price > 0) {
            livePrices[symbol] = price;
            priceCacheRef.current[symbol] = { price, timestamp: now };
          }
        });

        await Promise.all(fetchPromises);

        // ── Enrich sector untuk aset yang belum punya kategori ──
        // Background fetch — tulis langsung ke ref + persist (hindari stale closure)
        const symbolsToEnrich = Array.from(uniqueSymbols).filter(
          (s) => s !== "USDIDR=X" && !stockMetaRef.current[s]?.sector,
        );
        if (symbolsToEnrich.length > 0) {
          symbolsToEnrich.forEach((symbol) => {
            fetchSectorFromYahoo(symbol).then((info) => {
              if (info) {
                const name = stockMetaRef.current[symbol]?.name || symbol;
                const newMeta = {
                  ...stockMetaRef.current,
                  [symbol]: { name, sector: info.sector },
                };
                stockMetaRef.current = newMeta;
                setStockMeta(newMeta);
                AsyncStorage.setItem(STOCK_META_KEY, JSON.stringify(newMeta));
              }
            });
          });
        }

        // Fallback USD/IDR jika gagal fetch
        const usdToIdrRate = livePrices["USDIDR=X"] || USDIDR_FALLBACK;
        usdToIdrRef.current = usdToIdrRate;

        const tempReport: PortfolioReport = {
          totalCashIDR: 0,
          totalInvestedIDR: 0,
          currentAssetIDR: 0,
          grandTotalIDR: 0,
          totalProfitIDR: 0,
          totalProfitPct: 0,
          annualizedReturn: null,
          assets: {},
          sectorAllocations: [],
        };
        const tempSectorMap: Record<string, SectorAllocation> = {};

        // Hitung total investasi per asset
        dataToProcess.forEach((broker) => {
          tempReport.totalCashIDR +=
            broker.cash_base + broker.cash_usd * usdToIdrRate;
          broker.holdings.forEach((h) => {
            const isID = h.symbol.endsWith(".JK");
            // Gunakan averageCostIDR jika tersedia (fixed cost basis),
            // fallback ke average_cost * kurs untuk backward compat
            const invested = isID
              ? h.quantity * 100.0 * (h.averageCostIDR ?? h.average_cost)
              : h.quantity * (h.averageCostIDR ?? h.average_cost * usdToIdrRate);
            if (!tempReport.assets[h.symbol])
              tempReport.assets[h.symbol] = {
                symbol: h.symbol,
                totalQuantity: 0,
                totalInvestedIDR: 0,
                averageCost: 0,
                currentPrice: 0,
                currentValueIDR: 0,
                profitLossIDR: 0,
                profitLossPct: 0,
              };
            tempReport.assets[h.symbol].totalQuantity += h.quantity;
            tempReport.assets[h.symbol].totalInvestedIDR += invested;
          });
        });

        tempSectorMap["Cash & Equivalents"] = {
          sectorName: "Cash & Equivalents",
          totalValueIDR: tempReport.totalCashIDR,
          allocationPct: 0,
        };

        Object.values(tempReport.assets).forEach((asset) => {
          // Jika harga live tidak tersedia, pakai rata-rata cost sebagai estimasi
          const currentPrice =
            livePrices[asset.symbol] || asset.averageCost || 0;
          asset.currentPrice = currentPrice;
          const isID = asset.symbol.endsWith(".JK");
          if (isID) {
            const totalLembar = asset.totalQuantity * 100.0;
            asset.averageCost =
              totalLembar > 0 ? asset.totalInvestedIDR / totalLembar : 0;
            asset.currentValueIDR = totalLembar * currentPrice;
          } else {
            const costPerUnit =
              asset.totalQuantity > 0
                ? asset.totalInvestedIDR / usdToIdrRate / asset.totalQuantity
                : 0;
            asset.averageCost = costPerUnit;
            asset.currentValueIDR =
              asset.totalQuantity * currentPrice * usdToIdrRate;
          }
          asset.profitLossIDR = asset.currentValueIDR - asset.totalInvestedIDR;
          asset.profitLossPct =
            asset.totalInvestedIDR > 0
              ? round2(
                  (asset.profitLossIDR / asset.totalInvestedIDR) * 100,
                )
              : 0;

          const sectorName = resolveSector(asset.symbol, stockMetaRef.current);
          if (!tempSectorMap[sectorName])
            tempSectorMap[sectorName] = {
              sectorName,
              totalValueIDR: 0,
              allocationPct: 0,
            };
          tempSectorMap[sectorName].totalValueIDR += asset.currentValueIDR;

          tempReport.totalInvestedIDR += asset.totalInvestedIDR;
          tempReport.currentAssetIDR += asset.currentValueIDR;
        });

        tempReport.grandTotalIDR =
          tempReport.totalCashIDR + tempReport.currentAssetIDR;
        tempReport.totalProfitIDR =
          tempReport.currentAssetIDR - tempReport.totalInvestedIDR;
        tempReport.totalProfitPct =
          tempReport.totalInvestedIDR > 0
            ? round2(
                (tempReport.totalProfitIDR / tempReport.totalInvestedIDR) *
                  100,
              )
            : 0;

        Object.values(tempSectorMap).forEach((sector) => {
          sector.allocationPct =
            tempReport.grandTotalIDR > 0
              ? round2(
                  (sector.totalValueIDR / tempReport.grandTotalIDR) * 100,
                )
              : 0;
        });

        // ── Rounding ──
        tempReport.totalCashIDR = roundW(tempReport.totalCashIDR);
        tempReport.totalInvestedIDR = roundW(tempReport.totalInvestedIDR);
        tempReport.currentAssetIDR = roundW(tempReport.currentAssetIDR);
        tempReport.grandTotalIDR = roundW(tempReport.grandTotalIDR);
        tempReport.totalProfitIDR = roundW(tempReport.totalProfitIDR);
        tempReport.totalProfitPct = round2(tempReport.totalProfitPct);

        Object.values(tempReport.assets).forEach((asset) => {
          asset.totalQuantity = round4(asset.totalQuantity);
          asset.averageCost = round2(asset.averageCost);
          asset.currentPrice = round2(asset.currentPrice);
          asset.profitLossPct = round2(asset.profitLossPct);
          asset.totalInvestedIDR = roundW(asset.totalInvestedIDR);
          asset.currentValueIDR = roundW(asset.currentValueIDR);
          asset.profitLossIDR = roundW(asset.profitLossIDR);
        });

        // ═══════════════════════════════════════════
        // XIRR / ANNUALIZED RETURN — dari history
        // ═══════════════════════════════════════════
        let annualizedReturn: number | null = null;
        if (loadedHistory && loadedHistory.length >= 2) {
          // Gunakan data history untuk estimasi XIRR
          // Cash flow: nilai total pada hari pertama = -investasi awal
          //           nilai total pada hari terakhir = +nilai akhir
          const firstVal = loadedHistory[0].value;
          const lastVal = loadedHistory[loadedHistory.length - 1].value;
          const firstDate = new Date(loadedHistory[0].date);
          const lastDate = new Date(loadedHistory[loadedHistory.length - 1].date);
          const daysDiff = (lastDate.getTime() - firstDate.getTime()) / (1000 * 60 * 60 * 24);
          if (daysDiff > 0 && firstVal > 0) {
            const totalReturn = (lastVal - firstVal) / firstVal;
            const years = daysDiff / 365.0;
            annualizedReturn = Math.round(((Math.pow(1 + totalReturn, 1 / years) - 1) * 100) * 100) / 100;
          }
        }

        tempReport.sectorAllocations = Object.values(tempSectorMap)
          .map((s) => ({
            ...s,
            totalValueIDR: roundW(s.totalValueIDR),
            allocationPct: round2(s.allocationPct),
          }))
          .sort((a, b) => b.allocationPct - a.allocationPct);

        tempReport.annualizedReturn = annualizedReturn;

        setReport(tempReport);

        // ── History tracker dengan compression otomatis ──
        setHistory((prevHistory) => {
          const baseHistory = loadedHistory || prevHistory;
          const today = new Date().toISOString().split("T")[0];
          const newHistory = [...baseHistory];
          const todayIdx = newHistory.findIndex((h) => h.date === today);
          if (todayIdx >= 0)
            newHistory[todayIdx].value = tempReport.grandTotalIDR;
          else
            newHistory.push({
              date: today,
              value: tempReport.grandTotalIDR,
            });
          // Prune history setiap kali update untuk menjaga ukuran data tetap ringan
          const compressed = compressHistory(newHistory);
          AsyncStorage.setItem(
            HISTORY_STORAGE_KEY,
            JSON.stringify(compressed),
          );
          return compressed;
        });
      } catch (err: any) {
        setError(err.message || "Error saat mengambil data");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // ──────────────────────────────────────────────
  // LOAD DATA
  // ──────────────────────────────────────────────
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      let dataToUse = portfolioDataRaw as BrokerData[];
      if (stored) dataToUse = JSON.parse(stored);
      else await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(dataToUse));
      setRawData(dataToUse);

      const storedScenarios = await AsyncStorage.getItem(
        SCENARIO_STORAGE_KEY,
      );
      if (storedScenarios) setScenarios(JSON.parse(storedScenarios));

      const storedHistory = await AsyncStorage.getItem(HISTORY_STORAGE_KEY);
      let loadedHistory: { date: string; value: number }[] = [];
      if (storedHistory) {
        loadedHistory = JSON.parse(storedHistory);
        setHistory(loadedHistory);
      }

      const storedTrades = await AsyncStorage.getItem(TRADES_STORAGE_KEY);
      if (storedTrades) setRealizedTrades(JSON.parse(storedTrades));

      const storedDividends = await AsyncStorage.getItem(DIVIDENDS_STORAGE_KEY);
      if (storedDividends) setDividends(JSON.parse(storedDividends));

      const storedMeta = await AsyncStorage.getItem(STOCK_META_KEY);
      if (storedMeta) setStockMeta(JSON.parse(storedMeta));

      await fetchAndAggregate(dataToUse, loadedHistory);
    } catch (e) {
      console.error("Gagal meload data", e);
    }
  }, [fetchAndAggregate]);

  // ──────────────────────────────────────────────
  // SAVE PORTFOLIO
  // ──────────────────────────────────────────────
  const savePortfolio = async (newData: BrokerData[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(newData));
      setRawData(newData);
      await fetchAndAggregate(newData);
    } catch (e) {
      console.error("Gagal menyimpan data", e);
    }
  };

  // ──────────────────────────────────────────────
  // SAVE STOCK META
  // ──────────────────────────────────────────────
  const saveStockMeta = async (symbol: string, name: string, sector: string) => {
    try {
      const newMeta = { ...stockMeta, [symbol]: { name, sector } };
      setStockMeta(newMeta);
      stockMetaRef.current = newMeta;
      await AsyncStorage.setItem(STOCK_META_KEY, JSON.stringify(newMeta));
    } catch (e) {
      console.error("Gagal menyimpan metadata saham", e);
    }
  };

  // ──────────────────────────────────────────────
  // ENRICH STOCK META — fetch sector from Yahoo!
  // ──────────────────────────────────────────────
  const enrichStockMeta = useCallback(async (symbol: string, name: string) => {
    // Save name first so UI has it immediately
    await saveStockMeta(symbol, name, "");

    // Then fetch sector asynchronously (non-blocking)
    const sectorInfo = await fetchSectorFromYahoo(symbol);
    if (sectorInfo) {
      await saveStockMeta(symbol, name, sectorInfo.sector);
      // Re-aggregate agar sektor baru langsung tampil di report
      // (price cache intra-session akan mencegah re-fetch harga)
      if (rawData.length > 0) {
        fetchAndAggregate(rawData);
      }
    }
  }, [saveStockMeta, fetchAndAggregate, rawData]);

  // ──────────────────────────────────────────────
  // GET RESOLVED SECTOR — untuk dipakai di UI (index.tsx)
  // ──────────────────────────────────────────────
  const getResolvedSector = useCallback(
    (symbol: string): string => {
      return resolveSector(symbol, stockMetaRef.current);
    },
    [],
  );

  // ──────────────────────────────────────────────
  // SAVE SCENARIO
  // ──────────────────────────────────────────────
  const saveScenario = async (symbol: string, text: string) => {
    try {
      const newScenarios = { ...scenarios, [symbol]: text };
      setScenarios(newScenarios);
      await AsyncStorage.setItem(
        SCENARIO_STORAGE_KEY,
        JSON.stringify(newScenarios),
      );
    } catch (e) {
      console.error("Gagal menyimpan skenario", e);
    }
  };

  // ──────────────────────────────────────────────
  // RECORD SELL (Realized P&L)
  // ──────────────────────────────────────────────
  const recordSell = async (
    symbol: string,
    sellQty: number,
    sellPrice: number,
    brokerIdx: number,
  ) => {
    try {
      // Cari holding di broker yang sesuai
      const broker = rawData[brokerIdx];
      const holding = broker.holdings.find((h) => h.symbol === symbol);
      if (!holding) throw new Error("Holding tidak ditemukan");
      if (sellQty > holding.quantity)
        throw new Error("Quantity jual melebihi kepemilikan");

      const isID = symbol.endsWith(".JK");
      const usdToIdrRate = usdToIdrRef.current;

      // Hitung cost basis dan proceeds
      const costPerUnit = holding.average_cost;
      const sellProceeds = isID
        ? sellQty * 100 * sellPrice
        : sellQty * sellPrice * usdToIdrRate;
      const costBasis = isID
        ? sellQty * 100 * costPerUnit
        : sellQty * costPerUnit * usdToIdrRate;
      const realizedPnL = sellProceeds - costBasis;
      const realizedPnLPct =
        costBasis > 0 ? round2((realizedPnL / costBasis) * 100) : 0;

      const trade: RealizedTrade = {
        id: `${symbol}_${Date.now()}`,
        symbol: holding.symbol,
        companyName: "",
        quantity: sellQty,
        sellPrice,
        buyAvgCost: costPerUnit,
        totalInvestedIDR: roundW(costBasis),
        totalReceivedIDR: roundW(sellProceeds),
        realizedPnLIDR: roundW(realizedPnL),
        realizedPnLPct,
        sellDate: new Date().toISOString().split("T")[0],
        isIDR: isID,
      };

      const newTrades = [...realizedTrades, trade];
      setRealizedTrades(newTrades);
      await AsyncStorage.setItem(TRADES_STORAGE_KEY, JSON.stringify(newTrades));

      // Update portfolio: kurangi quantity holding
      const newData = rawData.map((b, idx) => {
        if (idx !== brokerIdx) return b;
        return {
          ...b,
          holdings: b.holdings
            .map((h) => {
              if (h.symbol !== symbol) return h;
              const remaining = h.quantity - sellQty;
              if (remaining <= 0) return null;
              return { ...h, quantity: remaining };
            })
            .filter(Boolean) as BrokerData["holdings"],
        };
      });

      // Tambah cash dari hasil jual
      if (isID) {
        newData[brokerIdx].cash_base += sellProceeds;
      } else {
        newData[brokerIdx].cash_usd += sellQty * sellPrice;
      }

      await savePortfolio(newData);
    } catch (e) {
      console.error("Gagal mencatat transaksi jual", e);
      throw e;
    }
  };

  // ──────────────────────────────────────────────
  // RECORD DIVIDEND
  // ──────────────────────────────────────────────
  const recordDividend = async (
    symbol: string,
    totalGrossIDR: number,
    taxWithheldIDR: number,
    isIDR: boolean,
    brokerName: string,
  ) => {
    try {
      const totalNetIDR = totalGrossIDR - taxWithheldIDR;
      const record: DividendRecord = {
        id: `${symbol}_div_${Date.now()}`,
        symbol,
        date: new Date().toISOString().split("T")[0],
        totalGrossIDR: roundW(totalGrossIDR),
        taxWithheldIDR: roundW(taxWithheldIDR),
        totalNetIDR: roundW(totalNetIDR),
        isIDR,
        brokerName,
      };

      const newDividends = [...dividends, record];
      setDividends(newDividends);
      await AsyncStorage.setItem(
        DIVIDENDS_STORAGE_KEY,
        JSON.stringify(newDividends),
      );

      // Tambah cash broker
      const newData = rawData.map((b) => {
        if (b.broker_name !== brokerName) return b;
        if (isIDR) {
          return { ...b, cash_base: b.cash_base + totalNetIDR };
        } else {
          // For USD dividends, we add to USD cash roughly
          const usdToIdrRate = usdToIdrRef.current;
          const usdAmount = totalNetIDR / usdToIdrRate;
          return { ...b, cash_usd: b.cash_usd + usdAmount };
        }
      });

      await savePortfolio(newData);
    } catch (e) {
      console.error("Gagal mencatat dividen", e);
      throw e;
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  return {
    report,
    rawData,
    scenarios,
    history,
    realizedTrades,
    dividends,
    totalRealizedPnL,
    totalRealizedPnLPct,
    totalDividendIncome,
    stockMeta,
    loading,
    error,
    refresh: loadData,
    savePortfolio,
    saveScenario,
    saveStockMeta,
    enrichStockMeta,
    getResolvedSector,
    recordSell,
    recordDividend,
  };
};
