export const fmtInt = (v: number) => Math.round(v).toLocaleString("en-US");
export const fmtUSD = (v: number) => "$" + fmtInt(v);
export const fmtUSD2 = (v: number) =>
  "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 5746 → "5.7k", 332 → "332" (the compact style Metabase uses for value labels). */
export const fmtCompact = (v: number) => (Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + "k" : String(Math.round(v)));
export const fmtShare = (part: number, whole: number, digits = 0) =>
  whole > 0 ? ((part / whole) * 100).toFixed(digits) + "%" : "–";
export const plural = (n: number, one: string, many = one + "s") => `${fmtInt(n)} ${n === 1 ? one : many}`;
