import { type Quarter, quarterFromStart } from "../lib/dates";

export type CategoryTotals = { revenue: number; units: number; orders: number };

export type QuarterPoint = {
  quarter: Quarter;
  revenue: number;
  /** Sum of Quantity. The dashboard's combo chart titles this series "Orders". */
  units: number;
  discount: number;
  orders: number;
  byCategory: { name: string; totals: CategoryTotals }[];
};

type Row = {
  CREATED_AT: string | Date | null;
  CATEGORY: string | null;
  revenue: number | null;
  units: number | null;
  discount: number | null;
  orders: number | null;
};

/** One point per quarter from the "quarter × category" rows, oldest first. */
export function shapeQuarters(rows: readonly Row[]): QuarterPoint[] {
  const byStart = new Map<string, QuarterPoint>();
  for (const row of rows) {
    if (row.CREATED_AT == null) {
      continue;
    }
    const quarter = quarterFromStart(row.CREATED_AT);
    let point = byStart.get(quarter.start);
    if (!point) {
      point = { quarter, revenue: 0, units: 0, discount: 0, orders: 0, byCategory: [] };
      byStart.set(quarter.start, point);
    }
    const totals = { revenue: row.revenue ?? 0, units: row.units ?? 0, orders: row.orders ?? 0 };
    point.revenue += totals.revenue;
    point.units += totals.units;
    point.orders += totals.orders;
    point.discount += row.discount ?? 0;
    point.byCategory.push({ name: row.CATEGORY ?? "Unknown", totals });
  }
  return [...byStart.values()].sort((a, b) => a.quarter.start.localeCompare(b.quarter.start));
}
