import { Ionicons } from "@expo/vector-icons";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../hooks/ThemeContext";

// ── TYPES ──
type ToastType = "success" | "error" | "warning" | "info";

interface ToastConfig {
  type: ToastType;
  title?: string;
  message: string;
  durationMs?: number;
}

interface ToastContextValue {
  showToast: (config: ToastConfig) => void;
}

// ── TOAST TYPE STYLING ──
const TOAST_STYLES: Record<
  ToastType,
  { icon: keyof typeof Ionicons.glyphMap; bg: string; border: string }
> = {
  success: { icon: "checkmark-circle", bg: "#065F46", border: "#10B981" },
  error: { icon: "alert-circle", bg: "#7F1D1D", border: "#EF4444" },
  warning: { icon: "warning", bg: "#78350F", border: "#F59E0B" },
  info: { icon: "information-circle", bg: "#1E3A5F", border: "#3B82F6" },
};

// ── CONTEXT ──
const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export const useToast = () => useContext(ToastContext);

// ── PROVIDER ──
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();

  const [currentToast, setCurrentToast] = useState<ToastConfig | null>(null);
  const slideAnim = useRef(new Animated.Value(120)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const animateIn = useCallback(() => {
    slideAnim.setValue(120);
    opacityAnim.setValue(0);
    Animated.parallel([
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        damping: 15,
        stiffness: 150,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [slideAnim, opacityAnim]);

  const animateOut = useCallback(
    (onDone?: () => void) => {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 120,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => {
        setCurrentToast(null);
        onDone?.();
      });
    },
    [slideAnim, opacityAnim],
  );

  const showToast = useCallback(
    (config: ToastConfig) => {
      if (timerRef.current) clearTimeout(timerRef.current);

      setCurrentToast(config);

      // Wait for state to propagate, then animate in
      requestAnimationFrame(() => {
        animateIn();
      });

      const duration = config.durationMs ?? 3500;
      timerRef.current = setTimeout(() => {
        animateOut();
      }, duration);
    },
    [animateIn, animateOut],
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const dismissToast = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    animateOut();
  }, [animateOut]);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      {/* ── TOAST RENDER ── */}
      {currentToast && (
        <Animated.View
          style={[
            styles.toastContainer,
            {
              bottom: insets.bottom + 20,
              backgroundColor: TOAST_STYLES[currentToast.type].bg,
              borderColor: TOAST_STYLES[currentToast.type].border,
              transform: [{ translateY: slideAnim }],
              opacity: opacityAnim,
            },
          ]}
        >
          <View style={styles.toastContent}>
            <View style={styles.toastIconWrap}>
              <Ionicons
                name={TOAST_STYLES[currentToast.type].icon}
                size={22}
                color={TOAST_STYLES[currentToast.type].border}
              />
            </View>
            <View style={styles.toastTextWrap}>
              {currentToast.title && (
                <Text style={styles.toastTitle}>{currentToast.title}</Text>
              )}
              <Text
                style={[
                  styles.toastMessage,
                  currentToast.title && styles.toastMessageWithTitle,
                ]}
                numberOfLines={2}
              >
                {currentToast.message}
              </Text>
            </View>
            <TouchableOpacity
              onPress={dismissToast}
              style={styles.toastCloseBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={18} color="rgba(255,255,255,0.7)" />
            </TouchableOpacity>
          </View>

          {/* Progress bar at bottom */}
          <View
            style={[
              styles.toastProgress,
              { backgroundColor: TOAST_STYLES[currentToast.type].border },
            ]}
          />
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

// ── STYLES ──
const styles = StyleSheet.create({
  toastContainer: {
    position: "absolute",
    left: 16,
    right: 16,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 20,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 },
    overflow: "hidden",
  },
  toastContent: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  toastIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.25)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  toastTextWrap: {
    flex: 1,
    marginRight: 8,
  },
  toastTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  toastMessage: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 19,
  },
  toastMessageWithTitle: {
    fontSize: 13,
    marginTop: 2,
  },
  toastCloseBtn: {
    padding: 4,
  },
  toastProgress: {
    height: 3,
    width: "100%",
    opacity: 0.6,
  },
});
