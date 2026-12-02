import { MONTHS, dateOfDay } from "../lib/dates";
import { fmtInt, fmtShare, fmtUSD, fmtUSD2 } from "../lib/format";

import { type Dim, type Focus, type Group, type Model, type OrderLine, activeLines, groupBy, keyOf, totalsOf } from "./model";

/**
 * Layouts: each lens turns the same points into a different shape. A point never changes what it is
 * (a dollar of one order) or its color (its product category); only where it sits.
 */

export type LensKey = "bar" | "category" | "product" | "state" | "time" | "source" | "orders";
export type Rect = { x: number; y: number; w: number; h: number };
export type Stage = { width: number; height: number; viz: Rect; bar: Rect };

export type Tip = { title: string; rows: [string, string][]; hint?: string };
export type Region = {
  id: string;
  shape: ({ type: "rect" } & Rect) | { type: "circle"; cx: number; cy: number; r: number };
  focus?: Focus;
  tip: Tip;
};
export type Label = {
  id: string;
  x: number;
  y: number;
  align: "above" | "below" | "right" | "center";
  title?: string;
  value?: string;
  sub?: string;
  color?: string;
};
export type Deco = {
  lines: { x1: number; y1: number; x2: number; y2: number }[];
  tiles: Rect[];
  texts: { x: number; y: number; text: string; anchor: "start" | "middle" | "end"; strong?: boolean; gold?: boolean }[];
};
export type Scene = {
  /** x, y, z per point. x and y are the layout as seen from the front; z only gives it body. */
  positions: Float32Array;
  colors: Float32Array;
  /** 1 for the points the layout placed, 0 for the dust a focus set aside. */
  placed: Uint8Array;
  pointSize: number;
  regions: Region[];
  labels: Label[];
  deco: Deco;
};

/** Category colors: the dashboard's hues, lifted for a dark ground. */
const KNOWN_COLORS: Record<string, string> = {
  Doohickey: "#8E90F2",
  Gadget: "#D3A4F9",
  Gizmo: "#8FE6E0",
  Widget: "#3F9DFF",
};
const SPARE_COLORS = ["#F4C66B", "#FF8F6B", "#7FDB94", "#F78FB3", "#B8C0D9"];

export function categoryColor(model: Model, index: number): string {
  const name = model.categories[index];
  return KNOWN_COLORS[name] ?? SPARE_COLORS[index % SPARE_COLORS.length];
}

function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const truncate = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text);

/** Where the clicked bar lands once the view has zoomed into it. */
export function barTarget(viz: Rect, bar: { width: number; height: number }): Rect {
  const h = Math.min(viz.h * 0.8, 560);
  const w = clamp((bar.width / Math.max(bar.height, 1)) * h, 96, Math.min(210, viz.w * 0.4));
  return { x: viz.x + viz.w * 0.36 - w / 2, y: viz.y + (viz.h - h) / 2, w, h };
}

class Canvas {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly placed: Uint8Array;
  private readonly palette: [number, number, number][];

  constructor(private readonly model: Model, private readonly rand: Float32Array, stage: Stage) {
    this.positions = new Float32Array(model.count * 3);
    this.colors = new Float32Array(model.count * 4);
    this.placed = new Uint8Array(model.count);
    this.palette = model.categories.map((_, c) => rgb(categoryColor(model, c)));
    // Until a layout claims a point it is dust: a faint star somewhere around the stage.
    for (let i = 0; i < model.count; i++) {
      this.positions[i * 3] = rand[i * 4] * stage.width;
      this.positions[i * 3 + 1] = rand[i * 4 + 1] * stage.height;
      this.positions[i * 3 + 2] = (this.spread(i) - 0.5) * 700;
      this.colors.set([0.62, 0.66, 0.86, 0.085], i * 4);
    }
  }

  /** A fifth random number per point, for depth, made from the four it carries. */
  private spread(i: number): number {
    const v = this.rand[i * 4] * 7.13 + this.rand[i * 4 + 3] * 3.71 + this.rand[i * 4 + 1] * 1.37;
    return v - Math.floor(v);
  }

  /** Opacity of the points a layout places. Lower it where points must overlap, or the colors burn out to white. */
  alpha = 0.92;

  /** Call once a layout knows how far apart its points sit and how large they are drawn. */
  settle(spacing: number, pointSize: number) {
    this.alpha = clamp(0.92 * (spacing / pointSize) ** 2, 0.22, 0.92);
  }

  /** Place a point. `depth` is how thick the shape is there: the point lands somewhere within it. */
  put(i: number, x: number, y: number, jitter: number, depth = 0) {
    const r = this.rand;
    this.positions[i * 3] = x + (r[i * 4 + 2] - 0.5) * jitter;
    this.positions[i * 3 + 1] = y + (r[i * 4 + 3] - 0.5) * jitter;
    this.positions[i * 3 + 2] = (this.spread(i) - 0.5) * depth;
    const c = this.palette[this.model.category[i]];
    this.colors.set([c[0], c[1], c[2], this.alpha], i * 4);
    this.placed[i] = 1;
  }

  /** A group's points, its lines ordered so that categories form bands. */
  pointsOf(lines: readonly number[]): number[] {
    const { model } = this;
    const ordered = [...lines].sort((a, b) => {
      const ca = model.categories.indexOf(model.lines[a].category);
      const cb = model.categories.indexOf(model.lines[b].category);
      return ca - cb || model.lines[b].total - model.lines[a].total;
    });
    const out: number[] = [];
    for (const index of ordered) {
      const start = model.lineStart[index];
      for (let k = 0; k < model.lineCount[index]; k++) {
        out.push(start + k);
      }
    }
    return out;
  }

  /** A disc from the front (its area is the value) and a ball from anywhere else. */
  disc(points: readonly number[], cx: number, cy: number, c: number) {
    const outer = c * c * points.length;
    for (let k = 0; k < points.length; k++) {
      const radius = c * Math.sqrt(k + 0.5);
      const angle = k * GOLDEN;
      const thickness = 2 * Math.sqrt(Math.max(outer - radius * radius, 0));
      this.put(points[k], cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius, c * 0.35, thickness);
    }
  }
}

function groupTip(model: Model, title: string, group: Group, scope: number, hint?: string): Tip {
  const rows: [string, string][] = [
    ["Revenue", fmtUSD2(group.revenue)],
    ["Share", fmtShare(group.revenue, scope, 1)],
  ];
  if (model.detailed) {
    rows.push(["Orders", fmtInt(group.orders)], ["Units", fmtInt(group.units)], ["Avg. order", fmtUSD2(group.revenue / Math.max(group.orders, 1))]);
  }
  return { title, rows, hint };
}

const emptyDeco = (): Deco => ({ lines: [], tiles: [], texts: [] });
const DIM_HINT = "Click to focus";

export function monthName(model: Model, month: number): string {
  return MONTHS[(model.quarter.q - 1) * 3 + month] ?? "Unknown";
}

export function buildScene(lens: LensKey, model: Model, focus: readonly Focus[], stage: Stage, rand: Float32Array): Scene {
  const canvas = new Canvas(model, rand, stage);
  const lines = activeLines(model, focus);
  const scope = totalsOf(model, lines);
  const base: Scene = { positions: canvas.positions, colors: canvas.colors, placed: canvas.placed, pointSize: 2, regions: [], labels: [], deco: emptyDeco() };
  if (scope.points === 0) {
    return base;
  }
  const by = (dim: Dim) => groupBy(model, lines, (line) => keyOf(line, dim));
  switch (lens) {
    case "bar":
      return bar(base, canvas, model, by("category"), scope.revenue, stage);
    case "category":
      return columns(base, canvas, model, by("category"), scope.revenue, stage, "category");
    case "source":
      return columns(base, canvas, model, by("source"), scope.revenue, stage, "source");
    case "product":
      return discs(base, canvas, model, by("product"), scope.revenue, stage);
    case "state":
      return tiles(base, canvas, model, by("state"), scope.revenue, stage);
    case "time":
      return timeline(base, canvas, model, lines, scope.revenue, stage);
    case "orders":
      return orders(base, canvas, model, lines, stage);
  }
}

/* ── the bar itself, opened up: one column, banded by category ── */
function bar(scene: Scene, canvas: Canvas, model: Model, groups: Group[], scope: number, stage: Stage): Scene {
  const rect = stage.bar;
  const ordered = [...groups].sort((a, b) => model.categories.indexOf(a.key) - model.categories.indexOf(b.key));
  const points = ordered.flatMap((g) => canvas.pointsOf(g.lines));
  const n = points.length;
  const spacing = Math.sqrt((rect.w * rect.h) / n);
  const cols = Math.max(1, Math.round(rect.w / spacing));
  const rows = Math.ceil(n / cols);
  const sx = rect.w / cols;
  const sy = rect.h / rows;
  scene.pointSize = clamp(Math.min(sx, sy) * 0.95, 1.3, 4.2);
  canvas.settle(Math.min(sx, sy), scene.pointSize);
  points.forEach((i, k) => {
    canvas.put(i, rect.x + ((k % cols) + 0.5) * sx, rect.y + rect.h - (Math.floor(k / cols) + 0.5) * sy, Math.min(sx, sy) * 0.6, rect.w);
  });
  let below = 0;
  for (const g of ordered) {
    const bandBottom = rect.y + rect.h - (below / n) * rect.h;
    const bandH = (g.points / n) * rect.h;
    below += g.points;
    const c = model.categories.indexOf(g.key);
    scene.labels.push({ id: g.key, x: rect.x + rect.w + 18, y: bandBottom - bandH / 2, align: "right", title: g.key, value: fmtUSD(g.revenue), sub: fmtShare(g.revenue, scope), color: categoryColor(model, c) });
    scene.regions.push({
      id: g.key,
      shape: { type: "rect", x: rect.x - 6, y: bandBottom - bandH, w: rect.w + 12, h: bandH },
      focus: { dim: "category", value: g.key, label: g.key },
      tip: groupTip(model, g.key, g, scope, DIM_HINT),
    });
  }
  scene.deco.lines.push({ x1: rect.x - 14, y1: rect.y + rect.h + 1, x2: rect.x + rect.w + 14, y2: rect.y + rect.h + 1 });
  return scene;
}

/* ── columns: one bar of points per group; height is revenue ── */
function columns(scene: Scene, canvas: Canvas, model: Model, groups: Group[], scope: number, stage: Stage, dim: Dim): Scene {
  const V = stage.viz;
  const shown = groups.slice(0, 9);
  const colW = clamp(V.w / (shown.length * 1.5), 34, 150);
  const gap = Math.min(colW * 0.5, (V.w - shown.length * colW) / Math.max(shown.length - 1, 1));
  const total = shown.length * colW + (shown.length - 1) * gap;
  const x0 = V.x + (V.w - total) / 2;
  const top = V.y + 78;
  const baseline = V.y + V.h - 44;
  const most = Math.max(...shown.map((g) => g.points));
  const spacing = clamp(Math.sqrt((colW * (baseline - top)) / most), 1.4, 5.5);
  const cols = Math.max(1, Math.floor(colW / spacing));
  const sx = colW / cols;
  scene.pointSize = clamp(spacing * 0.95, 1.3, 4.2);
  canvas.settle(spacing, scene.pointSize);
  shown.forEach((g, gi) => {
    const gx = x0 + gi * (colW + gap);
    const points = canvas.pointsOf(g.lines);
    points.forEach((i, k) => canvas.put(i, gx + ((k % cols) + 0.5) * sx, baseline - (Math.floor(k / cols) + 0.5) * spacing, spacing * 0.6, colW));
    const height = Math.ceil(points.length / cols) * spacing;
    const c = model.categories.indexOf(g.key);
    scene.labels.push({ id: "t" + g.key, x: gx + colW / 2, y: baseline - height - 10, align: "above", title: truncate(g.key, 16), value: fmtUSD(g.revenue), sub: fmtShare(g.revenue, scope), color: c >= 0 ? categoryColor(model, c) : undefined });
    if (model.detailed) {
      scene.labels.push({ id: "b" + g.key, x: gx + colW / 2, y: baseline + 10, align: "below", sub: `${fmtInt(g.orders)} orders` });
    }
    scene.regions.push({
      id: g.key,
      shape: { type: "rect", x: gx - gap / 4, y: baseline - height - 70, w: colW + gap / 2, h: height + 100 },
      focus: { dim, value: g.key, label: g.key },
      tip: groupTip(model, g.key, g, scope, DIM_HINT),
    });
  });
  scene.deco.lines.push({ x1: x0 - 16, y1: baseline + 1, x2: x0 + total + 16, y2: baseline + 1 });
  return scene;
}

function packCircles(radii: readonly number[], aspect: number): { x: number; y: number }[] {
  const placed: { x: number; y: number }[] = [];
  radii.forEach((r, i) => {
    if (i === 0) {
      placed.push({ x: 0, y: 0 });
      return;
    }
    const pitch = Math.max(r, 0.5) / (2 * Math.PI);
    let t = 0;
    let spot = { x: 0, y: 0 };
    for (let guard = 0; guard < 60_000; guard++) {
      const d = pitch * t;
      const x = Math.cos(t) * d * aspect;
      const y = Math.sin(t) * d;
      let free = true;
      for (let k = 0; k < i; k++) {
        const dx = x - placed[k].x;
        const dy = y - placed[k].y;
        const reach = r + radii[k];
        if (dx * dx + dy * dy < reach * reach) {
          free = false;
          break;
        }
      }
      if (free) {
        spot = { x, y };
        break;
      }
      t += Math.max(0.02, (0.7 * Math.max(r, 0.5)) / Math.max(d, r));
    }
    placed.push(spot);
  });
  return placed;
}

/* ── discs: one disc of points per product; area is revenue ── */
function discs(scene: Scene, canvas: Canvas, model: Model, groups: Group[], scope: number, stage: Stage): Scene {
  const V = stage.viz;
  const radii = groups.map((g) => Math.sqrt(g.points) + 1.6);
  const centers = packCircles(radii, clamp(V.w / V.h, 0.8, 1.7));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  centers.forEach((c, i) => {
    minX = Math.min(minX, c.x - radii[i]);
    maxX = Math.max(maxX, c.x + radii[i]);
    minY = Math.min(minY, c.y - radii[i]);
    maxY = Math.max(maxY, c.y + radii[i]);
  });
  const f = Math.min(V.w / (maxX - minX), V.h / (maxY - minY), 3.1);
  const ox = V.x + V.w / 2 - ((minX + maxX) / 2) * f;
  const oy = V.y + V.h / 2 - ((minY + maxY) / 2) * f;
  scene.pointSize = clamp(f * 1.6, 1.3, 4.2);
  canvas.settle(f * 1.77, scene.pointSize);
  groups.forEach((g, i) => {
    const cx = ox + centers[i].x * f;
    const cy = oy + centers[i].y * f;
    const r = Math.sqrt(g.points) * f;
    canvas.disc(canvas.pointsOf(g.lines), cx, cy, f);
    // A label has to fit inside its own disc, so neighbors never collide.
    const fits = Math.floor((2 * r - 8) / 6.3);
    if (i < 8 && r >= 26) {
      scene.labels.push({ id: g.key, x: cx, y: cy, align: "center", title: fits >= 9 ? truncate(g.key, fits) : undefined, value: fmtUSD(g.revenue) });
    }
    scene.regions.push({
      id: g.key,
      shape: { type: "circle", cx, cy, r: Math.max(r, 5) },
      focus: { dim: "product", value: g.key, label: g.key },
      tip: groupTip(model, g.key, g, scope, DIM_HINT),
    });
  });
  return scene;
}

/* ── tiles: the United States as a grid of states; each state's disc is its revenue ── */
const STATE_GRID: Record<string, [number, number]> = {
  AK: [0, 0], ME: [10, 0], VT: [9, 1], NH: [10, 1],
  WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], WI: [6, 2], MI: [7, 2], NY: [8, 2], RI: [9, 2], MA: [10, 2],
  OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3],
  CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4],
  AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5],
  OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6],
  HI: [0, 7], TX: [3, 7], FL: [8, 7],
};

function tiles(scene: Scene, canvas: Canvas, model: Model, groups: Group[], scope: number, stage: Stage): Scene {
  const V = stage.viz;
  const size = Math.min(V.w / 11, V.h / 8);
  const x0 = V.x + (V.w - size * 11) / 2;
  const y0 = V.y + (V.h - size * 8) / 2;
  const byState = new Map(groups.map((g) => [g.key, g]));
  const most = Math.max(...groups.map((g) => g.points));
  const c = Math.min(2.4, (size * 0.6) / Math.sqrt(most));
  const cells = Object.entries(STATE_GRID);
  // States the grid has no tile for share one spare tile, so no dollar goes missing.
  const strays = groups.filter((g) => !STATE_GRID[g.key]);
  if (strays.length) {
    cells.push(["Other", [10, 7]]);
    const lines = strays.flatMap((g) => g.lines);
    byState.set("Other", { key: "Other", lines, ...totalsOf(model, lines) });
  }
  const top = new Set(groups.filter((g) => STATE_GRID[g.key]).slice(0, 5).map((g) => g.key));
  scene.pointSize = clamp(c * 1.6, 1.2, 4.2);
  canvas.settle(c * 1.77, scene.pointSize);
  for (const [state, [col, row]] of cells) {
    const tile = { x: x0 + col * size + 2, y: y0 + row * size + 2, w: size - 4, h: size - 4 };
    const g = byState.get(state);
    scene.deco.tiles.push(tile);
    scene.deco.texts.push({ x: tile.x + 6, y: tile.y + 13, text: state, anchor: "start", strong: Boolean(g) });
    if (!g) {
      continue;
    }
    const cx = tile.x + tile.w / 2;
    const cy = tile.y + tile.h / 2 + 3;
    canvas.disc(canvas.pointsOf(g.lines), cx, cy, c);
    if (top.has(state)) {
      scene.deco.texts.push({ x: tile.x + tile.w - 5, y: tile.y + 13, text: fmtUSD(g.revenue), anchor: "end", gold: true });
    }
    scene.regions.push({
      id: state,
      shape: { type: "rect", ...tile },
      focus: state === "Other" ? undefined : { dim: "state", value: state, label: state },
      tip: groupTip(model, state, g, scope, state === "Other" ? undefined : DIM_HINT),
    });
  }
  return scene;
}

/* ── timeline: one column of points per day of the quarter ── */
function timeline(scene: Scene, canvas: Canvas, model: Model, lines: number[], scope: number, stage: Stage): Scene {
  const V = stage.viz;
  const days = model.quarter.days;
  const perDay: number[][] = Array.from({ length: days }, () => []);
  for (const index of lines) {
    perDay[model.lines[index].day].push(index);
  }
  const groups = perDay.map((own) => ({ lines: own, ...totalsOf(model, own) }));
  const colW = V.w / days;
  const inner = colW * 0.8;
  const top = V.y + 70;
  const baseline = V.y + V.h - 48;
  const most = Math.max(...groups.map((g) => g.points), 1);
  const spacing = clamp(Math.sqrt((inner * (baseline - top)) / most), 1.3, 5);
  const cols = Math.max(1, Math.floor(inner / spacing));
  const sx = inner / cols;
  scene.pointSize = clamp(spacing * 0.95, 1.2, 4);
  canvas.settle(spacing, scene.pointSize);
  const depth = clamp(colW * 5, 18, 44);
  let best = 0;
  groups.forEach((g, day) => {
    const gx = V.x + day * colW + (colW - inner) / 2;
    canvas.pointsOf(g.lines).forEach((i, k) => canvas.put(i, gx + ((k % cols) + 0.5) * sx, baseline - (Math.floor(k / cols) + 0.5) * spacing, spacing * 0.6, depth));
    if (g.revenue > groups[best].revenue) {
      best = day;
    }
    if (g.points) {
      const date = dateOfDay(model.quarter, day);
      scene.regions.push({
        id: "d" + day,
        shape: { type: "rect", x: V.x + day * colW, y: top - 20, w: colW, h: baseline - top + 20 },
        tip: {
          title: date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }),
          rows: [["Revenue", fmtUSD2(g.revenue)], ["Orders", fmtInt(g.orders)], ["Units", fmtInt(g.units)]],
        },
      });
    }
  });
  const bestHeight = Math.ceil(groups[best].points / cols) * spacing;
  const bestDate = dateOfDay(model.quarter, best);
  scene.labels.push({
    id: "best",
    x: V.x + (best + 0.5) * colW,
    y: baseline - bestHeight - 10,
    align: "above",
    title: bestDate.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    value: fmtUSD(groups[best].revenue),
  });
  // month bands under the axis: each is a way to focus
  let day = 0;
  for (let month = 0; month < 3; month++) {
    const length = new Date(Date.UTC(model.quarter.year, (model.quarter.q - 1) * 3 + month + 1, 0)).getUTCDate();
    const own = lines.filter((index) => model.lines[index].month === month);
    const x = V.x + day * colW;
    const name = monthName(model, month);
    scene.deco.lines.push({ x1: x, y1: baseline + 2, x2: x, y2: baseline + 12 });
    scene.deco.texts.push({ x: x + (length * colW) / 2, y: baseline + 26, text: `${name.toUpperCase()} · ${fmtUSD(totalsOf(model, own).revenue)}`, anchor: "middle", strong: true });
    if (own.length) {
      scene.regions.push({
        id: "m" + month,
        shape: { type: "rect", x, y: baseline + 2, w: length * colW, h: 36 },
        focus: { dim: "month", value: String(month), label: name },
        tip: groupTip(model, name, { key: name, lines: own, ...totalsOf(model, own) }, scope, DIM_HINT),
      });
    }
    day += length;
  }
  scene.deco.lines.push({ x1: V.x, y1: baseline + 1, x2: V.x + V.w, y2: baseline + 1 });
  return scene;
}

/* ── every order: one small disc each, largest first ── */
function orders(scene: Scene, canvas: Canvas, model: Model, lines: number[], stage: Stage): Scene {
  const V = stage.viz;
  const sorted = [...lines].sort((a, b) => model.lines[b].total - model.lines[a].total);
  const gap = 3;
  const flow = (c: number, place?: (index: number, cx: number, cy: number, r: number) => void) => {
    let x = V.x;
    let y = V.y;
    let rowH = 0;
    for (const index of sorted) {
      const r = c * Math.sqrt(Math.max(model.lineCount[index], 1));
      const d = 2 * r + gap;
      if (x + d > V.x + V.w && x > V.x) {
        x = V.x;
        y += rowH;
        rowH = 0;
      }
      rowH = Math.max(rowH, d);
      place?.(index, x + d / 2, y + rowH / 2, r);
      x += d;
    }
    return y + rowH - V.y;
  };
  let lo = 0.2;
  let hi = 3;
  for (let step = 0; step < 18; step++) {
    const mid = (lo + hi) / 2;
    if (flow(mid) <= V.h) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const c = lo;
  scene.pointSize = clamp(c * 1.6, 1.2, 4);
  canvas.settle(c * 1.77, scene.pointSize);
  const used = flow(c);
  const dy = (V.h - used) / 2;
  flow(c, (index, cx, cy, r) => {
    const line: OrderLine = model.lines[index];
    canvas.disc(canvas.pointsOf([index]), cx, cy + dy, c);
    const date = dateOfDay(model.quarter, line.day);
    scene.regions.push({
      id: "o" + line.id,
      shape: { type: "circle", cx, cy: cy + dy, r: Math.max(r, 4) },
      tip: {
        title: line.title,
        rows: [
          ["Order total", fmtUSD2(line.total)],
          ["Category", line.category],
          ["Quantity", fmtInt(line.quantity)],
          ["Date", date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })],
          ["Customer in", `${line.city}, ${line.state}`],
          ["Found us via", line.source],
          ...(line.discount > 0 ? ([["Discount", fmtUSD2(line.discount)]] as [string, string][]) : []),
        ],
      },
    });
  });
  return scene;
}
