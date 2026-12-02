export type Quarter = {
  /** First day, `YYYY-MM-DD`: also the value Metabase returns for a quarter bucket. */
  start: string;
  /** Last day, `YYYY-MM-DD`. */
  end: string;
  label: string;
  year: number;
  q: number;
  days: number;
};

const pad = (n: number) => String(n).padStart(2, "0");
const DAY = 86_400_000;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function isoDay(value: string | Date): string {
  return typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

export function quarterFromStart(value: string | Date): Quarter {
  const iso = isoDay(value);
  const year = Number(iso.slice(0, 4));
  const q = Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1;
  const m0 = (q - 1) * 3; // zero-based first month
  const last = new Date(Date.UTC(year, m0 + 3, 0));
  return {
    start: `${year}-${pad(m0 + 1)}-01`,
    end: `${year}-${pad(last.getUTCMonth() + 1)}-${pad(last.getUTCDate())}`,
    label: `Q${q} ${year}`,
    year,
    q,
    days: Math.round((Date.UTC(year, m0 + 3, 1) - Date.UTC(year, m0, 1)) / DAY),
  };
}

/** Zero-based day of the quarter for a timestamp, in UTC (how Metabase buckets it). */
export function dayOfQuarter(quarter: Quarter, value: string | Date): number {
  const t = typeof value === "string" ? Date.parse(value) : value.getTime();
  const d = Math.floor((t - Date.UTC(quarter.year, (quarter.q - 1) * 3, 1)) / DAY);
  return Math.min(quarter.days - 1, Math.max(0, d));
}

export function dateOfDay(quarter: Quarter, day: number): Date {
  return new Date(Date.UTC(quarter.year, (quarter.q - 1) * 3, 1) + day * DAY);
}

/** The dashboard's window, "previous 2 years or this year", on the viewer's clock. */
export function dashboardWindow(now = new Date()): readonly [string, string] {
  const y = now.getFullYear();
  return [`${y - 2}-01-01`, `${y}-12-31`] as const;
}
