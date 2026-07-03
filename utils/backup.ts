import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  BrokerData,
  DividendRecord,
  RealizedTrade,
} from "../types/portfolio";
import { StockMeta } from "../hooks/usePortfolioAggregator";

// ── ASYNCSTORAGE KEYS (sama dengan di usePortfolioAggregator) ──
const STORAGE_KEY = "@portfolio_data";
const SCENARIO_STORAGE_KEY = "@portfolio_scenarios";
const HISTORY_STORAGE_KEY = "@portfolio_history";
const TRADES_STORAGE_KEY = "@portfolio_realized_trades";
const STOCK_META_KEY = "@portfolio_stock_meta";
const DIVIDENDS_STORAGE_KEY = "@portfolio_dividends";

// ═══════════════════════════════════════════════════════════════
// CSV EXPORT / IMPORT
// ═══════════════════════════════════════════════════════════════

/**
 * Generate CSV string untuk di-export.
 * Format: section-based dengan header #PORTFOLIO, #TRADES, #DIVIDENDS
 */
export function generateCsv(
  rawData: BrokerData[],
  realizedTrades: RealizedTrade[],
  dividends: DividendRecord[],
): string {
  const lines: string[] = [];

  // ── PORTFOLIO SECTION ──
  lines.push("#PORTFOLIO");
  lines.push("broker,symbol,quantity,average_cost,average_cost_idr,cash_base_idr,cash_usd");

  for (const broker of rawData) {
    if (broker.holdings.length === 0) {
      // Broker tanpa holding — tetap catat cash-nya
      lines.push(`${escapeCsv(broker.broker_name)},,,,${broker.cash_base},${broker.cash_usd}`);
    } else {
      for (const h of broker.holdings) {
        const avgCostIdr = h.averageCostIDR ?? "";
        lines.push(
          `${escapeCsv(broker.broker_name)},${h.symbol},${h.quantity},${h.average_cost},${avgCostIdr},${broker.cash_base},${broker.cash_usd}`,
        );
      }
    }
  }

  // ── TRADES SECTION ──
  if (realizedTrades.length > 0) {
    lines.push("");
    lines.push("#TRADES");
    lines.push("symbol,quantity,sell_price,buy_avg_cost,total_invested_idr,total_received_idr,realized_pnl_idr,realized_pnl_pct,sell_date,is_idr");

    for (const t of realizedTrades) {
      lines.push(
        `${t.symbol},${t.quantity},${t.sellPrice},${t.buyAvgCost},${t.totalInvestedIDR},${t.totalReceivedIDR},${t.realizedPnLIDR},${t.realizedPnLPct},${t.sellDate},${t.isIDR}`,
      );
    }
  }

  // ── DIVIDENDS SECTION ──
  if (dividends.length > 0) {
    lines.push("");
    lines.push("#DIVIDENDS");
    lines.push("symbol,total_gross_idr,tax_withheld_idr,total_net_idr,date,broker_name,is_idr");

    for (const d of dividends) {
      lines.push(
        `${d.symbol},${d.totalGrossIDR},${d.taxWithheldIDR},${d.totalNetIDR},${d.date},${escapeCsv(d.brokerName)},${d.isIDR}`,
      );
    }
  }

  return lines.join("\n") + "\n";
}

function escapeCsv(val: string): string {
  if (val.includes(",") || val.includes('"') || val.includes("\n")) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

/**
 * Parse CSV string hasil export.
 * Return object dengan portfolio, trades, dividends, atau throw error.
 */
export function parseCsv(
  csv: string,
): {
  portfolio: BrokerData[];
  trades: RealizedTrade[];
  dividends: DividendRecord[];
} {
  const lines = csv.split(/\r?\n/);
  let section: "portfolio" | "trades" | "dividends" | null = null;

  const portfolio: BrokerData[] = [];
  const trades: RealizedTrade[] = [];
  const dividendsList: DividendRecord[] = [];

  const brokerMap = new Map<string, BrokerData>();

  const getOrCreateBroker = (name: string): BrokerData => {
    if (brokerMap.has(name)) return brokerMap.get(name)!;
    const b: BrokerData = { broker_name: name, cash_base: 0, cash_usd: 0, holdings: [] };
    brokerMap.set(name, b);
    return b;
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();

    // Skip empty lines
    if (!raw) continue;

    // Section marker
    if (raw.startsWith("#")) {
      const tag = raw.slice(1).trim().toUpperCase();
      if (tag === "PORTFOLIO") {
        section = "portfolio";
        continue;
      } else if (tag === "TRADES") {
        section = "trades";
        continue;
      } else if (tag === "DIVIDENDS") {
        section = "dividends";
        continue;
      } else {
        // Unknown section — skip
        continue;
      }
    }

    // Skip header rows (second line after section marker)
    if (
      (section === "portfolio" && raw.startsWith("broker,")) ||
      (section === "trades" && raw.startsWith("symbol,")) ||
      (section === "dividends" && raw.startsWith("symbol,"))
    ) {
      continue;
    }

    // Parse data rows
    const cols = parseCsvLine(raw);

    if (section === "portfolio") {
      // Format: broker,symbol,quantity,average_cost,average_cost_idr,cash_base_idr,cash_usd
      if (cols.length < 7) continue;
      const brokerName = cols[0];
      const symbol = cols[1];
      const qty = parseFloat(cols[2]) || 0;
      const avgCost = parseFloat(cols[3]) || 0;
      const avgCostIdr = cols[4] ? parseFloat(cols[4]) : undefined;
      const cashIdr = parseFloat(cols[5]) || 0;
      const cashUsd = parseFloat(cols[6]) || 0;

      const broker = getOrCreateBroker(brokerName);
      broker.cash_base = cashIdr;
      broker.cash_usd = cashUsd;

      if (symbol && qty > 0) {
        const holding: any = { symbol, quantity: qty, average_cost: avgCost };
        if (avgCostIdr !== undefined && !isNaN(avgCostIdr)) {
          holding.averageCostIDR = avgCostIdr;
        }
        broker.holdings.push(holding);
      }
    } else if (section === "trades") {
      // Format: symbol,quantity,sell_price,buy_avg_cost,total_invested_idr,total_received_idr,realized_pnl_idr,realized_pnl_pct,sell_date,is_idr
      if (cols.length < 10) continue;
      const trade: RealizedTrade = {
        id: `import_${cols[0]}_${Date.now()}_${i}`,
        symbol: cols[0],
        companyName: "",
        quantity: parseFloat(cols[1]) || 0,
        sellPrice: parseFloat(cols[2]) || 0,
        buyAvgCost: parseFloat(cols[3]) || 0,
        totalInvestedIDR: parseFloat(cols[4]) || 0,
        totalReceivedIDR: parseFloat(cols[5]) || 0,
        realizedPnLIDR: parseFloat(cols[6]) || 0,
        realizedPnLPct: parseFloat(cols[7]) || 0,
        sellDate: cols[8],
        isIDR: cols[9]?.toLowerCase() === "true",
      };
      trades.push(trade);
    } else if (section === "dividends") {
      // Format: symbol,total_gross_idr,tax_withheld_idr,total_net_idr,date,broker_name,is_idr
      if (cols.length < 7) continue;
      const dividend: DividendRecord = {
        id: `import_div_${cols[0]}_${Date.now()}_${i}`,
        symbol: cols[0],
        totalGrossIDR: parseFloat(cols[1]) || 0,
        taxWithheldIDR: parseFloat(cols[2]) || 0,
        totalNetIDR: parseFloat(cols[3]) || 0,
        date: cols[4],
        isIDR: cols[6]?.toLowerCase() === "true",
        brokerName: cols[5],
      };
      dividendsList.push(dividend);
    }
  }

  // Convert map to array
  for (const broker of brokerMap.values()) {
    portfolio.push(broker);
  }

  return { portfolio, trades: trades, dividends: dividendsList };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

// ═══════════════════════════════════════════════════════════════
// JSON BACKUP / RESTORE
// ═══════════════════════════════════════════════════════════════

interface JsonBackupData {
  portfolio: BrokerData[];
  history: { date: string; value: number }[];
  realizedTrades: RealizedTrade[];
  dividends: DividendRecord[];
  stockMeta: Record<string, StockMeta>;
  scenarios: Record<string, string>;
}

interface JsonBackupEnvelope {
  version: number;
  exportedAt: string;
  data: JsonBackupData;
}

/**
 * Generate JSON string untuk full backup.
 */
export function generateJsonBackup(
  rawData: BrokerData[],
  history: { date: string; value: number }[],
  realizedTrades: RealizedTrade[],
  dividends: DividendRecord[],
  stockMeta: Record<string, StockMeta>,
  scenarios: Record<string, string>,
): string {
  const envelope: JsonBackupEnvelope = {
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      portfolio: rawData,
      history,
      realizedTrades,
      dividends,
      stockMeta,
      scenarios,
    },
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Parse JSON backup string.
 */
export function parseJsonBackup(json: string): JsonBackupData {
  const envelope: JsonBackupEnvelope = JSON.parse(json);
  if (!envelope || envelope.version !== 1) {
    throw new Error("Format backup tidak dikenal. Pastikan file adalah backup dari aplikasi ini.");
  }
  if (!envelope.data) {
    throw new Error("File backup rusak: tidak ada data.");
  }
  return envelope.data;
}

/**
 * Restore semua data dari JSON backup ke AsyncStorage.
 * Ini REPLACE semua data yang ada.
 */
export async function restoreFromJsonBackup(data: JsonBackupData): Promise<void> {
  const writes: [string, string][] = [
    [STORAGE_KEY, JSON.stringify(data.portfolio || [])],
    [HISTORY_STORAGE_KEY, JSON.stringify(data.history || [])],
    [TRADES_STORAGE_KEY, JSON.stringify(data.realizedTrades || [])],
    [DIVIDENDS_STORAGE_KEY, JSON.stringify(data.dividends || [])],
    [STOCK_META_KEY, JSON.stringify(data.stockMeta || {})],
    [SCENARIO_STORAGE_KEY, JSON.stringify(data.scenarios || {})],
  ];

  await AsyncStorage.multiSet(writes);
}

/**
 * Replace portfolio + trades + dividends dari CSV import ke AsyncStorage.
 * (History, stockMeta, scenarios tidak tersentuh — karena CSV tidak mengandung data itu)
 */
export async function restoreFromCsvImport(
  portfolio: BrokerData[],
  trades: RealizedTrade[],
  dividends: DividendRecord[],
): Promise<void> {
  await AsyncStorage.multiSet([
    [STORAGE_KEY, JSON.stringify(portfolio)],
    [TRADES_STORAGE_KEY, JSON.stringify(trades)],
    [DIVIDENDS_STORAGE_KEY, JSON.stringify(dividends)],
  ]);
}
