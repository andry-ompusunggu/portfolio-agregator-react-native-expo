export interface Holding {
  symbol: string;
  quantity: number;
  average_cost: number;
  /**
   * IDR cost per unit at time of purchase.
   * For ID stocks: same as average_cost (already IDR).
   * For US stocks: average_cost * USD/IDR rate at purchase time.
   * Stored so P&L doesn't fluctuate with exchange rate changes.
   */
  averageCostIDR?: number;
}

export interface BrokerData {
  broker_name: string;
  cash_base: number;
  cash_usd: number;
  holdings: Holding[];
}

export interface RealizedTrade {
  id: string;
  symbol: string;
  companyName: string;
  quantity: number;
  sellPrice: number;
  buyAvgCost: number;
  totalInvestedIDR: number;
  totalReceivedIDR: number;
  realizedPnLIDR: number;
  realizedPnLPct: number;
  sellDate: string;
  isIDR: boolean;
}

export interface GroupedAsset {
  symbol: string;
  totalQuantity: number;
  averageCost: number;
  currentPrice: number;
  totalInvestedIDR: number;
  currentValueIDR: number;
  profitLossIDR: number;
  profitLossPct: number;
}

export interface SectorAllocation {
  sectorName: string;
  totalValueIDR: number;
  allocationPct: number;
}

export interface DividendRecord {
  id: string;
  symbol: string;
  date: string;
  totalGrossIDR: number;   // Total dividen bruto (sebelum pajak) dalam IDR
  taxWithheldIDR: number;  // Pajak yang dipotong
  totalNetIDR: number;     // Bersih diterima = totalGross - taxWithheld
  isIDR: boolean;
  brokerName: string;      // Nama broker yang menerima
}

export interface PortfolioReport {
  totalCashIDR: number;
  totalInvestedIDR: number;
  currentAssetIDR: number;
  grandTotalIDR: number;
  totalProfitIDR: number;
  totalProfitPct: number;
  annualizedReturn: number | null;
  assets: Record<string, GroupedAsset>;
  sectorAllocations: SectorAllocation[];
}
