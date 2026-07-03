import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  Dimensions,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { LineChart, PieChart } from "react-native-chart-kit";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../hooks/ThemeContext";
import { usePortfolioAggregator, getWealthMetrics } from "../hooks/usePortfolioAggregator";
import { DividendRecord, GroupedAsset } from "../types/portfolio";
import DividendModal from "../components/DividendModal";

const round2 = (num: number): number => Math.round(num * 100) / 100;

const screenWidth = Dimensions.get("window").width;
const chartColorsLight = ["#111827", "#FF6B4A", "#F59E0B", "#10B981", "#3B82F6", "#8B5CF6"];
const chartColorsDark = ["#F9FAFB", "#FF6B4A", "#F59E0B", "#10B981", "#60A5FA", "#A78BFA"];

export default function PortfolioScreen() {
  const {
    report,
    rawData,
    scenarios,
    history,
    realizedTrades,
    totalRealizedPnL,
    totalRealizedPnLPct,
    dividends,
    totalDividendIncome,
    stockMeta,
    getResolvedSector,
    saveScenario,
    loading,
    error,
    refresh,
    recordDividend,
  } = usePortfolioAggregator();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDark, theme, toggleTheme } = useTheme();

  const [isBalanceVisible, setIsBalanceVisible] = useState(true);

  // MODAL STATES
  const [sectorModalVisible, setSectorModalVisible] = useState(false);
  const [wealthModalVisible, setWealthModalVisible] = useState(false);
  const [assetModalVisible, setAssetModalVisible] = useState(false);
  const [tradesModalVisible, setTradesModalVisible] = useState(false);

  // TOOLTIP STATE
  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    value: number;
    index: number;
  } | null>(null);

  const [selectedAsset, setSelectedAsset] = useState<GroupedAsset | null>(null);
  const [isEditingScenario, setIsEditingScenario] = useState(false);
  const [scenarioText, setScenarioText] = useState("");

  // DIVIDEND MODAL STATE
  const [dividendModalVisible, setDividendModalVisible] = useState(false);
  const [dividendSymbol, setDividendSymbol] = useState("");
  const [dividendQty, setDividendQty] = useState(0);

  // CHART FILTER
  const [timeFilter, setTimeFilter] = useState<"1M" | "3M" | "1Y" | "3Y" | "5Y" | "ALL">("1M");

  const getCompanyName = useCallback((symbol: string): string => {
    return stockMeta?.[symbol]?.name || symbol;
  }, [stockMeta]);

  const chartColors = useMemo(() => isDark ? chartColorsDark : chartColorsLight, [isDark]);

  // Auto-dismiss tooltip after 5s
  React.useEffect(() => {
    if (!tooltip) return;
    const timer = setTimeout(() => setTooltip(null), 5000);
    return () => clearTimeout(timer);
  }, [tooltip]);

  // ── HOOKS (must be before early returns - React Rules of Hooks) ──
  const pieChartData = useMemo(() =>
    !report ? [] : report.sectorAllocations.map((sector, index) => ({
      name: sector.sectorName.split(" ")[0],
      population: sector.allocationPct,
      color: chartColors[index % chartColors.length],
      legendFontColor: theme.textSecondary,
      legendFontSize: 12,
    })),
    [report, chartColors, theme.textSecondary],
  );

  const filteredHistory = useMemo(() => {
    if (!history || history.length === 0) return [];
    const now = new Date();
    let daysToSubtract = 0;
    if (timeFilter === "1M") daysToSubtract = 30;
    else if (timeFilter === "3M") daysToSubtract = 90;
    else if (timeFilter === "1Y") daysToSubtract = 365;
    else if (timeFilter === "3Y") daysToSubtract = 1095;
    else if (timeFilter === "5Y") daysToSubtract = 1825;
    if (daysToSubtract > 0) {
      const cutoffDate = new Date(now.getTime() - daysToSubtract * 24 * 60 * 60 * 1000)
        .toISOString().split("T")[0];
      return history.filter((h) => h.date >= cutoffDate);
    }
    return history;
  }, [history, timeFilter]);

  const wealthMetrics = useMemo(() => getWealthMetrics(filteredHistory), [filteredHistory]);

  const chartDataValues = useMemo(() => filteredHistory.map((h) => h.value), [filteredHistory]);

  const isGrowthPositive = useMemo(() =>
    chartDataValues.length >= 2
      ? chartDataValues[chartDataValues.length - 1] >= chartDataValues[0]
      : true,
    [chartDataValues],
  );

  const sparklineColor = useMemo(() => isGrowthPositive ? "#10B981" : "#EF4444", [isGrowthPositive]);

  const dateLabels = useMemo(() => {
    if (filteredHistory.length === 0) return [];
    const maxLabels = 5;
    const step = Math.max(1, Math.floor(filteredHistory.length / maxLabels));
    const months = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
    return filteredHistory.map((h, i) => {
      if (i === 0 || i === filteredHistory.length - 1 || i % step === 0) {
        const d = new Date(h.date);
        return `${months[d.getMonth()]} ${d.getDate()} ${d.getFullYear()}`;
      }
      return "";
    });
  }, [filteredHistory]);

  // Tap ANYWHERE on the chart to find nearest data point
  const handleChartTap = useCallback((evt: any) => {
    if (!filteredHistory.length || !isBalanceVisible) return;
    const { locationX } = evt.nativeEvent;
    const chartWidth = screenWidth - 48;
    const paddingRight = 64; // default paddingRight in LineChart
    const dataCount = filteredHistory.length;
    const index = Math.round(((locationX - paddingRight) * dataCount) / (chartWidth - paddingRight));
    const clampedIndex = Math.max(0, Math.min(index, dataCount - 1));
    setTooltip((prev) =>
      prev?.index === clampedIndex ? null : { x: 0, y: 0, value: chartDataValues[clampedIndex], index: clampedIndex }
    );
  }, [filteredHistory, chartDataValues, isBalanceVisible]);

  // ── LOADING SKELETON ──
  if (loading && !report) {
    const skeletonBg = isDark ? "#374151" : "#E5E7EB";
    return (
      <View style={[styles.safeArea, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Header skeleton */}
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 25 }}>
            <View style={{ width: "40%", height: 20, borderRadius: 8, backgroundColor: skeletonBg }} />
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: skeletonBg }} />
          </View>
          {/* Hero skeleton */}
          <View style={{ backgroundColor: "#FF6B4A", borderRadius: 28, padding: 24, marginBottom: 30 }}>
            <View style={{ width: "40%", height: 14, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.3)" }} />
            <View style={{ width: "70%", height: 34, borderRadius: 8, marginTop: 20, backgroundColor: "rgba(255,255,255,0.3)" }} />
            <View style={{ width: "50%", height: 14, borderRadius: 6, marginTop: 25, backgroundColor: "rgba(255,255,255,0.3)" }} />
          </View>
          {/* Chart skeleton */}
          <View style={{ borderRadius: 24, padding: 40, marginBottom: 30, alignItems: "center", backgroundColor: theme.surface }}>
            <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: skeletonBg }} />
          </View>
          {/* Asset cards skeleton */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }}>
            {[1, 2, 3, 4].map((i) => (
              <View key={i} style={{ width: "48%", borderRadius: 24, padding: 16, marginBottom: 15, backgroundColor: theme.surface }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: skeletonBg }} />
                <View style={{ width: "60%", height: 16, borderRadius: 6, marginTop: 16, backgroundColor: skeletonBg }} />
                <View style={{ width: "80%", height: 12, borderRadius: 6, marginTop: 8, backgroundColor: skeletonBg }} />
                <View style={{ width: "45%", height: 18, borderRadius: 6, marginTop: 10, backgroundColor: skeletonBg }} />
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── ERROR STATE ──
  if (error && !report) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg, paddingHorizontal: 32 }]}>
        <Ionicons name="cloud-offline-outline" size={56} color="#EF4444" />
        <Text style={{ marginTop: 16, color: theme.text, fontWeight: "800", fontSize: 18, textAlign: "center" }}>
          Gagal Memuat Data
        </Text>
        <Text style={{ marginTop: 8, color: theme.textSecondary, fontSize: 14, textAlign: "center", lineHeight: 20 }}>
          {error || "Terjadi kesalahan saat mengambil data portfolio."}
        </Text>
        <TouchableOpacity
          style={[styles.heroBtn, { marginTop: 24 }]}
          onPress={refresh}
        >
          <Text style={styles.heroBtnText}>COBA LAGI</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={{ marginTop: 16, padding: 12 }}
          onPress={() => router.push("/manage")}
        >
          <Text style={{ color: "#3B82F6", fontWeight: "700", fontSize: 14 }}>
            Atur Portfolio Manual
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!report) return null;

  // ── HELPERS ──
  const formatRp = (num: number): string => {
    if (!isBalanceVisible) return "Rp ••••••••";
    return `Rp ${num.toLocaleString("id-ID")}`;
  };

  const formatSignedRp = (num: number): string => {
    if (!isBalanceVisible) return "Rp ••••••••";
    const sign = num >= 0 ? "+" : "";
    return `${sign}Rp ${num.toLocaleString("id-ID")}`;
  };

  const formatHidden = (val: string | number): string => {
    if (!isBalanceVisible) return "••••••";
    return val.toString();
  };

  // ── CHART LABEL HELPERS ──
  const formatYLabel = (val: string): string => {
    if (!isBalanceVisible) return "";
    const num = parseFloat(val);
    if (num >= 1000000000) return `Rp${(num / 1000000000).toFixed(1)}M`;
    if (num >= 1000000) return `Rp${(num / 1000000).toFixed(1)}jt`;
    if (num >= 1000) return `Rp${(num / 1000).toFixed(0)}rb`;
    return `Rp${num}`;
  };

  const openAssetDetail = (asset: GroupedAsset) => {
    setSelectedAsset(asset);
    setScenarioText(scenarios[asset.symbol] || "");
    setIsEditingScenario(false);
    setAssetModalVisible(true);
  };

  const getBrokerBreakdown = (symbol: string) => {
    return rawData
      .map((broker) => {
        const holding = broker.holdings.find((h) => h.symbol === symbol);
        if (holding) return { brokerName: broker.broker_name, qty: holding.quantity, avgCost: holding.average_cost };
        return null;
      })
      .filter((item) => item !== null);
  };

  return (
    <View style={[styles.safeArea, { backgroundColor: theme.bg, paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading && !!report}
            onRefresh={refresh}
            tintColor="#FF6B4A"
            title="Memperbarui harga..."
            titleColor={theme.textMuted}
          />
        }
      >
        <View style={styles.header}>
          <Text style={[styles.appTitle, { color: theme.text }]}>PORTFOLIO</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <TouchableOpacity
              onPress={toggleTheme}
              style={[styles.iconBtn, { backgroundColor: theme.pillBg }]}
            >
              <Ionicons name={isDark ? "sunny-outline" : "moon-outline"} size={18} color={theme.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── HERO CARD ── */}
        <TouchableOpacity
          style={styles.heroCard}
          onPress={() => setWealthModalVisible(true)}
          activeOpacity={0.9}
        >
          <View style={styles.heroTitleRow}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={styles.heroLabel}>TOTAL ASET</Text>
              <Ionicons name="stats-chart" size={14} color="rgba(255,255,255,0.6)" style={{ marginLeft: 6 }} />
            </View>
            <TouchableOpacity onPress={() => setIsBalanceVisible(!isBalanceVisible)} style={styles.eyeBtn}>
              <Ionicons name={isBalanceVisible ? "eye-outline" : "eye-off-outline"} size={20} color="rgba(255,255,255,0.8)" />
            </TouchableOpacity>
          </View>
          <Text style={styles.heroTotal}>{formatRp(report.grandTotalIDR)}</Text>
          <View style={styles.heroFooter}>
            <View>
              <Text style={styles.heroSubLabel}>Unrealized P/L</Text>
              <Text style={styles.heroProfit}>
                {report.totalProfitIDR >= 0 && isBalanceVisible ? "+" : ""}
                {formatRp(report.totalProfitIDR)}
                {isBalanceVisible ? ` (${report.totalProfitPct}%)` : ""}
              </Text>
              {report.annualizedReturn !== null && (
                <Text style={[styles.heroSubLabel, { marginTop: 6 }]}>Return Tahunan</Text>
              )}
              {report.annualizedReturn !== null && (
                <Text style={[styles.heroProfit, { color: report.annualizedReturn >= 0 ? "#10B981" : "#EF4444" }]}>
                  {report.annualizedReturn >= 0 && isBalanceVisible ? "+" : ""}
                  {isBalanceVisible ? `${report.annualizedReturn}%` : "•••%"} p.a.
                </Text>
              )}
              {realizedTrades.length > 0 && (
                <>
                  <Text style={[styles.heroSubLabel, { marginTop: 6 }]}>Realisasi P/L (Trading)</Text>
                  <Text style={styles.heroProfit}>
                    {totalRealizedPnL >= 0 && isBalanceVisible ? "+" : ""}
                    {formatRp(totalRealizedPnL)}
                    {isBalanceVisible ? ` (${totalRealizedPnLPct}%)` : ""}
                  </Text>
                </>
              )}
              {dividends.length > 0 && (
                <>
                  <Text style={[styles.heroSubLabel, { marginTop: 6 }]}>Pendapatan Dividen</Text>
                  <Text style={[styles.heroProfit, { color: "#FBBF24" }]}>
                    {isBalanceVisible ? "+" : ""}
                    {formatRp(totalDividendIncome)}
                  </Text>
                </>
              )}
            </View>
            <TouchableOpacity style={styles.heroBtn} onPress={(e) => { e.stopPropagation(); router.push("/manage"); }}>
              <Text style={styles.heroBtnText}>KELOLA</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>

        {/* ── SECTOR CHART ── */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Alokasi Sektor</Text>
        <View style={[styles.chartCard, { backgroundColor: theme.surface }]}>
          <PieChart
            data={pieChartData}
            width={screenWidth - 48}
            height={180}
            chartConfig={{ color: (opacity = 1) => `rgba(0, 0, 0, ${opacity})` }}
            accessor={"population"}
            backgroundColor={"transparent"}
            paddingLeft={"10"}
            absolute
          />
          <TouchableOpacity style={[styles.actionPillBtn, { backgroundColor: theme.pillBg }]} onPress={() => setSectorModalVisible(true)}>
            <Text style={[styles.actionPillText, { color: theme.text }]}>LIHAT DETAIL SEKTOR</Text>
          </TouchableOpacity>
        </View>

        {/* ── REALIZED TRADES ── */}
        {realizedTrades.length > 0 && (
          <View style={[styles.realizedCard, { backgroundColor: theme.surface }]}>
            <View style={styles.realizedHeader}>
              <View>
                <Text style={[styles.realizedTitle, { color: theme.text }]}>Realisasi P&L</Text>
                <Text style={[styles.realizedSubtitle, { color: theme.textMuted }]}>{realizedTrades.length} transaksi jual</Text>
              </View>
              <TouchableOpacity style={[styles.realizedViewBtn, { backgroundColor: theme.pillBg }]} onPress={() => setTradesModalVisible(true)}>
                <Text style={[styles.realizedViewText, { color: theme.text }]}>LIHAT</Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.realizedRow, { borderTopColor: theme.border }]}>
              <Text style={[styles.realizedLabel, { color: theme.textSecondary }]}>Total Realized</Text>
              <Text style={[styles.realizedValue, { color: totalRealizedPnL >= 0 ? "#10B981" : "#EF4444" }]}>
                {formatSignedRp(totalRealizedPnL)} ({totalRealizedPnLPct}%)
              </Text>
            </View>
          </View>
        )}

        {/* ── ASSETS ── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Aset Kamu</Text>
        </View>

        <View style={styles.assetList}>
          {Object.values(report.assets).map((asset, idx) => (
            <TouchableOpacity key={idx} style={[styles.assetCard, { backgroundColor: theme.surface }]} onPress={() => openAssetDetail(asset)} activeOpacity={0.7}>
              <View style={styles.assetCardHeader}>
                <View style={[styles.iconPlaceholder, { backgroundColor: theme.pillBg }]}>
                  <Text style={[styles.iconPlaceholderText, { color: theme.iconPlaceholderText }]}>{asset.symbol.substring(0, 1)}</Text>
                </View>
                <View style={[styles.pillBedge, { backgroundColor: theme.pillBg }]}>
                  <Ionicons name={asset.profitLossPct >= 0 ? "trending-up" : "trending-down"} size={12} color={asset.profitLossPct >= 0 ? "#10B981" : "#EF4444"} />
                  <Text style={[styles.pillText, { color: asset.profitLossPct >= 0 ? "#10B981" : "#EF4444" }]}>
                    {" "}{isBalanceVisible ? `${asset.profitLossPct}%` : "•••%"}
                  </Text>
                </View>
              </View>
              <Text style={[styles.assetSymbol, { color: theme.text }]}>{asset.symbol}</Text>
              <Text style={[styles.assetSub, { color: theme.textMuted }]}>
                Qty: {formatHidden(asset.totalQuantity)} • Avg: {formatHidden(asset.averageCost)}
              </Text>
              <Text style={[styles.assetPrice, { color: theme.text }]}>{formatRp(asset.currentValueIDR)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* ── FLOATING NAV ── */}
      <View style={[styles.floatingNav, { backgroundColor: theme.navBg }]}>
        <TouchableOpacity style={[styles.navItemActive, { backgroundColor: theme.surface }]}>
          <Ionicons name="home" size={20} color={theme.text} /><Text style={[styles.navItemTextActive, { color: theme.text }]}> Beranda</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => router.push("/manage")}>
          <Ionicons name="wallet-outline" size={24} color={theme.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => refresh()}>
          <Ionicons name="refresh-outline" size={24} color={theme.textMuted} />
        </TouchableOpacity>
      </View>

      {/* ══════════ MODAL 1: WEALTH ANALYTICS ══════════ */}
      <Modal visible={wealthModalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={[styles.modalTitle, { color: theme.text }]}>Analisis Kekayaan</Text>
                <Text style={[styles.assetDetailFullName, { color: theme.textSecondary }]}>Pertumbuhan Total Aset</Text>
              </View>
              <TouchableOpacity onPress={() => setWealthModalVisible(false)} style={styles.closeBtn}>
                <Ionicons name="close-circle" size={28} color={theme.textMuted} />
              </TouchableOpacity>
            </View>
            {filteredHistory.length > 0 && (
              <View style={styles.wealthMetricsContainer}>
                <View style={[styles.wealthMetricBox, { backgroundColor: theme.inputBg }]}>
                  <Text style={[styles.wealthMetricLabel, { color: theme.textMuted }]}>Start</Text>
                  <Text style={[styles.wealthMetricValue, { color: theme.text }]}>{formatRp(wealthMetrics.startingValue)}</Text>
                </View>
                <View style={[styles.wealthMetricBox, { backgroundColor: theme.inputBg }]}>
                  <Text style={[styles.wealthMetricLabel, { color: theme.textMuted }]}>Current</Text>
                  <Text style={[styles.wealthMetricValue, { color: theme.text }]}>{formatRp(wealthMetrics.currentValue)}</Text>
                </View>
                <View style={[styles.wealthMetricBox, { backgroundColor: wealthMetrics.changeRp >= 0 ? "#ECFDF5" : "#FEF2F2" }]}>
                  <Text style={[styles.wealthMetricLabel, { color: wealthMetrics.changeRp >= 0 ? "#10B981" : "#EF4444" }]}>Return</Text>
                  <Text style={[styles.wealthMetricValue, { color: wealthMetrics.changeRp >= 0 ? "#10B981" : "#EF4444" }]}>
                    {wealthMetrics.changeRp >= 0 && isBalanceVisible ? "+" : ""}
                    {formatRp(wealthMetrics.changeRp)}
                    {isBalanceVisible ? ` (${wealthMetrics.changePct}%)` : ""}
                  </Text>
                </View>
              </View>
            )}
            <View style={{ marginVertical: 20 }}>
              <LineChart
                data={{
                  labels: dateLabels,
                  datasets: [{ data: isBalanceVisible ? chartDataValues : chartDataValues.map(() => 0) }],
                }}
                width={screenWidth - 48}
                height={220}
                withDots={true} withInnerLines={true} withOuterLines={true}
                withVerticalLabels={true} withHorizontalLabels={true} bezier
                fromZero={false}
                formatYLabel={formatYLabel}
                chartConfig={{
                  backgroundColor: theme.modalBg,
                  backgroundGradientFrom: theme.modalBg,
                  backgroundGradientTo: theme.modalBg,
                  color: () => (isBalanceVisible ? sparklineColor : theme.textMuted),
                  labelColor: () => theme.textMuted,
                  strokeWidth: 3,
                  propsForBackgroundLines: {
                    strokeDasharray: "4",
                    stroke: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)",
                    strokeWidth: 1,
                  },
                  propsForLabels: {
                    fontSize: 10,
                    fontWeight: "600",
                  },
                  propsForDots: {
                    r: "3",
                    strokeWidth: "0",
                    fill: sparklineColor,
                  },
                }}
                style={{ borderRadius: 16 }}
              />
              {/* Touch overlay — tap ANYWHERE on the chart to select nearest data point */}
              <View
                style={{ position: "absolute", top: 0, left: 0, width: screenWidth - 48, height: 220 }}
                onStartShouldSetResponder={() => true}
                onResponderRelease={handleChartTap}
              />
            </View>
            {tooltip && isBalanceVisible && filteredHistory[tooltip.index] && (
              <View style={[styles.tooltipCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.tooltipRow}>
                  <Ionicons name="calendar-outline" size={14} color={theme.textMuted} />
                  <Text style={[styles.tooltipLabel, { color: theme.textMuted }]}>
                    {" "}{filteredHistory[tooltip.index].date}
                  </Text>
                </View>
                <View style={styles.tooltipRow}>
                  <Ionicons name="wallet-outline" size={14} color={theme.textMuted} />
                  <Text style={[styles.tooltipValue, { color: theme.text }]}>
                    {" "}Rp {tooltip.value.toLocaleString("id-ID")}
                  </Text>
                </View>
              </View>
            )}
            {filteredHistory.length > 0 && (
              <View style={styles.wealthExtremesRow}>
                <View style={[styles.wealthExtremeBox, { backgroundColor: theme.inputBg }]}>
                  <Ionicons name="arrow-up-circle" size={16} color="#10B981" />
                  <Text style={[styles.wealthExtremeLabel, { color: theme.textMuted }]}> Highest</Text>
                  <Text style={[styles.wealthExtremeValue, { color: theme.text }]}>{formatRp(wealthMetrics.highest)}</Text>
                </View>
                <View style={[styles.wealthExtremeBox, { backgroundColor: theme.inputBg }]}>
                  <Ionicons name="arrow-down-circle" size={16} color="#EF4444" />
                  <Text style={[styles.wealthExtremeLabel, { color: theme.textMuted }]}> Lowest</Text>
                  <Text style={[styles.wealthExtremeValue, { color: theme.text }]}>{formatRp(wealthMetrics.lowest)}</Text>
                </View>
              </View>
            )}
            <View style={[styles.filterContainer, { backgroundColor: theme.filterBg }]}>
              {["1M", "3M", "1Y", "3Y", "5Y", "ALL"].map((filter) => (
                <TouchableOpacity
                  key={filter}
                  style={[styles.filterBtn, timeFilter === filter && { backgroundColor: theme.filterActive }]}
                  onPress={() => setTimeFilter(filter as any)}
                >
                  <Text style={[styles.filterBtnText, { color: theme.textMuted }, timeFilter === filter && { color: theme.text, fontWeight: "800" }]}>
                    {filter}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>

      {/* ══════════ MODAL 2: SECTOR DETAILS — ELEGANT ══════════ */}
      <Modal visible={sectorModalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={[styles.modalTitle, { color: theme.text }]}>Alokasi Sektor</Text>
                <Text style={{ color: theme.textMuted, fontSize: 13, fontWeight: "500", marginTop: 2 }}>
                  {report.sectorAllocations.length} sektor • {Object.keys(report.assets).length} aset
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSectorModalVisible(false)} style={styles.closeBtn}>
                <Ionicons name="close-circle" size={28} color={theme.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {report.sectorAllocations.map((sector, idx) => {
                const sectorAssets = Object.values(report.assets)
                  .filter((a) => (getResolvedSector(a.symbol)) === sector.sectorName)
                  .sort((a, b) => b.currentValueIDR - a.currentValueIDR);
                const sectorTotal = sector.totalValueIDR;
                return (
                  <View key={idx} style={[styles.secCard, { backgroundColor: theme.sectorBg, borderColor: theme.border }]}>
                    {/* Header */}
                    <View style={styles.secHeader}>
                      <View style={styles.secHeaderLeft}>
                        <Text style={[styles.secName, { color: theme.text }]}>{sector.sectorName}</Text>
                        <Text style={[styles.secPct, { color: theme.textMuted }]}>{sector.allocationPct}%</Text>
                      </View>
                      <Text style={[styles.secTotal, { color: theme.text }]}>{formatRp(sectorTotal)}</Text>
                    </View>

                    {/* Hairline divider */}
                    <View style={[styles.secDivider, { backgroundColor: theme.border }]} />

                    {/* Cash special case */}
                    {sector.sectorName === "Cash & Equivalents" ? (
                      <View style={styles.secCashRow}>
                        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
                          <Ionicons name="wallet-outline" size={16} color={theme.textMuted} style={{ marginRight: 8 }} />
                          <Text style={[styles.secAssetSym, { color: theme.text }]}>Idle Cash (IDR & USD)</Text>
                        </View>
                        <Text style={[styles.secAssetVal, { color: theme.text }]}>{formatRp(report.totalCashIDR)}</Text>
                      </View>
                    ) : (
                      sectorAssets.map((asset, aIdx) => {
                        const pctInSector = sectorTotal > 0
                          ? round2((asset.currentValueIDR / sectorTotal) * 100)
                          : 0;
                        const barWidth = pctInSector;
                        return (
                          <TouchableOpacity
                            key={aIdx}
                            style={styles.secAssetTouch}
                            onPress={() => openAssetDetail(asset)}
                            activeOpacity={0.6}
                          >
                            <View style={styles.secAssetInfo}>
                              <Text style={[styles.secAssetSym, { color: theme.text }]}>{asset.symbol}</Text>
                              <Text style={[styles.secAssetSub, { color: theme.textMuted }]} numberOfLines={1}>
                                {getCompanyName(asset.symbol)} • {formatHidden(asset.totalQuantity)} lot
                              </Text>
                            </View>
                            <View style={{ alignItems: "flex-end" }}>
                              <Text style={[styles.secAssetVal, { color: theme.text }]}>{formatRp(asset.currentValueIDR)}</Text>
                              <Text style={[styles.secAssetPct, { color: theme.textMuted }]}>{pctInSector}%</Text>
                            </View>
                            {/* Subtle hairline progress indicator */}
                            <View style={[styles.secBarTrack, { backgroundColor: theme.border }]}>
                              <View style={[styles.secBarFill, { width: `${barWidth}%`, backgroundColor: "#FF6B4A" }]} />
                            </View>
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </View>
                );
              })}
              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ══════════ MODAL 3: ASSET DETAILS ══════════ */}
      <Modal visible={assetModalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, maxHeight: "90%", paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            {selectedAsset && (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.assetDetailHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.assetDetailSymbol, { color: theme.text }]}>{selectedAsset.symbol}</Text>
                    <Text style={[styles.assetDetailFullName, { color: theme.textSecondary }]}>
                      {getCompanyName(selectedAsset.symbol)}
                    </Text>
                    <View style={[styles.assetDetailSectorBadge, { backgroundColor: theme.sectorBadgeBg }]}>
                      <Text style={[styles.assetDetailSector, { color: theme.sectorBadgeText }]}>
                        {getResolvedSector(selectedAsset.symbol)}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setAssetModalVisible(false)} style={styles.closeBtn}>
                    <Ionicons name="close-circle" size={28} color={theme.textMuted} />
                  </TouchableOpacity>
                </View>

                <View style={[styles.perfContainer, { backgroundColor: theme.sectorBg, borderColor: theme.border }]}>
                  <Text style={[styles.perfTitle, { color: theme.text }]}>Performance</Text>
                  <View style={styles.perfRow}>
                    <Text style={[styles.perfLabel, { color: theme.textSecondary }]}>Market Value</Text>
                    <Text style={[styles.perfValueBig, { color: theme.text }]}>{formatRp(selectedAsset.currentValueIDR)}</Text>
                  </View>
                  <View style={styles.perfRow}>
                    <Text style={[styles.perfLabel, { color: theme.textSecondary }]}>Total Invested</Text>
                    <Text style={[styles.perfValue, { color: theme.text }]}>{formatRp(selectedAsset.totalInvestedIDR)}</Text>
                  </View>
                  <View style={styles.perfRow}>
                    <Text style={[styles.perfLabel, { color: theme.textSecondary }]}>Unrealized P/L</Text>
                    <Text style={[styles.perfValue, { color: selectedAsset.profitLossPct >= 0 ? "#10B981" : "#EF4444", fontWeight: "bold" }]}>
                      {selectedAsset.profitLossPct >= 0 && isBalanceVisible ? "+" : ""}
                      {formatRp(selectedAsset.profitLossIDR)} ({isBalanceVisible ? `${selectedAsset.profitLossPct}%` : "•••%"})
                    </Text>
                  </View>
                  <View style={[styles.perfRow, { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10, marginTop: 5 }]}>
                    <View>
                      <Text style={[styles.perfLabel, { color: theme.textSecondary }]}>Avg Cost</Text>
                      <Text style={[styles.perfValue, { color: theme.text }]}>{formatHidden(selectedAsset.averageCost)}</Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={[styles.perfLabel, { color: theme.textSecondary }]}>Market Price</Text>
                      <Text style={[styles.perfValue, { color: theme.text }]}>{formatHidden(selectedAsset.currentPrice)}</Text>
                    </View>
                  </View>
                </View>

                <Text style={[styles.perfTitle, { color: theme.text }]}>Broker Breakdown</Text>
                <View style={styles.brokerBreakdownContainer}>
                  {getBrokerBreakdown(selectedAsset.symbol).map((b, i) => (
                    <View key={i} style={[styles.brokerRow, { borderBottomColor: theme.border }]}>
                      <View style={{ flexDirection: "row", alignItems: "center" }}>
                        <Ionicons name="briefcase" size={16} color={theme.textMuted} style={{ marginRight: 8 }} />
                        <Text style={[styles.brokerName, { color: theme.text }]}>{b?.brokerName}</Text>
                      </View>
                      <Text style={[styles.brokerQtyText, { color: theme.text }]}>
                        {formatHidden(b?.qty || 0)} lot <Text style={{ color: theme.textMuted }}>@ {formatHidden(b?.avgCost || 0)}</Text>
                      </Text>
                    </View>
                  ))}
                </View>

                {/* DIVIDEND RECORD BUTTON */}
                <View style={styles.scenarioHeaderRow}>
                  <Text style={[styles.perfTitle, { color: theme.text }]}>Dividen</Text>
                  <TouchableOpacity
                    onPress={() => {
                      setDividendSymbol(selectedAsset.symbol);
                      setDividendQty(selectedAsset.totalQuantity);
                      setDividendModalVisible(true);
                    }}
                    style={[styles.dividendRecordBtn, { backgroundColor: theme.dividendBtnBg }]}
                  >
                    <Ionicons name="gift-outline" size={14} color="#FBBF24" />
                    <Text style={{ color: "#FBBF24", fontSize: 11, fontWeight: "800", marginLeft: 4 }}>CATAT</Text>
                  </TouchableOpacity>
                </View>

                {/* DIVIDEND HISTORY */}
                {dividends.filter((d) => d.symbol === selectedAsset.symbol).length > 0 && (
                  <View style={[styles.dividendContainer, { backgroundColor: theme.sectorBg, borderColor: theme.border }]}>
                    {dividends.filter((d) => d.symbol === selectedAsset.symbol).reverse().map((div) => (
                      <View key={div.id} style={[styles.dividendRow, { borderBottomColor: theme.border }]}>
                        <View style={{ flexDirection: "row", alignItems: "center" }}>
                          <Ionicons name="gift" size={14} color="#FBBF24" style={{ marginRight: 6 }} />
                          <Text style={[styles.realizedDetailDate, { color: theme.textMuted }]}>{div.date}</Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={{ color: "#FBBF24", fontWeight: "800", fontSize: 13 }}>{formatRp(div.totalNetIDR)}</Text>
                          <Text style={[styles.realizedDetailDate, { color: theme.textMuted }]}>Bruto: {formatRp(div.totalGrossIDR)} • Pajak: {formatRp(div.taxWithheldIDR)}</Text>
                        </View>
                      </View>
                    ))}
                    <View style={[styles.dividendTotalRow, { borderTopColor: theme.border }]}>
                      <Text style={{ color: "#FBBF24", fontWeight: "700", fontSize: 13 }}>Total Dividen</Text>
                      <Text style={{ color: "#FBBF24", fontWeight: "900", fontSize: 14 }}>
                        {formatRp(dividends.filter((d) => d.symbol === selectedAsset.symbol).reduce((s, d) => s + d.totalNetIDR, 0))}
                      </Text>
                    </View>
                  </View>
                )}

                {realizedTrades.filter((t) => t.symbol === selectedAsset.symbol).length > 0 && (
                  <>
                    <Text style={[styles.perfTitle, { color: theme.text }]}>Realized Trades</Text>
                    <View style={[styles.realizedDetailContainer, { backgroundColor: theme.sectorBg, borderColor: theme.border }]}>
                      {realizedTrades.filter((t) => t.symbol === selectedAsset.symbol).map((trade) => (
                        <View key={trade.id} style={[styles.realizedDetailRow, { borderBottomColor: theme.border }]}>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                              <Text style={[styles.realizedDetailQty, { color: theme.text }]}>Jual {trade.quantity} lot</Text>
                              <Text style={[styles.realizedDetailPnL, { color: trade.realizedPnLIDR >= 0 ? "#10B981" : "#EF4444" }]}>
                                {trade.realizedPnLIDR >= 0 ? "+" : ""}{formatRp(trade.realizedPnLIDR)}
                              </Text>
                            </View>
                            <Text style={[styles.realizedDetailDate, { color: theme.textMuted }]}>
                              {trade.sellDate} • @ Rp {trade.sellPrice.toLocaleString("id-ID")}
                            </Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  </>
                )}

                <View style={styles.scenarioHeaderRow}>
                  <Text style={[styles.perfTitle, { color: theme.text }]}>My Scenario & Plan</Text>
                  <TouchableOpacity onPress={() => setIsEditingScenario(!isEditingScenario)}>
                    <Ionicons name={isEditingScenario ? "checkmark-circle" : "pencil"} size={20} color="#3B82F6" />
                  </TouchableOpacity>
                </View>
                <View style={[styles.scenarioContainer, { backgroundColor: theme.scenarioBg, borderColor: theme.scenarioBorder }]}>
                  {isEditingScenario ? (
                    <View>
                      <TextInput
                        style={[styles.scenarioInput, { backgroundColor: theme.scenarioInputBg, borderColor: theme.scenarioInputBorder, color: theme.scenarioInputText }]}
                        multiline
                        placeholder="Tulis target jual, area support, atau alasan hold..."
                        placeholderTextColor={theme.textMuted}
                        value={scenarioText}
                        onChangeText={setScenarioText}
                        autoFocus
                      />
                      <TouchableOpacity style={[styles.saveScenarioBtn, { backgroundColor: theme.saveBtnBg }]} onPress={() => { saveScenario(selectedAsset.symbol, scenarioText); setIsEditingScenario(false); }}>
                        <Text style={styles.saveScenarioBtnText}>Simpan Rencana</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text style={[styles.scenarioTextDisplay, { color: theme.scenarioText }]}>
                      {scenarios[selectedAsset.symbol] || "Belum ada rencana tertulis. Klik ikon pensil untuk membuat skenario (contoh: Target jual di area 4900)."}
                    </Text>
                  )}
                </View>
                <View style={{ height: 40 }} />
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* ══════════ DIVIDEND MODAL ══════════ */}
      <DividendModal
        visible={dividendModalVisible}
        symbol={dividendSymbol}
        quantity={dividendQty}
        isIDR={dividendSymbol.endsWith(".JK")}
        defaultTaxPct={dividendSymbol.endsWith(".JK") ? 10 : 15}
        brokerName="-"
        onClose={() => setDividendModalVisible(false)}
        onSave={async (totalGross, taxWithheld) => {
          // Find the first broker with this symbol to add cash
          const brokerEntry = rawData.find((b) =>
            b.holdings.some((h) => h.symbol === dividendSymbol),
          );
          const brokerName = brokerEntry?.broker_name || "-";
          await recordDividend(dividendSymbol, totalGross, taxWithheld, dividendSymbol.endsWith(".JK"), brokerName);
          setDividendModalVisible(false);
        }}
      />

      {/* ══════════ MODAL 4: REALIZED TRADES ══════════ */}
      <Modal visible={tradesModalVisible} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
            <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Transaksi Jual</Text>
              <TouchableOpacity onPress={() => setTradesModalVisible(false)} style={styles.closeBtn}>
                <Ionicons name="close-circle" size={28} color={theme.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={[styles.realizedSummaryBox, { backgroundColor: theme.sectorBg }]}>
                <Text style={[styles.realizedSummaryLabel, { color: theme.textSecondary }]}>Total Realisasi P/L</Text>
                <Text style={[styles.realizedSummaryValue, { color: totalRealizedPnL >= 0 ? "#10B981" : "#EF4444" }]}>
                  {formatSignedRp(totalRealizedPnL)} ({totalRealizedPnLPct}%)
                </Text>
              </View>
              {realizedTrades.slice().reverse().map((trade) => (
                <View key={trade.id} style={[styles.tradeRow, { borderBottomColor: theme.border }]}>
                  <View style={styles.tradeLeft}>
                    <View style={[styles.tradeIconBg, { backgroundColor: theme.pillBg }]}>
                      <Ionicons name="swap-horizontal" size={16} color={theme.text} />
                    </View>
                    <View>
                      <Text style={[styles.tradeSymbol, { color: theme.text }]}>{trade.symbol}</Text>
                      <Text style={[styles.tradeDate, { color: theme.textMuted }]}>{trade.sellDate}</Text>
                    </View>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={[styles.tradeQty, { color: theme.textSecondary }]}>Jual {trade.quantity} lot</Text>
                    <Text style={[styles.tradePnL, { color: trade.realizedPnLIDR >= 0 ? "#10B981" : "#EF4444" }]}>
                      {trade.realizedPnLIDR >= 0 ? "+" : ""}{formatRp(trade.realizedPnLIDR)}
                    </Text>
                  </View>
                </View>
              ))}
              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 120 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 25 },
  appTitle: { fontSize: 20, fontWeight: "900", letterSpacing: 1 },
  iconBtn: { padding: 8, borderRadius: 50 },

  heroCard: {
    backgroundColor: "#FF6B4A", borderRadius: 28, padding: 24, marginBottom: 30,
    elevation: 8, shadowColor: "#FF6B4A", shadowOpacity: 0.3, shadowRadius: 15, shadowOffset: { width: 0, height: 8 },
  },
  heroTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 5 },
  heroLabel: { color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: "700", letterSpacing: 1 },
  eyeBtn: { padding: 5 },
  heroTotal: { color: "#FFFFFF", fontSize: 34, fontWeight: "900", marginBottom: 20 },
  heroFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  heroSubLabel: { color: "rgba(255,255,255,0.8)", fontSize: 12, marginBottom: 2 },
  heroProfit: { color: "#FFFFFF", fontSize: 16, fontWeight: "bold" },
  heroBtn: { backgroundColor: "#111827", paddingVertical: 10, paddingHorizontal: 20, borderRadius: 20 },
  heroBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "bold" },

  realizedCard: { borderRadius: 24, padding: 18, marginBottom: 20, shadowColor: "#000", shadowOpacity: 0.03, shadowRadius: 10, elevation: 2 },
  realizedHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  realizedTitle: { fontSize: 16, fontWeight: "800" },
  realizedSubtitle: { fontSize: 12, fontWeight: "500", marginTop: 2 },
  realizedViewBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  realizedViewText: { fontWeight: "800", fontSize: 11, letterSpacing: 1 },
  realizedRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 12, borderTopWidth: 1 },
  realizedLabel: { fontSize: 14, fontWeight: "600" },
  realizedValue: { fontSize: 18, fontWeight: "900" },

  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10, marginBottom: 15 },
  sectionTitle: { fontSize: 18, fontWeight: "800", marginBottom: 15 },

  chartCard: { borderRadius: 24, padding: 15, paddingTop: 25, marginBottom: 30, alignItems: "center", shadowColor: "#000", shadowOpacity: 0.03, shadowRadius: 10, elevation: 2 },
  actionPillBtn: { width: "100%", borderRadius: 50, paddingVertical: 14, alignItems: "center", marginTop: 15 },
  actionPillText: { fontWeight: "800", fontSize: 12, letterSpacing: 1 },

  assetList: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  assetCard: { width: "48%", borderRadius: 24, padding: 16, marginBottom: 15, shadowColor: "#000", shadowOpacity: 0.03, shadowRadius: 10, elevation: 2 },
  assetCardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 15 },
  iconPlaceholder: { width: 40, height: 40, borderRadius: 12, justifyContent: "center", alignItems: "center" },
  iconPlaceholderText: { fontSize: 18, fontWeight: "bold" },
  pillBedge: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  pillText: { fontSize: 10, fontWeight: "bold" },
  assetSymbol: { fontSize: 16, fontWeight: "800", marginBottom: 4 },
  assetSub: { fontSize: 11, marginBottom: 8 },
  assetPrice: { fontSize: 15, fontWeight: "900" },

  floatingNav: {
    position: "absolute", bottom: 30, alignSelf: "center", borderRadius: 40,
    flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 10,
    width: "85%", justifyContent: "space-between",
    shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 15, shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  navItemActive: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 30 },
  navItemTextActive: { fontWeight: "bold", marginLeft: 6, fontSize: 14 },
  navItem: { paddingHorizontal: 16, paddingVertical: 10 },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalContent: { padding: 24, borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: "80%" },
  modalDragIndicator: { width: 40, height: 5, borderRadius: 10, alignSelf: "center", marginBottom: 20 },
  modalHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 25 },
  modalTitle: { fontSize: 22, fontWeight: "900" },
  closeBtn: { padding: 4 },

  wealthMetricsContainer: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 5 },
  wealthMetricBox: { flex: 1, borderRadius: 16, padding: 12, alignItems: "center" },
  wealthMetricLabel: { fontSize: 11, fontWeight: "700", marginBottom: 4 },
  wealthMetricValue: { fontSize: 13, fontWeight: "900", textAlign: "center" },
  wealthExtremesRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 16 },
  wealthExtremeBox: { flex: 1, flexDirection: "row", alignItems: "center", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  wealthExtremeLabel: { fontSize: 12, fontWeight: "600" },
  wealthExtremeValue: { marginLeft: "auto", fontSize: 12, fontWeight: "900" },

  tooltipCard: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    borderRadius: 12, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 16,
    marginBottom: 12,
  },
  tooltipRow: { flexDirection: "row", alignItems: "center" },
  tooltipLabel: { fontSize: 12, fontWeight: "600" },
  tooltipValue: { fontSize: 13, fontWeight: "900" },

  filterContainer: { flexDirection: "row", justifyContent: "space-between", padding: 4, borderRadius: 12 },
  filterBtn: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 8 },
  filterBtnText: { fontSize: 14, fontWeight: "600" },

  // ── SECTOR STYLES — ELEGANT ──
  secCard: {
    marginBottom: 20, borderRadius: 16, borderWidth: 1, padding: 18,
    shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, elevation: 2,
  },
  secHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 0 },
  secHeaderLeft: { flexDirection: "row", alignItems: "baseline", flex: 1, flexWrap: "wrap" },
  secName: { fontSize: 16, fontWeight: "700", letterSpacing: -0.2 },
  secPct: { fontSize: 13, fontWeight: "500", marginLeft: 8 },
  secTotal: { fontSize: 15, fontWeight: "600", marginLeft: 12 },
  secDivider: { height: 1, marginVertical: 12, opacity: 0.5 },

  secCashRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6 },

  secAssetTouch: {
    paddingVertical: 8, paddingHorizontal: 0,
    marginBottom: 2, position: "relative",
  },
  secAssetInfo: { flexDirection: "row", alignItems: "baseline", flex: 1, marginBottom: 1 },
  secAssetSym: { fontSize: 14, fontWeight: "600" },
  secAssetSub: { fontSize: 11, fontWeight: "400", marginLeft: 8, flex: 1 },
  secAssetVal: { fontSize: 14, fontWeight: "600" },
  secAssetPct: { fontSize: 11, fontWeight: "500", marginTop: 1 },

  secBarTrack: { height: 6, borderRadius: 3, marginTop: 8, overflow: "hidden" },
  secBarFill: { height: "100%", borderRadius: 3, opacity: 0.7 },

  assetDetailHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 25 },
  assetDetailSymbol: { fontSize: 26, fontWeight: "900", marginBottom: 4 },
  assetDetailFullName: { fontSize: 14, fontWeight: "600", marginBottom: 2 },
  assetDetailSectorBadge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  assetDetailSector: { fontSize: 12, fontWeight: "bold" },

  perfTitle: { fontSize: 16, fontWeight: "800", marginBottom: 10, marginTop: 10 },
  perfContainer: { padding: 16, borderRadius: 20, borderWidth: 1, marginBottom: 20 },
  perfRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  perfLabel: { fontSize: 13, fontWeight: "600" },
  perfValueBig: { fontSize: 20, fontWeight: "900" },
  perfValue: { fontSize: 15, fontWeight: "700" },

  brokerBreakdownContainer: { marginBottom: 25 },
  brokerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1 },
  brokerName: { fontSize: 15, fontWeight: "700" },
  brokerQtyText: { fontSize: 14, fontWeight: "700" },

  realizedDetailContainer: { borderRadius: 20, padding: 16, borderWidth: 1, marginBottom: 20 },
  realizedDetailRow: { paddingVertical: 10, borderBottomWidth: 1 },
  realizedDetailQty: { fontSize: 15, fontWeight: "700" },
  realizedDetailPnL: { fontSize: 15, fontWeight: "900" },
  realizedDetailDate: { fontSize: 12, marginTop: 4 },

  scenarioHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dividendRecordBtn: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10,
  },
  dividendContainer: { borderRadius: 20, padding: 16, borderWidth: 1, marginBottom: 20 },
  dividendRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1 },
  dividendTotalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 10, borderTopWidth: 1 },
  scenarioContainer: { backgroundColor: "#FFFBEB", padding: 16, borderRadius: 20, borderWidth: 1, borderColor: "#FEF3C7", marginTop: 10 },
  scenarioTextDisplay: { fontSize: 14, color: "#92400E", lineHeight: 22, fontStyle: "italic" },
  scenarioInput: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#FDE68A", borderRadius: 12, padding: 12, fontSize: 14, color: "#92400E", minHeight: 80, textAlignVertical: "top" },
  saveScenarioBtn: { backgroundColor: "#D97706", paddingVertical: 10, borderRadius: 12, alignItems: "center", marginTop: 10 },
  saveScenarioBtnText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 14 },

  realizedSummaryBox: { borderRadius: 16, padding: 16, marginBottom: 20, alignItems: "center" },
  realizedSummaryLabel: { fontSize: 13, fontWeight: "600", marginBottom: 4 },
  realizedSummaryValue: { fontSize: 24, fontWeight: "900" },
  tradeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 14, borderBottomWidth: 1 },
  tradeLeft: { flexDirection: "row", alignItems: "center" },
  tradeIconBg: { width: 36, height: 36, borderRadius: 10, justifyContent: "center", alignItems: "center", marginRight: 12 },
  tradeSymbol: { fontSize: 16, fontWeight: "800" },
  tradeDate: { fontSize: 12, marginTop: 1 },
  tradeQty: { fontSize: 13, fontWeight: "600" },
  tradePnL: { fontSize: 16, fontWeight: "900", marginTop: 2 },
});
