import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePortfolioAggregator } from "../hooks/usePortfolioAggregator";
import { useTheme } from "../hooks/ThemeContext";
import { useToast } from "../components/Toast";
import ConfirmModal from "../components/ConfirmModal";
import DividendModal from "../components/DividendModal";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { formatNumberInput, parseFormattedNumber } from "../utils/format";
import {
  generateCsv,
  parseCsv,
  generateJsonBackup,
  parseJsonBackup,
  restoreFromJsonBackup,
  restoreFromCsvImport,
} from "../utils/backup";

// ── TIPE UNTUK HASIL SEARCH ──
interface SearchResult {
  symbol: string;
  shortname: string;
  exchange: string;
  quoteType: string;
  typeDisp?: string;
}

// ── SEARCH FUNCTION ──
const searchStocks = async (query: string): Promise<SearchResult[]> => {
  if (query.length < 1) return [];
  try {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&lang=en-US&region=ID&quotesCount=8&newsCount=0`;
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!response.ok) return [];
    const data = await response.json();
    if (!data?.quotes) return [];
    return data.quotes
      .filter((q: any) => q.quoteType === "EQUITY")
      .map((q: any) => ({
        symbol: q.symbol || "",
        shortname: q.shortname || q.longname || "",
        exchange: q.exchange || "",
        quoteType: q.quoteType || "",
        typeDisp: q.typeDisp,
      }))
      .slice(0, 8);
  } catch {
    return [];
  }
};

export default function ManagePortfolioScreen() {
  const { rawData, savePortfolio, realizedTrades, recordSell, enrichStockMeta, recordDividend, history, dividends, stockMeta, scenarios, refresh } =
    usePortfolioAggregator();
  const { isDark, theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // CONFIRM MODAL STATE
  const [confirmState, setConfirmState] = useState<{
    visible: boolean;
    title: string;
    message: string;
    confirmText?: string;
    destructive?: boolean;
    icon?: any;
    onConfirm: () => void;
  } | null>(null);

  // HOLDING MODAL
  const [holdingModalVisible, setHoldingModalVisible] = useState(false);
  const [activeBrokerIdx, setActiveBrokerIdx] = useState<number | null>(null);
  const [activeHoldingIdx, setActiveHoldingIdx] = useState<number | null>(null);

  const [formSymbol, setFormSymbol] = useState("");
  const [formQty, setFormQty] = useState("");
  const [formCost, setFormCost] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // ── SEARCH STATE ──
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearchingStock, setIsSearchingStock] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<string>("");

  // ── ACCOUNT MANAGEMENT ──
  const [addAccountModalVisible, setAddAccountModalVisible] = useState(false);
  const [newAccountName, setNewAccountName] = useState("");

  const handleAddAccount = () => {
    const name = newAccountName.trim();
    if (!name) {
      showToast({ type: "error", message: "Nama akun tidak boleh kosong!" });
      return;
    }
    if (rawData.some((b) => b.broker_name.toLowerCase() === name.toLowerCase())) {
      showToast({ type: "warning", message: `Akun "${name}" sudah ada!` });
      return;
    }
    const newData = [
      ...rawData,
      { broker_name: name, cash_base: 0, cash_usd: 0, holdings: [] },
    ];
    savePortfolio(newData);
    setAddAccountModalVisible(false);
    setNewAccountName("");
  };

  const handleDeleteAccount = (brokerIdx: number) => {
    const broker = rawData[brokerIdx];
    const hasHoldings = broker.holdings.length > 0;
    const msg = hasHoldings
      ? `Akun "${broker.broker_name}" memiliki ${broker.holdings.length} aset di dalamnya. Semua data akan dihapus permanen.`
      : `Akun "${broker.broker_name}" akan dihapus permanen.`;
    setConfirmState({
      visible: true,
      title: "Hapus Akun",
      message: msg,
      confirmText: "HAPUS",
      destructive: true,
      icon: "trash-outline",
      onConfirm: () => {
        const newData = rawData.filter((_, idx) => idx !== brokerIdx);
        savePortfolio(newData);
        showToast({ type: "success", message: `Akun "${broker.broker_name}" berhasil dihapus.` });
        setConfirmState(null);
      },
    });
  };

  // CASH MODAL
  const [cashModalVisible, setCashModalVisible] = useState(false);
  const [formCashIDR, setFormCashIDR] = useState("");
  const [formCashUSD, setFormCashUSD] = useState("");

  // DIVIDEND MODAL
  const [dividendModalVisible, setDividendModalVisible] = useState(false);
  const [dividendSymbol, setDividendSymbol] = useState("");
  const [dividendQty, setDividendQty] = useState(0);
  const [dividendIsIDR, setDividendIsIDR] = useState(true);
  const [dividendBrokerName, setDividendBrokerName] = useState("");

  // SELL MODAL
  const [sellModalVisible, setSellModalVisible] = useState(false);
  const [sellBrokerIdx, setSellBrokerIdx] = useState<number | null>(null);
  const [sellSymbol, setSellSymbol] = useState("");
  const [sellSymbolIsID, setSellSymbolIsID] = useState(true);
  const [sellCurrentQty, setSellCurrentQty] = useState(0);
  const [sellCurrentAvgCost, setSellCurrentAvgCost] = useState(0);
  const [sellQty, setSellQty] = useState("");
  const [sellPrice, setSellPrice] = useState("");
  const [isSelling, setIsSelling] = useState(false);

  const formatRp = (num: number): string =>
    `Rp ${num.toLocaleString("id-ID")}`;
  const formatUSD = (num: number): string =>
    `$${num.toLocaleString("en-US")}`;

  // ── DEBOUNCED SEARCH ──
  const handleSymbolChange = useCallback((text: string) => {
    const upper = text.toUpperCase();
    setFormSymbol(upper);
    searchInputRef.current = upper;

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (upper.length < 1) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }

    searchTimeoutRef.current = setTimeout(async () => {
      const query = searchInputRef.current;
      if (query.length < 1) return;

      setIsSearchingStock(true);
      setShowSearchResults(true);
      const results = await searchStocks(query);
      if (searchInputRef.current === query) {
        setSearchResults(results);
        setIsSearchingStock(false);
      }
    }, 400);
  }, []);

  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, []);

  const selectSearchResult = (result: SearchResult) => {
    setFormSymbol(result.symbol);
    setSearchResults([]);
    setShowSearchResults(false);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (result.symbol && result.shortname) {
      enrichStockMeta(result.symbol, result.shortname);
    }
  };

  // ── HOLDING CRUD ──
  const openAddHolding = (brokerIdx: number) => {
    setActiveBrokerIdx(brokerIdx);
    setActiveHoldingIdx(null);
    setFormSymbol("");
    setFormQty("");
    setFormCost("");
    setFormError(null);
    setSearchResults([]);
    setShowSearchResults(false);
    setHoldingModalVisible(true);
  };

  const openEditHolding = (
    brokerIdx: number,
    holdingIdx: number,
    currentData: any,
  ) => {
    setActiveBrokerIdx(brokerIdx);
    setActiveHoldingIdx(holdingIdx);
    setFormSymbol(currentData.symbol);
    setFormQty(formatNumberInput(currentData.quantity.toString()));
    setFormCost(formatNumberInput(currentData.average_cost.toString()));
    setFormError(null);
    setSearchResults([]);
    setShowSearchResults(false);
    setHoldingModalVisible(true);
  };

  const [isSavingHolding, setIsSavingHolding] = useState(false);

  const handleSaveHolding = async () => {
    if (!formSymbol || !formQty || !formCost) {
      setFormError("Isi semua kolom (simbol, quantity, dan harga)!");
      return;
    }
    // Validasi lot untuk saham Indonesia (.JK)
    if (formSymbol.endsWith(".JK")) {
      const qtyNum = parseFormattedNumber(formQty);
      if (!Number.isInteger(qtyNum)) {
        setFormError("Untuk saham Indonesia, quantity harus bilangan bulat (1 lot = 100 lembar)!");
        return;
      }
    }

    setIsSavingHolding(true);
    try {
      // Dismiss keyboard before saving
      const symbol = formSymbol.toUpperCase();
      const qty = parseFormattedNumber(formQty);
      const cost = parseFormattedNumber(formCost);
      const isID = symbol.endsWith(".JK");

      let averageCostIDR: number | undefined;
      if (!isID) {
        try {
          const res = await fetch(
            "https://query1.finance.yahoo.com/v8/finance/chart/USDIDR=X?interval=1d",
            { headers: { "User-Agent": "Mozilla/5.0" } },
          );
          const data = await res.json();
          const rate = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
          if (rate && typeof rate === "number" && !isNaN(rate)) {
            averageCostIDR = cost * rate;
          }
        } catch {
          averageCostIDR = cost * 15500;
        }
      }

      const newData = [...rawData];
      const holdingObj: any = {
        symbol,
        quantity: qty,
        average_cost: cost,
      };
      if (averageCostIDR) {
        holdingObj.averageCostIDR = averageCostIDR;
      }

      if (activeHoldingIdx !== null)
        newData[activeBrokerIdx!].holdings[activeHoldingIdx] = holdingObj;
      else newData[activeBrokerIdx!].holdings.push(holdingObj);

      await savePortfolio(newData);
      setHoldingModalVisible(false);
      showToast({ type: "success", message: activeHoldingIdx !== null ? "Aset berhasil diperbarui." : "Aset baru berhasil ditambahkan." });
    } catch (e: any) {
      showToast({ type: "error", message: e.message || "Gagal menyimpan aset. Coba lagi." });
    } finally {
      setIsSavingHolding(false);
    }
  };

  const handleDeleteHolding = (brokerIdx: number, holdingIdx: number) => {
    const symbol = rawData[brokerIdx].holdings[holdingIdx].symbol;
    setConfirmState({
      visible: true,
      title: "Hapus Aset",
      message: `Yakin ingin menghapus ${symbol} dari portofolio? Data tidak bisa dikembalikan.`,
      confirmText: "HAPUS",
      destructive: true,
      icon: "trash-outline",
      onConfirm: () => {
        const newData = [...rawData];
        newData[brokerIdx].holdings.splice(holdingIdx, 1);
        savePortfolio(newData);
        showToast({ type: "success", message: `${symbol} berhasil dihapus.` });
        setConfirmState(null);
      },
    });
  };

  // ── CASH ──
  const openEditCash = (
    brokerIdx: number,
    currentCashIDR: number,
    currentCashUSD: number,
  ) => {
    setActiveBrokerIdx(brokerIdx);
    setFormCashIDR(formatNumberInput(currentCashIDR.toString()));
    setFormCashUSD(formatNumberInput(currentCashUSD.toString()));
    setCashModalVisible(true);
  };

  const handleSaveCash = () => {
    const newData = [...rawData];
    newData[activeBrokerIdx!].cash_base = parseFormattedNumber(formCashIDR);
    newData[activeBrokerIdx!].cash_usd = parseFormattedNumber(formCashUSD);
    savePortfolio(newData);
    setCashModalVisible(false);
  };

  // ── SELL ──
  const openSellModal = (
    brokerIdx: number,
    symbol: string,
    qty: number,
    avgCost: number,
  ) => {
    setSellBrokerIdx(brokerIdx);
    setSellSymbol(symbol);
    setSellSymbolIsID(symbol.endsWith(".JK"));
    setSellCurrentQty(qty);
    setSellCurrentAvgCost(avgCost);
    setSellQty("");
    setSellPrice("");
    setSellModalVisible(true);
  };

  const handleSell = async () => {
    if (!sellQty || !sellPrice) {
      showToast({ type: "error", message: "Isi quantity jual dan harga jual!" });
      return;
    }

    const qty = parseFormattedNumber(sellQty);
    const price = parseFormattedNumber(sellPrice);

    if (qty <= 0) {
      showToast({ type: "error", message: "Quantity jual harus lebih dari 0!" });
      return;
    }
    if (qty > sellCurrentQty) {
      showToast({ type: "warning", message: `Quantity jual (${qty}) melebihi kepemilikan (${sellCurrentQty})!` });
      return;
    }
    if (price <= 0) {
      showToast({ type: "error", message: "Harga jual harus lebih dari 0!" });
      return;
    }

    setIsSelling(true);
    try {
      await recordSell(sellSymbol, qty, price, sellBrokerIdx!);
      setSellModalVisible(false);
      showToast({
        type: "success",
        title: "Penjualan Tercatat",
        message: `${sellSymbol} • ${qty} lot @ ${sellSymbolIsID ? "Rp" : "$"} ${price.toLocaleString(sellSymbolIsID ? "id-ID" : "en-US")}`,
      });
    } catch (e: any) {
      showToast({ type: "error", message: e.message || "Gagal mencatat penjualan. Coba lagi." });
    } finally {
      setIsSelling(false);
    }
  };

  const quickSellFraction = (fraction: number) => {
    const qty = Math.round(sellCurrentQty * fraction * 100) / 100;
    setSellQty(formatNumberInput(qty.toString()));
  };

  const handleClearAllData = () => {
    setConfirmState({
      visible: true,
      title: "Hapus Semua Data?",
      message: `Semua akun (${rawData.length}), aset, dan riwayat transaksi akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.`,
      confirmText: "HAPUS SEMUA",
      destructive: true,
      icon: "warning",
      onConfirm: () => {
        savePortfolio([]);
        showToast({ type: "success", message: "Semua data berhasil dihapus." });
        setConfirmState(null);
      },
    });
  };

  // ── EXPORT / IMPORT ──
  const handleExportCsv = () => {
    try {
      const csv = generateCsv(rawData, realizedTrades, dividends);
      Share.share({ message: csv, title: "Portfolio Export.csv" }).catch(() => {});
    } catch { }
  };

  const [isImporting, setIsImporting] = useState(false);

  const handleImportCsv = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/csv", "text/comma-separated-values", "text/plain", "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;

      setIsImporting(true);
      const uri = result.assets[0].uri;
      const content = await FileSystem.readAsStringAsync(uri);
      const parsed = parseCsv(content);

      if (parsed.portfolio.length === 0 && parsed.trades.length === 0) {
        showToast({ type: "error", message: "File CSV tidak mengandung data portfolio yang valid." });
        setIsImporting(false);
        return;
      }

      setConfirmState({
        visible: true,
        title: "Import CSV",
        message: `Akan mengimpor ${parsed.portfolio.length} akun, ${parsed.portfolio.reduce((s, b) => s + b.holdings.length, 0)} aset, ${parsed.trades.length} transaksi, ${parsed.dividends.length} dividen.\n\nData yang ada saat ini akan DIGANTI. Lanjutkan?`,
        confirmText: "IMPORT",
        destructive: true,
        icon: "cloud-upload-outline",
        onConfirm: async () => {
          try {
            await restoreFromCsvImport(parsed.portfolio, parsed.trades, parsed.dividends);
            showToast({ type: "success", message: "CSV berhasil diimport. Memuat ulang..." });
            setConfirmState(null);
            refresh();
          } catch (e: any) {
            showToast({ type: "error", message: e.message || "Gagal import CSV." });
          } finally {
            setIsImporting(false);
          }
        },
      });
    } catch (e: any) {
      showToast({ type: "error", message: e.message || "Gagal membaca file." });
      setIsImporting(false);
    }
  };

  const handleExportJson = () => {
    try {
      const json = generateJsonBackup(
        rawData,
        history,
        realizedTrades,
        dividends,
        stockMeta,
        scenarios,
      );
      Share.share({ message: json, title: "Portfolio_Backup.json" }).catch(() => {});
    } catch { }
  };

  const handleImportJson = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;

      setIsImporting(true);
      const uri = result.assets[0].uri;
      const content = await FileSystem.readAsStringAsync(uri);
      const data = parseJsonBackup(content);

      if (!data.portfolio || data.portfolio.length === 0) {
        showToast({ type: "error", message: "File backup tidak valid." });
        setIsImporting(false);
        return;
      }

      setConfirmState({
        visible: true,
        title: "Restore Backup",
        message: `Akan merestore ${data.portfolio.length} akun, ${data.portfolio.reduce((s, b) => s + b.holdings.length, 0)} aset, ${data.history?.length || 0} data history, ${data.realizedTrades?.length || 0} transaksi, ${data.dividends?.length || 0} dividen.\n\nSEMUA data yang ada saat ini akan DIGANTI. Lanjutkan?`,
        confirmText: "RESTORE",
        destructive: true,
        icon: "cloud-download-outline",
        onConfirm: async () => {
          try {
            await restoreFromJsonBackup(data);
            showToast({ type: "success", message: "Backup berhasil direstore. Memuat ulang..." });
            setConfirmState(null);
            refresh();
          } catch (e: any) {
            showToast({ type: "error", message: e.message || "Gagal restore backup." });
          } finally {
            setIsImporting(false);
          }
        },
      });
    } catch (e: any) {
      showToast({ type: "error", message: e.message || "File backup tidak valid. Pastikan file adalah backup dari aplikasi ini." });
      setIsImporting(false);
    }
  };

  // ── REALIZED TRADES ──
  const totalRealized = realizedTrades.reduce(
    (sum, t) => sum + t.realizedPnLIDR,
    0,
  );

  // ── RENDER SEARCH ITEM ──
  const renderSearchItem = ({ item }: { item: SearchResult }) => (
    <TouchableOpacity
      style={[styles.searchItem, { borderBottomColor: theme.searchItemBorder }]}
      onPress={() => selectSearchResult(item)}
      activeOpacity={0.6}
    >
      <View style={styles.searchItemLeft}>
        <Text style={[styles.searchSymbol, { color: theme.searchSymbol }]}>{item.symbol}</Text>
        <Text style={[styles.searchName, { color: theme.searchName }]} numberOfLines={1}>
          {item.shortname}
        </Text>
      </View>
      <View style={[styles.searchItemRight, { backgroundColor: theme.searchExchangeBg }]}>
        <Text style={[styles.searchExchange, { color: theme.searchExchangeText }]}>{item.exchange}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.safeArea, { backgroundColor: theme.bg, paddingTop: insets.top + 5 }]}>
      <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: theme.backBtnBg }]}
        >
          <Ionicons name="arrow-back" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }]}>Manage Assets</Text>
        <TouchableOpacity onPress={toggleTheme} style={[styles.themeToggle, { backgroundColor: theme.pillBg }]}>
          <Ionicons name={isDark ? "sunny-outline" : "moon-outline"} size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { backgroundColor: theme.bg }]}
        showsVerticalScrollIndicator={false}
      >
        {/* REALIZED P&L BANNER */}
        {realizedTrades.length > 0 && (
          <View
            style={[
              styles.realizedBanner,
              {
                backgroundColor:
                  totalRealized >= 0 ? theme.realizedPositiveBg : theme.realizedNegativeBg,
              },
            ]}
          >
            <Ionicons
              name={
                totalRealized >= 0
                  ? "trending-up-outline"
                  : "trending-down-outline"
              }
              size={20}
              color={totalRealized >= 0 ? theme.profitColor : theme.lossColor}
            />
            <View style={{ marginLeft: 10, flex: 1 }}>
              <Text
                style={[
                  styles.realizedBannerLabel,
                  {
                    color: totalRealized >= 0 ? theme.profitColor : theme.lossColor,
                  },
                ]}
              >
                Realized P&L: {totalRealized >= 0 ? "+" : ""}Rp
                {totalRealized.toLocaleString("id-ID")}
              </Text>
              <Text style={[styles.realizedBannerSub, { color: theme.textMuted }]}>
                {realizedTrades.length} transaksi jual
              </Text>
            </View>
          </View>
        )}

        {rawData.length === 0 ? (
          /* ── EMPTY STATE ── */
          <View style={styles.emptyState}>
            <Ionicons name="wallet-outline" size={64} color={theme.textMuted} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Belum Ada Akun</Text>
            <Text style={[styles.emptySubtitle, { color: theme.textMuted }]}>
              Tambah akun broker untuk mulai mencatat portofolio kamu
            </Text>
            <TouchableOpacity
              style={[styles.addAccountHeroBtn, { backgroundColor: theme.profitColor }]}
              onPress={() => setAddAccountModalVisible(true)}
            >
              <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" />
              <Text style={styles.addAccountHeroBtnText}>TAMBAH AKUN</Text>
            </TouchableOpacity>
          </View>
        ) : rawData.map((broker, bIdx) => (
            <View key={bIdx} style={[styles.brokerCard, { backgroundColor: theme.brokerCardBg }]}>
              <View style={styles.brokerHeader}>
                <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
                  <Text style={[styles.brokerName, { color: theme.text }]} numberOfLines={1}>
                    {broker.broker_name}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleDeleteAccount(bIdx)}
                    style={[styles.deleteBrokerBtn, { backgroundColor: theme.iconBtnRedBg }]}
                  >
                    <Ionicons name="trash-outline" size={14} color={theme.lossColor} />
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  onPress={() =>
                    openEditCash(bIdx, broker.cash_base, broker.cash_usd)
                  }
                  style={[styles.editCashBtn, { backgroundColor: theme.pillBg }]}
                >
                  <Ionicons name="pencil" size={14} color={theme.text} />
                  <Text style={[styles.editCashText, { color: theme.text }]}> Cash</Text>
                </TouchableOpacity>
              </View>

            <View style={styles.cashContainer}>
              <View style={[styles.cashBox, { backgroundColor: theme.cashBoxBg, borderColor: theme.cashBoxBorder }]}>
                <Text style={[styles.cashLabel, { color: theme.textMuted }]}>IDR Cash</Text>
                <Text style={[styles.cashValue, { color: theme.text }]}>
                  {formatRp(broker.cash_base)}
                </Text>
              </View>
              <View style={[styles.cashBox, { backgroundColor: theme.cashBoxBg, borderColor: theme.cashBoxBorder }]}>
                <Text style={[styles.cashLabel, { color: theme.textMuted }]}>USD Cash</Text>
                <Text style={[styles.cashValue, { color: theme.text }]}>
                  {formatUSD(broker.cash_usd)}
                </Text>
              </View>
            </View>

            {broker.holdings.map((h, hIdx) => (
              <View key={hIdx} style={[styles.holdingRow, { borderBottomColor: theme.holdingRowBorder }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.symbolText, { color: theme.text }]}>{h.symbol}</Text>
                  <Text style={[styles.detailText, { color: theme.textMuted }]}>
                    Avg: {h.average_cost} • Qty: {h.quantity}
                  </Text>
                </View>
                <View style={styles.actionButtons}>
                  <TouchableOpacity
                    onPress={() => {
                      setDividendSymbol(h.symbol);
                      setDividendQty(h.quantity);
                      setDividendIsIDR(h.symbol.endsWith(".JK"));
                      setDividendBrokerName(broker.broker_name);
                      setDividendModalVisible(true);
                    }}
                    style={[styles.iconBtnDividend, { backgroundColor: theme.dividendBtnBg }]}
                  >
                    <Ionicons name="gift-outline" size={16} color={theme.profitColor} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      openSellModal(
                        bIdx,
                        h.symbol,
                        h.quantity,
                        h.average_cost,
                      )
                    }
                    style={[styles.iconBtnSell, { backgroundColor: theme.iconBtnSellBg }]}
                  >
                    <Ionicons
                      name="arrow-up-outline"
                      size={18}
                      color={theme.profitColor}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => openEditHolding(bIdx, hIdx, h)}
                    style={[styles.iconBtn, { backgroundColor: theme.iconBtnBg }]}
                  >
                    <Ionicons name="pencil" size={18} color={theme.text} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDeleteHolding(bIdx, hIdx)}
                    style={[styles.iconBtnRed, { backgroundColor: theme.iconBtnRedBg }]}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={18}
                      color={theme.lossColor}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            <TouchableOpacity
              style={[styles.blackPillBtn, { backgroundColor: theme.blackBtnBg }]}
              onPress={() => openAddHolding(bIdx)}
            >
              <Text style={[styles.blackPillText, { color: theme.blackBtnText }]}>TAMBAH ASET</Text>
            </TouchableOpacity>
          </View>
          ))}

        {/* ── ADD ACCOUNT BUTTON ── */}
        <TouchableOpacity
          style={[styles.addAccountBtn, { borderColor: theme.outlineBtnBorder }]}
          onPress={() => setAddAccountModalVisible(true)}
        >
          <Ionicons name="add-circle-outline" size={18} color={theme.outlineBtnText} />
          <Text style={[styles.addAccountBtnText, { color: theme.outlineBtnText }]}>TAMBAH AKUN BROKER</Text>
        </TouchableOpacity>

        {/* ── DATA EXPORT / IMPORT ── */}
        <View style={[styles.sectionHeader, { borderBottomColor: theme.border }]}>
          <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>DATA</Text>
        </View>

        {/* EXPORT CSV — untuk diolah di laptop */}
        <TouchableOpacity
          style={[styles.dataBtn, { borderColor: theme.outlineBtnBorder, opacity: rawData.length === 0 ? 0.4 : 1 }]}
          onPress={handleExportCsv}
          disabled={rawData.length === 0}
        >
          <Ionicons name="download-outline" size={18} color={theme.outlineBtnText} />
          <Text style={[styles.dataBtnText, { color: theme.outlineBtnText }]}>EXPORT CSV</Text>
          <Text style={[styles.dataBtnSub, { color: theme.textMuted }]}>Edit di Excel / Google Sheets</Text>
        </TouchableOpacity>

        {/* IMPORT CSV — round-trip dari laptop */}
        <TouchableOpacity
          style={[styles.dataBtn, { borderColor: theme.outlineBtnBorder }]}
          onPress={handleImportCsv}
          disabled={isImporting}
        >
          <Ionicons name="cloud-upload-outline" size={18} color={theme.outlineBtnText} />
          <Text style={[styles.dataBtnText, { color: theme.outlineBtnText }]}>IMPORT CSV</Text>
          <Text style={[styles.dataBtnSub, { color: theme.textMuted }]}>Data lama akan diganti</Text>
        </TouchableOpacity>

        {/* EXPORT BACKUP JSON — full backup */}
        <TouchableOpacity
          style={[styles.dataBtn, { borderColor: theme.outlineBtnBorder, opacity: rawData.length === 0 ? 0.4 : 1 }]}
          onPress={handleExportJson}
          disabled={rawData.length === 0}
        >
          <Ionicons name="cloud-download-outline" size={18} color={theme.outlineBtnText} />
          <Text style={[styles.dataBtnText, { color: theme.outlineBtnText }]}>EXPORT BACKUP</Text>
          <Text style={[styles.dataBtnSub, { color: theme.textMuted }]}>Full backup termasuk history</Text>
        </TouchableOpacity>

        {/* IMPORT BACKUP JSON — restore */}
        <TouchableOpacity
          style={[styles.dataBtn, { borderColor: theme.outlineBtnBorder }]}
          onPress={handleImportJson}
          disabled={isImporting}
        >
          <Ionicons name="cloud-download-outline" size={18} color={theme.outlineBtnText} />
          <Text style={[styles.dataBtnText, { color: theme.outlineBtnText }]}>RESTORE BACKUP</Text>
          <Text style={[styles.dataBtnSub, { color: theme.textMuted }]}>Semua data akan diganti</Text>
        </TouchableOpacity>

        {/* ── CLEAR ALL DATA ── */}
        {rawData.length > 0 && (
          <TouchableOpacity
            style={[styles.outlinePillBtn, { borderColor: theme.lossColor }]}
            onPress={handleClearAllData}
          >
            <Text style={[styles.outlinePillText, { color: theme.lossColor }]}>HAPUS SEMUA DATA</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* ═══════════════════════════════════════════
          MODAL: ADD/EDIT HOLDING (DENGAN SEARCH)
          ═══════════════════════════════════════════ */}
      <Modal
        visible={holdingModalVisible}
        animationType="slide"
        transparent={true}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.modalOverlay }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            <Text style={[styles.modalTitle, { color: theme.modalTitle }]}>
              {activeHoldingIdx !== null ? "Edit Aset" : "Aset Baru"}
            </Text>

            {/* TICKER SYMBOL + SEARCH */}
            <View style={{ height: 6 }} />
            <Text style={[styles.label, { color: theme.label }]}>
              Cari Saham (nama atau kode)
            </Text>
            <View style={styles.searchInputContainer}>
              <TextInput
                style={[
                  styles.input,
                  styles.searchInput,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.inputBorder,
                    color: theme.inputText,
                  },
                  showSearchResults && searchResults.length > 0 &&
                    styles.searchInputActive,
                ]}                  value={formSymbol}
                onChangeText={(text) => {
                  if (formError) setFormError(null);
                  handleSymbolChange(text);
                }}
                placeholder='Ketik nama atau kode, misal "Bank" atau "BBCA"'
                placeholderTextColor={theme.textMuted}
                autoCapitalize="characters"
                editable={activeHoldingIdx === null}
                onFocus={() => {
                  if (searchResults.length > 0) setShowSearchResults(true);
                }}
                onBlur={() => {
                  setTimeout(() => setShowSearchResults(false), 200);
                }}
              />
              {isSearchingStock && (
                <ActivityIndicator
                  size="small"
                  color={theme.text}
                  style={styles.searchSpinner}
                />
              )}
              {formSymbol.length > 0 && !isSearchingStock && (
                <TouchableOpacity
                  style={styles.searchClearBtn}
                  onPress={() => {
                    setFormSymbol("");
                    setSearchResults([]);
                    setShowSearchResults(false);
                  }}
                >
                  <Ionicons name="close-circle" size={18} color={theme.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            {/* SEARCH RESULTS DROPDOWN */}
            {showSearchResults && searchResults.length > 0 && (
              <View style={[styles.searchDropdown, { backgroundColor: theme.searchDropdownBg, borderColor: theme.searchDropdownBorder }]}>
                <FlatList
                  data={searchResults}
                  renderItem={renderSearchItem}
                  keyExtractor={(item) => item.symbol}
                  keyboardShouldPersistTaps="handled"
                  style={styles.searchList}
                  nestedScrollEnabled
                />
              </View>
            )}

            {/* No results */}
            {showSearchResults &&
              !isSearchingStock &&
              searchResults.length === 0 &&
              formSymbol.length >= 2 && (
                <View style={[styles.noResultsBox, { backgroundColor: theme.noResultsBg }]}>
                  <Ionicons
                    name="search-outline"
                    size={16}
                    color={theme.textMuted}
                  />
                  <Text style={[styles.noResultsText, { color: theme.textMuted }]}>
                    Tidak ditemukan untuk "{formSymbol}"
                  </Text>
                </View>
              )}

            <View style={styles.rowInputs}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.label, { color: theme.label }]}>Quantity (lot)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
                  value={formQty}
                  onChangeText={(text) => {
                    if (formError) setFormError(null);
                    setFormQty(formatNumberInput(text));
                  }}
                  placeholder="0"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: theme.label }]}>Avg Cost</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
                  value={formCost}
                  onChangeText={(text) => {
                    if (formError) setFormError(null);
                    setFormCost(formatNumberInput(text));
                  }}
                  placeholder="0"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="numeric"
                />
              </View>
            </View>

            {/* ── INLINE ERROR BANNER ── */}
            {formError && (
              <View style={[styles.formErrorBanner, { backgroundColor: isDark ? 'rgba(239,68,68,0.15)' : '#FEF2F2', borderColor: theme.lossColor }]}>
                <Ionicons name="alert-circle" size={16} color={theme.lossColor} />
                <Text style={[styles.formErrorText, { color: theme.lossColor }]}>{formError}</Text>
              </View>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.outlinePillBtnHalf, { borderColor: theme.outlineHalfBorder }]}
                onPress={() => setHoldingModalVisible(false)}
              >
                <Text style={[styles.outlinePillText, { color: theme.outlineBtnText }]}>BATAL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.blackPillBtnHalf, { backgroundColor: isSavingHolding ? theme.textMuted : theme.blackBtnBg }]}
                onPress={handleSaveHolding}
                disabled={isSavingHolding}
              >
                <Text style={[styles.blackPillText, { color: theme.blackBtnText }]}>
                  {isSavingHolding ? "MENYIMPAN..." : "SIMPAN"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── MODAL: EDIT CASH ── */}
      <Modal
        visible={cashModalVisible}
        animationType="slide"
        transparent={true}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.modalOverlay }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            <Text style={[styles.modalTitle, { color: theme.modalTitle }]}>Edit Saldo Kas</Text>

            <Text style={[styles.label, { color: theme.label }]}>IDR Balance</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
              value={formCashIDR}
              onChangeText={(text) => setFormCashIDR(formatNumberInput(text))}
              placeholder="0"
              placeholderTextColor={theme.textMuted}
              keyboardType="numeric"
            />

            <Text style={[styles.label, { color: theme.label }]}>USD Balance</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
              value={formCashUSD}
              onChangeText={(text) => setFormCashUSD(formatNumberInput(text))}
              placeholder="0.00"
              placeholderTextColor={theme.textMuted}
              keyboardType="numeric"
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.outlinePillBtnHalf, { borderColor: theme.outlineHalfBorder }]}
                onPress={() => setCashModalVisible(false)}
              >
                <Text style={[styles.outlinePillText, { color: theme.outlineBtnText }]}>BATAL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.blackPillBtnHalf, { backgroundColor: theme.blackBtnBg }]}
                onPress={handleSaveCash}
              >
                <Text style={[styles.blackPillText, { color: theme.blackBtnText }]}>SIMPAN</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── MODAL: SELL ASSET ── */}
      <Modal
        visible={sellModalVisible}
        animationType="slide"
        transparent={true}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.modalOverlay }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            <Text style={[styles.modalTitle, { color: theme.modalTitle }]}>Jual {sellSymbol}</Text>

            <View style={[styles.sellInfoBox, { backgroundColor: theme.sellInfoBg, borderColor: theme.sellInfoBorder }]}>
              <View style={styles.sellInfoRow}>
                <Text style={[styles.sellInfoLabel, { color: theme.sellInfoLabel }]}>Kepemilikan</Text>
                <Text style={[styles.sellInfoValue, { color: theme.sellInfoValue }]}>
                  {sellCurrentQty} lot
                </Text>
              </View>
              <View style={styles.sellInfoRow}>
                <Text style={[styles.sellInfoLabel, { color: theme.sellInfoLabel }]}>
                  Harga Beli Rata-rata
                </Text>
                <Text style={[styles.sellInfoValue, { color: theme.sellInfoValue }]}>
                  Rp {sellCurrentAvgCost.toLocaleString("id-ID")}
                </Text>
              </View>
            </View>

            <Text style={[styles.label, { color: theme.label }]}>Quantity Jual (lot)</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
              value={sellQty}
              onChangeText={(text) => setSellQty(formatNumberInput(text))}
              placeholder="0"
              placeholderTextColor={theme.textMuted}
              keyboardType="numeric"
            />

            <View style={styles.quickSellRow}>
              {[0.25, 0.5, 0.75, 1.0].map((fraction) => (
                <TouchableOpacity
                  key={fraction}
                  style={[styles.quickSellBtn, { backgroundColor: theme.quickSellBtnBg }]}
                  onPress={() => quickSellFraction(fraction)}
                >
                  <Text style={[styles.quickSellText, { color: theme.quickSellText }]}>
                    {fraction * 100}%
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { color: theme.label }]}>
              Harga Jual{" "}
              {sellSymbolIsID ? "(per lembar)" : "(per unit USD)"}
            </Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
              value={sellPrice}
              onChangeText={(text) => setSellPrice(formatNumberInput(text))}
              placeholder="0"
              placeholderTextColor={theme.textMuted}
              keyboardType="numeric"
            />

            {sellQty && sellPrice && (
              <View style={[styles.sellEstimateBox, { backgroundColor: theme.estimateBoxBg }]}>
                <Text style={[styles.estimateTitle, { color: theme.textMuted }]}>
                  Estimasi Realized P&L
                </Text>
                <Text style={[styles.estimateLabel, { color: theme.profitColor }]}>Total Diterima</Text>
                <Text style={[styles.estimateValue, { color: theme.profitColor }]}>
                  {sellSymbolIsID
                    ? `Rp ${(parseFormattedNumber(sellQty) * 100 * parseFormattedNumber(sellPrice)).toLocaleString("id-ID")}`
                    : `$${(parseFormattedNumber(sellQty) * parseFormattedNumber(sellPrice)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </Text>
              </View>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.outlinePillBtnHalf, { borderColor: theme.outlineHalfBorder }]}
                onPress={() => setSellModalVisible(false)}
              >
                <Text style={[styles.outlinePillText, { color: theme.outlineBtnText }]}>BATAL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.blackPillBtnHalf,
                  {
                    backgroundColor: isSelling ? theme.textMuted : theme.profitColor,
                  },
                ]}
                onPress={handleSell}
                disabled={isSelling}
              >
                <Text style={[styles.blackPillText, { color: theme.blackBtnText }]}>
                  {isSelling ? "MENJUAL..." : "KONFIRMASI JUAL"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── MODAL: ADD ACCOUNT ── */}
      <Modal
        visible={addAccountModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setAddAccountModalVisible(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: theme.modalOverlay }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            <Text style={[styles.modalTitle, { color: theme.modalTitle }]}>Tambah Akun Baru</Text>

            <Text style={[styles.label, { color: theme.label }]}>Nama Akun Broker</Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
              value={newAccountName}
              onChangeText={setNewAccountName}
              placeholder='Contoh: "IPOT", "Mirae", "DBS Vickers"'
              placeholderTextColor={theme.textMuted}
              autoFocus
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.outlinePillBtnHalf, { borderColor: theme.outlineHalfBorder }]}
                onPress={() => {
                  setAddAccountModalVisible(false);
                  setNewAccountName("");
                }}
              >
                <Text style={[styles.outlinePillText, { color: theme.outlineBtnText }]}>BATAL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.blackPillBtnHalf, { backgroundColor: theme.profitColor }]}
                onPress={handleAddAccount}
              >
                <Text style={[styles.blackPillText, { color: theme.blackBtnText }]}>TAMBAH</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── DIVIDEND MODAL ── */}
      <DividendModal
        visible={dividendModalVisible}
        symbol={dividendSymbol}
        quantity={dividendQty}
        isIDR={dividendIsIDR}
        defaultTaxPct={dividendIsIDR ? 10 : 15}
        brokerName={dividendBrokerName}
        onClose={() => setDividendModalVisible(false)}
        onSave={async (totalGross, taxWithheld) => {
          try {
            await recordDividend(dividendSymbol, totalGross, taxWithheld, dividendIsIDR, dividendBrokerName);
            setDividendModalVisible(false);
            showToast({
              type: "success",
              title: "Dividen Tercatat",
              message: `${dividendSymbol} • Rp ${Math.round(totalGross - taxWithheld).toLocaleString("id-ID")} nett`,
            });
          } catch {
            showToast({ type: "error", message: "Gagal mencatat dividen." });
          }
        }}
      />

      {/* ── CONFIRM MODAL ── */}
      <ConfirmModal
        visible={confirmState?.visible ?? false}
        title={confirmState?.title ?? ""}
        message={confirmState?.message ?? ""}
        confirmText={confirmState?.confirmText}
        cancelText="BATAL"
        destructive={confirmState?.destructive ?? false}
        icon={confirmState?.icon}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { padding: 8, borderRadius: 50 },
  themeToggle: { padding: 8, borderRadius: 50 },
  title: { fontSize: 18, fontWeight: "800" },

  // ── EMPTY STATE ──
  emptyState: { alignItems: "center", paddingVertical: 60, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 22, fontWeight: "900", marginTop: 20, marginBottom: 8 },
  emptySubtitle: { fontSize: 14, fontWeight: "500", textAlign: "center", lineHeight: 20, marginBottom: 30 },
  addAccountHeroBtn: {
    flexDirection: "row", alignItems: "center", paddingVertical: 16, paddingHorizontal: 32,
    borderRadius: 50, gap: 8,
  },
  addAccountHeroBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14, letterSpacing: 1 },

  // ── ACCOUNT MANAGEMENT ──
  deleteBrokerBtn: {
    padding: 6, borderRadius: 50, marginLeft: 8,
  },
  addAccountBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderRadius: 50, paddingVertical: 16, gap: 8,
    marginBottom: 16,
  },
  addAccountBtnText: { fontWeight: "800", fontSize: 13, letterSpacing: 1 },



  // ── DATA SECTION ──
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    marginTop: 4,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  dataBtn: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    borderWidth: 1.5,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 18,
    marginBottom: 10,
    gap: 8,
  },
  dataBtnText: {
    fontWeight: "800",
    fontSize: 13,
    letterSpacing: 0.5,
  },
  dataBtnSub: {
    fontSize: 11,
    fontWeight: "500",
    width: "100%",
    marginLeft: 26,
  },

  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },

  // REALIZED BANNER
  realizedBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 20,
    marginBottom: 16,
  },
  realizedBannerLabel: {
    fontSize: 15,
    fontWeight: "800",
  },
  realizedBannerSub: {
    fontSize: 12,
    marginTop: 2,
  },

  brokerCard: {
    borderRadius: 30,
    padding: 24,
    marginBottom: 20,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 15,
    elevation: 3,
  },
  brokerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  brokerName: { fontSize: 20, fontWeight: "900" },
  editCashBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  editCashText: { fontSize: 12, fontWeight: "800" },

  cashContainer: { flexDirection: "row", gap: 10, marginBottom: 20 },
  cashBox: {
    flex: 1,
    padding: 15,
    borderRadius: 20,
    borderWidth: 1,
  },
  cashLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
  },
  cashValue: { fontSize: 16, fontWeight: "800" },

  holdingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 15,
    borderBottomWidth: 1,
  },
  symbolText: {
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 2,
  },
  detailText: { fontSize: 13, fontWeight: "500" },
  actionButtons: { flexDirection: "row", gap: 6 },
  iconBtn: { padding: 10, borderRadius: 50 },
  iconBtnRed: { padding: 10, borderRadius: 50 },
  iconBtnSell: { padding: 10, borderRadius: 50 },
  iconBtnDividend: { padding: 8, borderRadius: 50 },

  blackPillBtn: {
    borderRadius: 50,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 20,
  },
  blackPillText: {
    fontWeight: "800",
    fontSize: 14,
  },
  outlinePillBtn: {
    backgroundColor: "transparent",
    borderWidth: 2,
    borderRadius: 50,
    paddingVertical: 16,
    alignItems: "center",
    marginBottom: 20,
  },
  outlinePillText: {
    fontWeight: "800",
    fontSize: 14,
  },

  // MODAL COMMON
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  modalContent: {
    padding: 24,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    maxHeight: "85%",
  },
  modalDragIndicator: {
    width: 40,
    height: 5,
    borderRadius: 10,
    alignSelf: "center",
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 25,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
    fontSize: 16,
    fontWeight: "600",
  },
  // ── INLINE FORM ERROR ──
  formErrorBanner: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 8,
    marginBottom: 4,
  },
  formErrorText: {
    fontSize: 13,
    fontWeight: "600",
    marginLeft: 8,
    flex: 1,
  },

  rowInputs: { flexDirection: "row" },
  modalActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 10,
  },
  outlinePillBtnHalf: {
    flexGrow: 1,
    flexShrink: 0,
    borderWidth: 2,
    borderRadius: 50,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  blackPillBtnHalf: {
    flexGrow: 1,
    flexShrink: 0,
    borderRadius: 50,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: "center",
  },

  // ── SEARCH ──
  searchInputContainer: {
    position: "relative",
    marginBottom: 0,
  },
  searchInput: {
    paddingRight: 44,
    marginBottom: 0,
  },
  searchInputActive: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    marginBottom: 0,
  },
  searchSpinner: {
    position: "absolute",
    right: 16,
    top: 18,
  },
  searchClearBtn: {
    position: "absolute",
    right: 16,
    top: 18,
    padding: 2,
  },
  searchDropdown: {
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    maxHeight: 300,
    marginBottom: 16,
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  searchList: {
    maxHeight: 300,
  },
  searchItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  searchItemLeft: {
    flex: 1,
    marginRight: 12,
  },
  searchSymbol: {
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 2,
  },
  searchName: {
    fontSize: 13,
    fontWeight: "500",
  },
  searchItemRight: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  searchExchange: {
    fontSize: 11,
    fontWeight: "700",
  },
  noResultsBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    marginBottom: 16,
    borderRadius: 16,
  },
  noResultsText: {
    fontSize: 13,
    fontWeight: "500",
    marginLeft: 8,
  },

  // SELL MODAL
  sellInfoBox: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
  },
  sellInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  sellInfoLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
  sellInfoValue: {
    fontSize: 14,
    fontWeight: "800",
  },
  quickSellRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 20,
    marginTop: -10,
  },
  quickSellBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  quickSellText: {
    fontSize: 12,
    fontWeight: "700",
  },
  sellEstimateBox: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
    alignItems: "center",
  },
  estimateTitle: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 4,
  },
  estimateLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  estimateValue: {
    fontSize: 20,
    fontWeight: "900",
  },
});
