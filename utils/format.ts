/**
 * Format a numeric input string for display with thousand separators.
 * Uses Indonesian locale: dots for thousands, comma for decimals.
 *
 * "73000" → "73.000"
 * "1500000" → "1.500.000"
 * "1234567.89" → "1.234.567,89"
 * "0" → "0"
 */
export const formatNumberInput = (text: string): string => {
  if (!text) return "";

  // Step 1: Hapus SEMUA titik (.) — karena titik dari format sebelumnya adalah
  // pemisah ribuan, bukan desimal. Ini mencegah bug "5.0000" dibaca sebagai "5,0000".
  let cleaned = text.replace(/\./g, "");

  // Step 2: Hanya boleh ada digit dan koma (pemisah desimal Indonesia)
  cleaned = cleaned.replace(/[^\d,]/g, "");

  // Step 3: Maksimal satu koma — ambil bagian pertama sebagai desimal
  const commaIdx = cleaned.indexOf(",");
  if (commaIdx === -1) {
    // Tidak ada desimal — format integer dengan pemisah ribuan
    if (!cleaned) return "";
    return cleaned.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  const integerRaw = cleaned.slice(0, commaIdx);
  const decimalRaw = cleaned.slice(commaIdx + 1);

  if (!integerRaw && !decimalRaw) return "";
  if (!integerRaw) return `0,${decimalRaw}`;

  const formattedInt = integerRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decimalRaw ? `${formattedInt},${decimalRaw}` : `${formattedInt},`;
};

/**
 * Parse a formatted number string back into a JavaScript number.
 *
 * "73.000" → 73000
 * "1.234.567,89" → 1234567.89
 * "" → 0
 */
export const parseFormattedNumber = (formatted: string): number => {
  if (!formatted) return 0;
  // Remove thousand-separator dots, then replace decimal comma with dot
  const cleaned = formatted.replace(/\./g, "").replace(",", ".");
  return parseFloat(cleaned) || 0;
};
