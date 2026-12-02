import { useMetabaseQuery } from "@metabase/embedding-sdk-react/data-app";
import { gsap } from "gsap";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { QuarterPoint } from "../dashboard/overview";
import { errorMessage } from "../lib/errors";
import { fmtInt, fmtUSD, fmtUSD2 } from "../lib/format";
import { orderLines } from "../metabase.queries";

import { linesOfQuarter } from "./DrillWorld.query";
import { ParticleField, prefersReducedMotion } from "./engine";
import { type LensKey, type Rect, type Region, type Scene, type Stage, barTarget, buildScene, categoryColor } from "./layouts";
import { type Dim, type Focus, detailModel, seedModel } from "./model";
import { scopeLabel, tellStory } from "./story";

type Props = {
  point: QuarterPoint;
  previous: QuarterPoint | undefined;
  /** The bar that was clicked: the points start as it and return to it. */
  bar: SVGRectElement;
  dashboard: RefObject<HTMLDivElement | null>;
  onBarHidden: (hidden: boolean) => void;
  onClosed: () => void;
};

const LENSES: { key: LensKey; name: string; dim?: Dim }[] = [
  { key: "bar", name: "The bar" },
  { key: "category", name: "By category", dim: "category" },
  { key: "product", name: "By product", dim: "product" },
  { key: "state", name: "By state", dim: "state" },
  { key: "time", name: "Day by day", dim: "month" },
  { key: "source", name: "By channel", dim: "source" },
  { key: "orders", name: "Every order" },
];
const BAR_COLOR: [number, number, number] = [0x71 / 255, 0x72 / 255, 0xad / 255];

type Size = { width: number; height: number };
type Box = { left: number; top: number; width: number; height: number };

function makeStage(size: Size, bar: Box): Stage & { pad: number; copyW: number; wide: boolean } {
  const { width, height } = size;
  const wide = width / height > 1.05 && width >= 760;
  const pad = Math.max(24, Math.min(56, width * 0.035));
  const copyW = wide ? Math.min(430, width * 0.31) : width - pad * 2;
  let viz: Rect;
  if (wide) {
    const x = pad + copyW + Math.max(34, width * 0.04);
    const rail = width >= 1180 ? 170 : 64;
    viz = { x, y: 96, w: Math.max(240, width - x - rail - pad * 0.5), h: Math.max(240, height - 96 - 86) };
  } else {
    viz = { x: pad, y: 84, w: width - pad * 2, h: Math.max(200, height * 0.52 - 84) };
  }
  return { width, height, viz, bar: barTarget(viz, bar), pad, copyW, wide };
}

const inRegion = (region: Region, x: number, y: number) => {
  const s = region.shape;
  if (s.type === "circle") {
    return (x - s.cx) ** 2 + (y - s.cy) ** 2 <= s.r ** 2;
  }
  return x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
};

export function DrillWorld({ point, previous, bar, dashboard, onBarHidden, onClosed }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const field = useRef<ParticleField | null>(null);
  const zoom = useRef({ p: 0, tx: 0, ty: 0, k: 1 });
  const barBox = useRef<Box>(bar.getBoundingClientRect());

  const [size, setSize] = useState<Size>({ width: window.innerWidth, height: window.innerHeight });
  const [phase, setPhase] = useState<"entering" | "ready" | "leaving">("entering");
  const [lens, setLens] = useState<LensKey>("bar");
  const [focus, setFocus] = useState<Focus[]>([]);
  const [scene, setScene] = useState<Scene | null>(null);
  const [hover, setHover] = useState<{ region: Region; x: number; y: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const seed = useMemo(() => seedModel(point), [point]);
  const lines = useMetabaseQuery(orderLines, linesOfQuarter(point.quarter));
  const rows = lines.data?.rows;
  const model = useMemo(() => (rows && rows.length ? detailModel(seed, rows) : seed), [seed, rows]);
  const stage = useMemo(() => makeStage(size, barBox.current), [size]);
  const stageRef = useRef(stage);
  stageRef.current = stage;

  const applyZoom = useCallback(() => {
    const dash = dashboard.current;
    if (!dash) {
      return;
    }
    const { p, tx, ty, k } = zoom.current;
    dash.style.transform = p ? `translate(${(tx * p).toFixed(2)}px, ${(ty * p).toFixed(2)}px) scale(${(1 + (k - 1) * p).toFixed(4)})` : "";
    dash.style.filter = p ? `blur(${(p * 18).toFixed(1)}px)` : "";
  }, [dashboard]);

  /** Points as the solid bar on the dashboard. */
  const barFill = useCallback(
    (box: Box) => (to: Float32Array, color: Float32Array, delay: Float32Array, count: number) => {
      const rand = field.current?.rand;
      if (!rand) {
        return;
      }
      for (let i = 0; i < count; i++) {
        to[i * 2] = box.left + rand[i * 4] * box.width;
        to[i * 2 + 1] = box.top + rand[i * 4 + 1] * box.height;
        color.set([BAR_COLOR[0], BAR_COLOR[1], BAR_COLOR[2], 1], i * 4);
        delay[i] = rand[i * 4 + 2];
      }
    },
    [],
  );
  const inkSize = (box: Box, count: number) => Math.min(4.5, Math.max(1.5, 2.3 * Math.sqrt((box.width * box.height) / Math.max(count, 1))));

  const show = useCallback((next: Scene, duration: number, extra: { burst?: number; chaos?: number; spread?: number } = {}) => {
    const f = field.current;
    if (f) {
      f.morph(
        (to, color, delay, count) => {
          to.set(next.positions.subarray(0, count * 2));
          color.set(next.colors.subarray(0, count * 4));
          for (let i = 0; i < count; i++) {
            delay[i] = f.rand[i * 4 + 2];
          }
        },
        { duration, spread: extra.spread ?? 0.32, burst: extra.burst ?? 10, chaos: extra.chaos ?? 0 },
      );
      gsap.to(f.u, { size: next.pointSize, duration: Math.min(duration, 1.2), ease: "power1.inOut", overwrite: "auto" });
    }
    setScene(next);
  }, []);

  // The entrance: the dashboard blurs and zooms into the bar while the bar comes apart into points.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const dash = dashboard.current;
    const root = rootRef.current;
    if (!canvas || !dash || !root) {
      return;
    }
    const start = { width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight };
    const box = barBox.current;
    const target = makeStage(start, box);
    const origin = dash.getBoundingClientRect();
    const k = Math.min(9, Math.max(1.3, target.bar.h / Math.max(box.height, 10)));
    zoom.current = {
      p: 0,
      k,
      tx: target.bar.x + target.bar.w / 2 - origin.left - k * (box.left + box.width / 2 - origin.left),
      ty: target.bar.y + target.bar.h - origin.top - k * (box.top + box.height - origin.top),
    };
    const timeline = gsap.timeline();
    let f: ParticleField | null = null;
    try {
      f = new ParticleField(canvas, seed.count);
      field.current = f;
      f.resize(start.width, start.height);
      f.u.add = 0;
      f.u.size = inkSize(box, seed.count);
      f.place(seed.count, barFill(box));
      f.start();
    } catch (error) {
      setFailure(errorMessage(error));
    }
    onBarHidden(true);
    const first = buildScene("bar", seed, [], target, f?.rand ?? new Float32Array(seed.count * 4));
    const reduced = prefersReducedMotion();
    const pace = reduced ? 0.35 : 1;
    dash.style.willChange = "transform, filter";
    timeline.to(zoom.current, { p: 1, duration: 1.55 * pace, ease: "power2.inOut", onUpdate: applyZoom }, 0);
    // The dark ground is painted inside the canvas, so the light has something to add to.
    timeline.to(f ? f.u : backdropRef.current, f ? { back: 1, duration: 1.15 * pace, ease: "power1.inOut" } : { opacity: 1, duration: 1.15 * pace }, 0.2 * pace);
    if (f) {
      timeline.to(f.u, { add: 1, duration: 0.95 * pace, ease: "power1.inOut" }, 0.3 * pace);
      timeline.to(f.u, { noise: 0.55, mouseF: 3, duration: 1 }, 1.6 * pace);
    }
    timeline.call(() => show(first, 1.7 * pace, { burst: 26, chaos: 46, spread: 0.16 }), undefined, 0.02);
    timeline.call(
      () => {
        dash.style.visibility = "hidden";
        setPhase("ready");
        root.focus({ preventScroll: true });
      },
      undefined,
      1.75 * pace,
    );
    const block = (event: Event) => event.preventDefault();
    root.addEventListener("wheel", block, { passive: false });
    root.addEventListener("touchmove", block, { passive: false });
    return () => {
      timeline.kill();
      root.removeEventListener("wheel", block);
      root.removeEventListener("touchmove", block);
      gsap.killTweensOf(zoom.current);
      if (f) {
        gsap.killTweensOf(f.u);
        f.destroy();
      }
      field.current = null;
      dash.style.transform = "";
      dash.style.filter = "";
      dash.style.visibility = "";
      dash.style.willChange = "";
      onBarHidden(false);
    };
    // Runs once per drill: the component is keyed by quarter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      const next = { width: root.clientWidth, height: root.clientHeight };
      field.current?.resize(next.width, next.height);
      setSize((current) => (current.width === next.width && current.height === next.height ? current : next));
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // Every change of lens, focus, data or window size is one morph of the same points.
  useEffect(() => {
    if (phase !== "ready") {
      return;
    }
    const rand = field.current?.rand ?? new Float32Array(model.count * 4);
    show(buildScene(lens, model, focus, stage, rand), 1.7);
  }, [phase, lens, focus, model, stage, show]);

  const leave = useCallback(() => {
    const dash = dashboard.current;
    if (phase === "leaving" || !dash) {
      return;
    }
    setPhase("leaving");
    setHover(null);
    setScene(null);
    // Read where the bar sits now, with the dashboard back at rest for one synchronous moment.
    dash.style.visibility = "";
    dash.style.transform = "";
    const box = bar.getBoundingClientRect();
    applyZoom();
    const f = field.current;
    const reduced = prefersReducedMotion();
    const pace = reduced ? 0.35 : 1;
    if (f) {
      f.morph(barFill(box), { duration: 1.25 * pace, spread: 0.2, burst: 22 });
      gsap.to(f.u, { add: 0, size: inkSize(box, f.count), noise: 0, mouseF: 0, duration: 0.8 * pace, delay: 0.3 * pace, ease: "power1.inOut" });
    }
    gsap.to(f ? f.u : backdropRef.current, f ? { back: 0, duration: 0.9 * pace, delay: 0.25 * pace, ease: "power1.inOut" } : { opacity: 0, duration: 0.9 * pace });
    gsap.to(zoom.current, { p: 0, duration: 1.3 * pace, ease: "power2.inOut", onUpdate: applyZoom, onComplete: onClosed });
  }, [phase, dashboard, bar, applyZoom, barFill, onClosed]);

  const detailed = model.detailed;
  const goTo = useCallback(
    (key: LensKey) => {
      if (key === "bar" || detailed) {
        setHover(null);
        setLens(key);
      }
    },
    [detailed],
  );
  const step = (by: number) => {
    const index = LENSES.findIndex((l) => l.key === lens);
    goTo(LENSES[(index + by + LENSES.length) % LENSES.length].key);
  };

  const pickRegion = (region: Region) => {
    if (!region.focus || !detailed) {
      return;
    }
    const picked = region.focus;
    const next = [...focus.filter((f) => f.dim !== picked.dim), picked];
    const taken = new Set(next.map((f) => f.dim));
    const onward = LENSES.find((l) => l.key !== lens && l.key !== "bar" && (!l.dim || !taken.has(l.dim)));
    setFocus(next);
    setHover(null);
    setLens(onward?.key ?? "orders");
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const f = field.current;
    if (f) {
      f.u.mouseX = event.clientX;
      f.u.mouseY = event.clientY;
    }
    if (phase !== "ready" || !scene) {
      return;
    }
    let found: Region | null = null;
    for (let i = scene.regions.length - 1; i >= 0; i--) {
      if (inRegion(scene.regions[i], event.clientX, event.clientY)) {
        found = scene.regions[i];
        break;
      }
    }
    setHover(found ? { region: found, x: event.clientX, y: event.clientY } : null);
  };
  const onPointerLeave = () => {
    setHover(null);
    if (field.current) {
      field.current.u.mouseX = -9999;
      field.current.u.mouseY = -9999;
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      leave();
    } else if (event.key === "ArrowRight") {
      step(1);
    } else if (event.key === "ArrowLeft") {
      step(-1);
    } else if (event.key === "Backspace" && focus.length) {
      setFocus(focus.slice(0, -1));
    }
  };

  const story = useMemo(() => tellStory(lens, model, focus, point, previous), [lens, model, focus, point, previous]);
  const lineTotal = useMemo(() => (detailed ? model.lines.reduce((sum, line) => sum + line.total, 0) : null), [detailed, model]);
  const reconciles = lineTotal != null && Math.abs(lineTotal - point.revenue) < 0.5;
  const lensIndex = LENSES.findIndex((l) => l.key === lens);
  const nextLens = LENSES[(lensIndex + 1) % LENSES.length];
  const vars = { "--eci-pad": `${stage.pad}px`, "--eci-copy-w": `${stage.copyW}px`, "--eci-viz-bottom": `${stage.viz.y + stage.viz.h}px` } as CSSProperties;
  const hoverShape = hover?.region.shape;
  const tipFlip = hover ? hover.x > size.width - 300 : false;

  return (
    <div
      ref={rootRef}
      className={`eci-world is-${phase}${stage.wide ? " is-wide" : " is-tall"}`}
      style={vars}
      tabIndex={-1}
      role="dialog"
      aria-label={`${point.quarter.label}, drilled down`}
      onKeyDown={onKeyDown}
    >
      <div className="eci-w-backdrop" ref={backdropRef} />
      <canvas className="eci-w-canvas" ref={canvasRef} aria-hidden="true" />
      <div className="eci-w-vignette" />

      <div className="eci-w-ui">
        <svg className="eci-w-deco" width={size.width} height={size.height} aria-hidden="true">
          {scene?.deco.tiles.map((t, i) => <rect key={"t" + i} x={t.x} y={t.y} width={t.w} height={t.h} rx={5} className="eci-w-tile" />)}
          {scene?.deco.lines.map((l, i) => <line key={"l" + i} {...l} className="eci-w-rule" />)}
          {scene?.deco.texts.map((t, i) => <text key={"x" + i} x={t.x} y={t.y} textAnchor={t.anchor} className={"eci-w-tick" + (t.strong ? " is-strong" : "") + (t.gold ? " is-gold" : "")}>{t.text}</text>)}
          {hoverShape?.type === "circle" && <circle cx={hoverShape.cx} cy={hoverShape.cy} r={hoverShape.r + 4} className="eci-w-ring" />}
          {hoverShape?.type === "rect" && <rect x={hoverShape.x} y={hoverShape.y} width={hoverShape.w} height={hoverShape.h} rx={6} className="eci-w-ring" />}
        </svg>

        <div
          className={"eci-w-hit" + (hover?.region.focus && detailed ? " is-pick" : "")}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onClick={() => hover && pickRegion(hover.region)}
        />

        <div className="eci-w-labels" key={lens + focus.map((f) => f.value).join("|") + (detailed ? "d" : "s")} aria-hidden="true">
          {scene?.labels.map((label) => (
            <div key={label.id} className={`eci-w-label is-${label.align}`} style={{ left: label.x, top: label.y }}>
              <div>
                {label.title && <span className="t" style={{ color: label.color }}>{label.title}</span>}
                {label.value && <span className="v">{label.value}</span>}
                {label.sub && <span className="s">{label.sub}</span>}
              </div>
            </div>
          ))}
        </div>

        <header className="eci-w-top">
          <div className="eci-w-brand">
            <b>E-commerce Insights</b>
            <span>Revenue and orders over time <i>↓ drilled down</i></span>
          </div>
          <div className="eci-w-crumbs" aria-label="Focus">
            <span className="eci-w-crumb is-root">{point.quarter.label}</span>
            {focus.map((f) => (
              <button key={f.dim} className="eci-w-crumb" onClick={() => setFocus(focus.filter((x) => x.dim !== f.dim))} aria-label={`Clear focus on ${f.label}`}>
                {f.label}<span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
          <button className="eci-w-btn" onClick={leave}>← Dashboard</button>
        </header>

        <section className="eci-w-copy" aria-live="polite">
          <div key={lens + focus.map((f) => f.value).join("|")} className="eci-w-copy-in">
            <div className="eci-w-kicker"><span>{String(lensIndex + 1).padStart(2, "0")} / {String(LENSES.length).padStart(2, "0")}</span>{story.kicker}</div>
            <h2 className="eci-w-headline">{story.headline}</h2>
            <div className="eci-w-body">
              {story.body.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
            </div>
            <div className="eci-w-legend">
              {model.categories.map((name, c) => (
                <span key={name}><i style={{ background: categoryColor(model, c) }} />{name}</span>
              ))}
            </div>
            {failure && <p className="eci-w-status is-bad" role="alert">The points could not be drawn here ({failure}). The numbers above are still correct.</p>}
            {lines.error ? (
              <p className="eci-w-status is-bad" role="alert">
                The orders for this quarter did not load: {errorMessage(lines.error)}{" "}
                <button className="eci-w-link" onClick={() => void lines.refetch()}>Try again</button>
              </p>
            ) : !detailed && lines.data ? (
              <p className="eci-w-status">No orders were returned for this quarter.</p>
            ) : !detailed ? (
              <p className="eci-w-status"><span className="eci-w-dot" />Reading {fmtInt(point.orders)} orders…</p>
            ) : null}
          </div>
        </section>

        <nav className="eci-w-rail" aria-label="Lenses">
          {LENSES.map((l) => (
            <button key={l.key} className={l.key === lens ? "is-on" : ""} disabled={l.key !== "bar" && !detailed} aria-label={l.name} aria-current={l.key === lens ? "true" : undefined} onClick={() => goTo(l.key)}>
              <span className="t">{l.name}</span>
              <span className="d" />
            </button>
          ))}
        </nav>

        <button className="eci-w-next" disabled={!detailed} onClick={() => step(1)}>
          <span>Next</span>
          <span className="st">{nextLens.name}</span>
          <span className="arr" aria-hidden="true">→</span>
        </button>

        <footer className="eci-w-hud">
          <span className="eci-w-dot" />1 point = {fmtUSD(model.unit)} · {fmtInt(model.count)} on screen
          {lineTotal != null && (reconciles ? <> · adds up to the dashboard’s {fmtUSD2(point.revenue)}</> : <> · order lines add to {fmtUSD2(lineTotal)}; the dashboard shows {fmtUSD2(point.revenue)}</>)}
          <span className="eci-w-scope"> · {scopeLabel(model, focus)}</span>
        </footer>

        {hover && (
          <div className={"eci-w-tip" + (tipFlip ? " is-flip" : "")} style={{ left: hover.x, top: hover.y }} role="status">
            <b>{hover.region.tip.title}</b>
            {hover.region.tip.rows.map(([name, value]) => (
              <div key={name}><span>{name}</span><span>{value}</span></div>
            ))}
            {hover.region.tip.hint && detailed && <em>{hover.region.tip.hint}</em>}
          </div>
        )}
      </div>
    </div>
  );
}
