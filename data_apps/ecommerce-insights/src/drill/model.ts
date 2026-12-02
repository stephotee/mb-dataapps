import type { QuarterPoint } from "../dashboard/overview";
import { dayOfQuarter, type Quarter } from "../lib/dates";

/** The most points drawn at once; above it a point stands for more than one dollar. */
const MAX_POINTS = 90_000;

export type OrderLine = {
  id: number;
  /** Zero-based day of the quarter. */
  day: number;
  /** Zero-based month of the quarter. */
  month: number;
  total: number;
  discount: number;
  quantity: number;
  title: string;
  category: string;
  vendor: string;
  state: string;
  city: string;
  source: string;
};

export type Dim = "category" | "product" | "state" | "source" | "month";
export type Focus = { dim: Dim; value: string; label: string };

export type Model = {
  quarter: Quarter;
  /** Dollars one point stands for. */
  unit: number;
  count: number;
  /** Categories, largest revenue first; a point's category is an index into this. */
  categories: string[];
  category: Uint8Array;
  /** False while the points stand for category totals only, before the order lines arrive. */
  detailed: boolean;
  lines: OrderLine[];
  /** A line's points are contiguous: its first point and how many it has. */
  lineStart: Int32Array;
  lineCount: Int32Array;
};

type LineRow = {
  ID: number | null;
  CREATED_AT: string | Date | null;
  TOTAL: number | null;
  DISCOUNT: number | null;
  QUANTITY: number | null;
  TITLE: string | null;
  CATEGORY: string | null;
  VENDOR: string | null;
  STATE: string | null;
  CITY: string | null;
  SOURCE: string | null;
};

/** Split `total` whole points across `weights`, as close to proportional as whole numbers allow. */
export function largestRemainder(weights: readonly number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) {
    return weights.map(() => 0);
  }
  const raw = weights.map((w) => (w / sum) * total);
  const floor = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - floor[i], i] as const).sort((a, b) => b[0] - a[0]);
  let rest = total - floor.reduce((a, b) => a + b, 0);
  for (let k = 0; rest > 0; k++, rest--) {
    floor[order[k % order.length][1]]++;
  }
  return floor;
}

function assemble(quarter: Quarter, unit: number, categories: string[], perCategory: number[], lines: OrderLine[], detailed: boolean): Model {
  const count = perCategory.reduce((a, b) => a + b, 0);
  const category = new Uint8Array(count);
  const lineStart = new Int32Array(lines.length);
  const lineCount = new Int32Array(lines.length);
  let cursor = 0;
  categories.forEach((name, c) => {
    const own = lines.map((line, index) => ({ line, index })).filter((entry) => entry.line.category === name);
    const share = largestRemainder(own.map((entry) => Math.max(entry.line.total, 0)), perCategory[c]);
    category.fill(c, cursor, cursor + perCategory[c]);
    let at = cursor;
    own.forEach((entry, k) => {
      lineStart[entry.index] = at;
      lineCount[entry.index] = share[k];
      at += share[k];
    });
    cursor += perCategory[c];
  });
  return { quarter, unit, count, categories, category, detailed, lines, lineStart, lineCount };
}

/** The model the dashboard's own numbers allow: one stand-in line per category. */
export function seedModel(point: QuarterPoint): Model {
  const byRevenue = [...point.byCategory].sort((a, b) => b.totals.revenue - a.totals.revenue);
  const unit = Math.max(1, Math.ceil(point.revenue / MAX_POINTS));
  const count = Math.max(1, Math.round(point.revenue / unit));
  const perCategory = largestRemainder(byRevenue.map((c) => c.totals.revenue), count);
  const lines: OrderLine[] = byRevenue.map((c, i) => ({
    id: -1 - i,
    day: 0,
    month: 0,
    total: c.totals.revenue,
    discount: 0,
    quantity: c.totals.units,
    title: "",
    category: c.name,
    vendor: "",
    state: "",
    city: "",
    source: "",
  }));
  return assemble(point.quarter, unit, byRevenue.map((c) => c.name), perCategory, lines, false);
}

/** The same points, now each belonging to one order line. Points keep their category. */
export function detailModel(seed: Model, rows: readonly LineRow[]): Model {
  const perCategory = seed.categories.map((_, c) => {
    let n = 0;
    for (let i = 0; i < seed.count; i++) {
      n += seed.category[i] === c ? 1 : 0;
    }
    return n;
  });
  const lines: OrderLine[] = rows.map((row, i) => {
    const day = row.CREATED_AT == null ? 0 : dayOfQuarter(seed.quarter, row.CREATED_AT);
    const date = new Date(Date.UTC(seed.quarter.year, (seed.quarter.q - 1) * 3, 1 + day));
    return {
      id: row.ID ?? i,
      day,
      month: date.getUTCMonth() - (seed.quarter.q - 1) * 3,
      total: row.TOTAL ?? 0,
      discount: row.DISCOUNT ?? 0,
      quantity: row.QUANTITY ?? 0,
      title: row.TITLE ?? "Unknown",
      category: row.CATEGORY ?? "Unknown",
      vendor: row.VENDOR ?? "Unknown",
      state: row.STATE ?? "Unknown",
      city: row.CITY ?? "Unknown",
      source: row.SOURCE ?? "Unknown",
    };
  });
  return assemble(seed.quarter, seed.unit, seed.categories, perCategory, lines, true);
}

export function keyOf(line: OrderLine, dim: Dim): string {
  switch (dim) {
    case "category":
      return line.category;
    case "product":
      return line.title;
    case "state":
      return line.state;
    case "source":
      return line.source;
    case "month":
      return String(line.month);
  }
}

/** Indices of the lines every focus keeps. */
export function activeLines(model: Model, focus: readonly Focus[]): number[] {
  const out: number[] = [];
  model.lines.forEach((line, index) => {
    if (focus.every((f) => keyOf(line, f.dim) === f.value)) {
      out.push(index);
    }
  });
  return out;
}

export type Totals = { revenue: number; orders: number; units: number; discount: number; points: number };

export function totalsOf(model: Model, lineIndices: readonly number[]): Totals {
  const totals = { revenue: 0, orders: 0, units: 0, discount: 0, points: 0 };
  for (const index of lineIndices) {
    const line = model.lines[index];
    totals.revenue += line.total;
    totals.units += line.quantity;
    totals.discount += line.discount;
    totals.points += model.lineCount[index];
  }
  totals.orders = lineIndices.length;
  return totals;
}

export type Group = Totals & { key: string; lines: number[] };

/** Lines grouped by a dimension, largest revenue first. */
export function groupBy(model: Model, lineIndices: readonly number[], key: (line: OrderLine) => string): Group[] {
  const byKey = new Map<string, number[]>();
  for (const index of lineIndices) {
    const k = key(model.lines[index]);
    const list = byKey.get(k);
    if (list) {
      list.push(index);
    } else {
      byKey.set(k, [index]);
    }
  }
  return [...byKey.entries()]
    .map(([k, lines]) => ({ key: k, lines, ...totalsOf(model, lines) }))
    .sort((a, b) => b.revenue - a.revenue);
}

/** For each point, the index of the order line it belongs to (−1 for a point no line claimed). */
export function lineOfPoints(model: Model): Int32Array {
  const owner = new Int32Array(model.count).fill(-1);
  model.lines.forEach((_, index) => {
    owner.fill(index, model.lineStart[index], model.lineStart[index] + model.lineCount[index]);
  });
  return owner;
}
