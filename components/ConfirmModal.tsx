import { Ionicons } from "@expo/vector-icons";
import React from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../hooks/ThemeContext";

// ── TYPES ──
interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({
  visible,
  title,
  message,
  confirmText = "Konfirmasi",
  cancelText = "Batal",
  destructive = false,
  icon = "warning",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const confirmColor = destructive ? theme.lossColor : theme.profitColor;

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={[styles.overlay, { backgroundColor: theme.modalOverlay }]}>
        <View
          style={[styles.content, { backgroundColor: theme.modalBg, paddingBottom: insets.bottom + 28 }]}
        >
          {/* Drag indicator */}
          <View
            style={[styles.dragIndicator, { backgroundColor: theme.modalDrag }]}
          />

          {/* Icon */}
          <View
            style={[
              styles.iconWrap,
              {
                backgroundColor: destructive
                  ? "rgba(239,68,68,0.12)"
                  : "rgba(16,185,129,0.12)",
              },
            ]}
          >
            <Ionicons
              name={icon}
              size={32}
              color={destructive ? theme.lossColor : theme.profitColor}
            />
          </View>

          {/* Title */}
          <Text style={[styles.title, { color: theme.text }]}>{title}</Text>

          {/* Message */}
          <Text style={[styles.message, { color: theme.textSecondary }]}>
            {message}
          </Text>

          {/* Buttons */}
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={[
                styles.cancelBtn,
                {
                  borderColor: theme.outlineHalfBorder,
                },
              ]}
              onPress={onCancel}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.cancelBtnText,
                  { color: theme.outlineBtnText },
                ]}
              >
                {cancelText}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.confirmBtn,
                { backgroundColor: confirmColor },
              ]}
              onPress={onConfirm}
              activeOpacity={0.8}
            >
              <Ionicons
                name={destructive ? "trash-outline" : "checkmark-outline"}
                size={18}
                color="#FFFFFF"
                style={{ marginRight: 6 }}
              />
              <Text style={styles.confirmBtnText}>{confirmText}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  content: {
    padding: 28,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    alignItems: "center",
  },
  dragIndicator: {
    width: 40,
    height: 5,
    borderRadius: 10,
    alignSelf: "center",
    marginBottom: 24,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 12,
  },
  message: {
    fontSize: 15,
    fontWeight: "500",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  buttonRow: {
    flexDirection: "row",
    width: "100%",
    gap: 12,
  },
  cancelBtn: {
    flexGrow: 1,
    flexShrink: 0,
    borderWidth: 2,
    borderRadius: 50,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: {
    fontWeight: "800",
    fontSize: 14,
  },
  confirmBtn: {
    flex: 1.5,
    borderRadius: 50,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  confirmBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
    letterSpacing: 1,
  },
});
