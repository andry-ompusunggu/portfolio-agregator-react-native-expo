import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../hooks/ThemeContext";
import { formatNumberInput, parseFormattedNumber } from "../utils/format";

interface Props {
  visible: boolean;
  symbol: string;
  quantity: number;          // Jumlah lot untuk ID, unit untuk US
  isIDR: boolean;
  defaultTaxPct: number;     // 10 untuk ID, 15 untuk US
  brokerName: string;
  onClose: () => void;
  onSave: (totalGross: number, taxWithheld: number) => Promise<void>;
}

export default function DividendModal({
  visible,
  symbol,
  quantity,
  isIDR,
  defaultTaxPct,
  brokerName,
  onClose,
  onSave,
}: Props) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const [dividendPerUnit, setDividendPerUnit] = useState("");
  const [taxPct, setTaxPct] = useState(defaultTaxPct.toString());
  const [isSaving, setIsSaving] = useState(false);

  const perUnit = parseFormattedNumber(dividendPerUnit);
  const taxRate = parseFormattedNumber(taxPct);
  const isPerLembar = isIDR; // ID stocks: dividen per lembar (bukan per lot)

  const totalGross = isIDR
    ? perUnit * quantity * 100  // lot × 100 lembar × dividen per lembar
    : perUnit * quantity;       // unit × dividen per unit

  const taxWithheld = (totalGross * taxRate) / 100;
  const totalNet = totalGross - taxWithheld;

  const handleSave = async () => {
    if (perUnit <= 0) return;
    setIsSaving(true);
    try {
      await onSave(totalGross, taxWithheld);
      setDividendPerUnit("");
      setTaxPct(defaultTaxPct.toString());
    } finally {
      setIsSaving(false);
    }
  };

  // Jika belum ada input, hide preview
  const showPreview = perUnit > 0;

  return (
    <Modal visible={visible} animationType="slide" transparent={true}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 24 }]}>
          <View style={[styles.modalDragIndicator, { backgroundColor: theme.modalDrag }]} />

          {/* Header */}
          <View style={styles.modalHeaderRow}>
            <View>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Catat Dividen</Text>
              <Text style={[styles.modalSubtitle, { color: theme.textMuted }]}>
                {symbol} • {brokerName}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close-circle" size={28} color={theme.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Info box */}
          <View style={[styles.infoBox, { backgroundColor: theme.sectorBg, borderColor: theme.border }]}>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: theme.textMuted }]}>Quantity</Text>
              <Text style={[styles.infoValue, { color: theme.text }]}>
                {quantity} {isIDR ? "lot" : "unit"}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: theme.textMuted }]}>Pajak</Text>
              <Text style={[styles.infoValue, { color: theme.text }]}>
                {isIDR ? "PPh Final 10%" : "WHT "}{defaultTaxPct}%
              </Text>
            </View>
          </View>

          {/* Input */}
          <Text style={[styles.label, { color: theme.text }]}>
            Dividen per {isIDR ? "lembar" : "unit"} (bruto)
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
            value={dividendPerUnit}
            onChangeText={(text) => setDividendPerUnit(formatNumberInput(text))}
            placeholder={isIDR ? "Contoh: 198" : "Contoh: 0.85"}
            placeholderTextColor={theme.textMuted}
            keyboardType="numeric"
            autoFocus
          />

          <Text style={[styles.label, { color: theme.text }]}>Pajak (%)</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.inputText }]}
            value={taxPct}
            onChangeText={(text) => setTaxPct(formatNumberInput(text))}
            placeholder={isIDR ? "10" : "15"}
            placeholderTextColor={theme.textMuted}
            keyboardType="numeric"
          />

          {/* Preview */}
          {showPreview && (
            <View style={[styles.previewBox, { backgroundColor: theme.sectorBg, borderColor: theme.profitColor }]}>
              <Text style={[styles.previewTitle, { color: theme.textMuted }]}>Ringkasan Dividen</Text>
              <View style={styles.previewRow}>
                <Text style={[styles.previewLabel, { color: theme.textMuted }]}>Bruto</Text>
                <Text style={[styles.previewValue, { color: theme.text }]}>
                  Rp {Math.round(totalGross).toLocaleString("id-ID")}
                </Text>
              </View>
              <View style={styles.previewRow}>
                <Text style={[styles.previewLabel, { color: theme.textMuted }]}>Pajak ({taxRate}%)</Text>
                <Text style={[styles.previewValue, { color: "#EF4444" }]}>
                  -Rp {Math.round(taxWithheld).toLocaleString("id-ID")}
                </Text>
              </View>
              <View style={[styles.previewDivider, { backgroundColor: theme.border }]} />
              <View style={styles.previewRow}>
                <Text style={[styles.previewLabel, { color: theme.profitColor, fontWeight: "700" }]}>Nett Diterima</Text>
                <Text style={[styles.previewValue, { color: theme.profitColor, fontWeight: "900", fontSize: 18 }]}>
                  Rp {Math.round(totalNet).toLocaleString("id-ID")}
                </Text>
              </View>
            </View>
          )}

          {/* Actions */}
          <View style={styles.modalActions}>
            <TouchableOpacity
              style={[styles.outlineBtn, { borderColor: theme.border }]}
              onPress={onClose}
            >
              <Text style={[styles.outlineBtnText, { color: theme.textMuted }]}>BATAL</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: perUnit > 0 ? theme.profitColor : theme.textMuted }]}
              onPress={handleSave}
              disabled={perUnit <= 0 || isSaving}
            >
              <Text style={styles.saveBtnText}>
                {isSaving ? "MENYIMPAN..." : "SIMPAN DIVIDEN"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalContent: { padding: 24, borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: "85%" },
  modalDragIndicator: { width: 40, height: 5, borderRadius: 10, alignSelf: "center", marginBottom: 20 },
  modalHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 25 },
  modalTitle: { fontSize: 22, fontWeight: "900" },
  modalSubtitle: { fontSize: 13, fontWeight: "500", marginTop: 2 },
  closeBtn: { padding: 4 },

  infoBox: { borderRadius: 16, padding: 14, borderWidth: 1, marginBottom: 20 },
  infoRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  infoLabel: { fontSize: 13, fontWeight: "600" },
  infoValue: { fontSize: 13, fontWeight: "800" },

  label: { fontSize: 14, fontWeight: "700", marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 20, padding: 16, marginBottom: 20, fontSize: 16, fontWeight: "600" },

  previewBox: { borderRadius: 16, padding: 16, borderWidth: 1, marginBottom: 20 },
  previewTitle: { fontSize: 12, fontWeight: "700", marginBottom: 10, textTransform: "uppercase", letterSpacing: 1 },
  previewRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  previewLabel: { fontSize: 13, fontWeight: "600" },
  previewValue: { fontSize: 14, fontWeight: "800" },
  previewDivider: { height: 1, marginVertical: 8 },

  modalActions: { flexDirection: "row", gap: 12 },
  outlineBtn: { flex: 1, borderWidth: 2, borderRadius: 50, paddingVertical: 16, alignItems: "center" },
  outlineBtnText: { fontWeight: "800", fontSize: 13, letterSpacing: 1 },
  saveBtn: { flex: 1, borderRadius: 50, paddingVertical: 16, alignItems: "center" },
  saveBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13, letterSpacing: 1 },
});
