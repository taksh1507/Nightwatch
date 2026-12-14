// Design tokens mirrored from styles.css (:root) for canvas/ECharts, which cannot read CSS variables directly.
export const C = {
  background: "#F5F7F6", surface: "#FFFFFF", surface2: "#EDF3F2", sidebar: "#182226", primary: "#123C46",
  accent: "#087F8C", accentLight: "#D8EEE9", secondary: "#648DA0", text: "#172528", muted: "#647579", border: "#DFE7E5",
  success: "#16876A", warning: "#E9A23B", danger: "#D9534F", missing: "#B6C1C5", decom: "#35454E",
};
// heatmap state codes from the API: 0 missing, 1 available, 2 partial, 3 down, 4 decommissioned
export const STATE_COLORS = [C.missing, C.success, C.warning, C.danger, C.decom];
export const STATE_NAMES = ["Missing", "Available", "Partially available", "Down", "Decommissioned"];
export const VENDOR_COLORS = { ALPHA: C.accent, BRAVO: C.secondary, CHARLIE: C.primary };
export const FONT = "'Inter Variable', Inter, Geist, Manrope, system-ui, sans-serif";
