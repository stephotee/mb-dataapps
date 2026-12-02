import { useMetabaseQuery } from "@metabase/embedding-sdk-react/data-app";
import { gsap } from "gsap";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { QuarterPoint } from "../dashboard/overview";
import { dateOfDay } from "../lib/dates";
import { errorMessage } from "../lib/errors";
import { fmtInt, fmtUSD, fmtUSD2 } from "../lib/format";
import { orderLines } from "../metabase.queries";

import { linesOfQuarter } from "./DrillWorld.query";
import { type Camera, HOME, MAX_ZOOM, MIN_ZOOM, PICK_ZOOM, type View, isHome, makeView, project, toPlane, zoomAt } from "./camera";
import { ParticleField, makeRand, prefersReducedMotion } from "./engine";
import { type LensKey, type Rect, type Region, type Scene, type Stage, barTarget, buildScene, categoryColor } from "./layouts";
import { type Dim, type Focus, detailModel, lineOfPoints, seedModel } from "./model";
import { pickPoint } from "./pick";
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
const TURN = Math.PI * 2;
/** Radians of spin per pixel dragged: a drag across about 740px is one full turn. */
const SPIN = 0.0085;

type Size = { width: number; height: number };
type Box = { left: number; top: number; width: number; height: number };
type Spot = { index: number; line: number };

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

/** A region's outline on screen: its shape lies in the layout plane, so it turns with the points. */
function outline(view: View, shape: Region["shape"] | Rect): string {
  const corners: [number, number][] =
    "type" in shape && shape.type === "circle"
      ? Array.from({ length: 32 }, (_, k) => [shape.cx + Math.cos((k / 32) * TURN) * (shape.r + 4), shape.cy + Math.sin((k / 32) * TURN) * (shape.r + 4)])
      : [[shape.x, shape.y], [shape.x + shape.w, shape.y], [shape.x + shape.w, shape.y + shape.h], [shape.x, shape.y + shape.h]];
  return corners.map(([x, y]) => { const p = project(view, x, y); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ");
}

/** The nearest equivalent of an angle to zero, so a reset never unwinds whole turns. */
const unwind = (angle: number) => angle - TURN * Math.round(angle / TURN);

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
  const [camera, setCameraState] = useState<Camera>(HOME);
  /** The point under the pointer, and the one whose order card is open. */
  const [spot, setSpot] = useState<(Spot & { x: number; y: number }) | null>(null);
  const [pinned, setPinned] = useState<Spot | null>(null);
  const [dragging, setDragging] = useState(false);

  const seed = useMemo(() => seedModel(point), [point]);
  const lines = useMetabaseQuery(orderLines, linesOfQuarter(point.quarter));
  const rows = lines.data?.rows;
  const model = useMemo(() => (rows && rows.length ? detailModel(seed, rows) : seed), [seed, rows]);
  const owner = useMemo(() => lineOfPoints(model), [model]);
  const rand = useMemo(() => makeRand(seed.count), [seed]);
  const stage = useMemo(() => makeStage(size, barBox.current), [size]);
  const pivot = useMemo(() => ({ x: stage.viz.x + stage.viz.w / 2, y: stage.viz.y + stage.viz.h / 2 }), [stage]);
  const view = useMemo(() => makeView(camera, pivot, stage), [camera, pivot, stage]);
  const detailed = model.detailed;
  const canPick = detailed && phase === "ready" && camera.zoom >= PICK_ZOOM;

  // What the pointer and wheel handlers need, without re-binding them on every frame.
  const live = useRef({ camera, pivot, view, scene, phase });
  live.current = { camera, pivot, view, scene, phase };
  const cameraTween = useRef<gsap.core.Tween | null>(null);

  const setCamera = useCallback((next: Camera) => {
    live.current.camera = next;
    setCameraState(next);
  }, []);
  const moveCamera = useCallback(
    (next: Camera) => {
      cameraTween.current?.kill();
      setCamera(next);
    },
    [setCamera],
  );
  const flyHome = useCallback(
    (duration = 0.8) => {
      const from = live.current.camera;
      cameraTween.current?.kill();
      if (isHome(from)) {
        return;
      }
      const state = { ...from, yaw: unwind(from.yaw), pitch: unwind(from.pitch) };
      cameraTween.current = gsap.to(state, {
        ...HOME,
        duration: prefersReducedMotion() ? 0.01 : duration,
        ease: "power2.inOut",
        onUpdate: () => setCamera({ ...state }),
        onComplete: () => setCamera(HOME),
      });
    },
    [setCamera],
  );

  useLayoutEffect(() => {
    const f = field.current;
    if (f) {
      f.view = view;
      if (phase === "ready") {
        // the idle shimmer is in stage pixels: calm it as the view closes in, or points drift under the pointer
        f.u.noise = 0.55 / Math.max(1, camera.zoom);
        // seen edge-on, every point of a flat layout stacks into one line: dim them so the colors survive
        f.u.alpha = 0.3 + 0.7 * Math.abs(view.cosYaw * view.cosPitch);
      } else {
        f.u.alpha = 1;
      }
    }
  }, [view, phase, camera.zoom]);

  const applyZoom = useCallback(() => {
    const dash = dashboard.current;
    if (!dash) {
      return;
    }
    const { p, tx, ty, k } = zoom.current;
    dash.style.transform = p ? `translate(${(tx * p).toFixed(2)}px, ${(ty * p).toFixed(2)}px) scale(${(1 + (k - 1) * p).toFixed(4)})` : "";
    dash.style.filter = p ? `blur(${(p * 18).toFixed(1)}px)` : "";
  }, [dashboard]);

  /** Points as the solid, flat bar on the dashboard. */
  const barFill = useCallback(
    (box: Box) => (to: Float32Array, color: Float32Array, delay: Float32Array, count: number) => {
      for (let i = 0; i < count; i++) {
        to[i * 3] = box.left + rand[i * 4] * box.width;
        to[i * 3 + 1] = box.top + rand[i * 4 + 1] * box.height;
        to[i * 3 + 2] = 0;
        color.set([BAR_COLOR[0], BAR_COLOR[1], BAR_COLOR[2], 1], i * 4);
        delay[i] = rand[i * 4 + 2];
      }
    },
    [rand],
  );
  const inkSize = (box: Box, count: number) => Math.min(4.5, Math.max(1.5, 2.3 * Math.sqrt((box.width * box.height) / Math.max(count, 1))));

  const show = useCallback(
    (next: Scene, duration: number, extra: { burst?: number; chaos?: number; spread?: number } = {}) => {
      const f = field.current;
      if (f) {
        f.morph(
          (to, color, delay, count) => {
            to.set(next.positions.subarray(0, count * 3));
            color.set(next.colors.subarray(0, count * 4));
            for (let i = 0; i < count; i++) {
              delay[i] = rand[i * 4 + 2];
            }
          },
          { duration, spread: extra.spread ?? 0.32, burst: extra.burst ?? 10, chaos: extra.chaos ?? 0 },
        );
        gsap.to(f.u, { size: next.pointSize, duration: Math.min(duration, 1.2), ease: "power1.inOut", overwrite: "auto" });
      }
      setScene(next);
    },
    [rand],
  );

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
    const first = buildScene("bar", seed, [], target, rand);
    const pace = prefersReducedMotion() ? 0.35 : 1;
    dash.style.willChange = "transform, filter";
    timeline.to(zoom.current, { p: 1, duration: 1.55 * pace, ease: "power2.inOut", onUpdate: applyZoom }, 0);
    // The dark ground is painted inside the canvas, so the light has something to add to.
    timeline.to(f ? f.u : backdropRef.current, f ? { back: 1, duration: 1.15 * pace, ease: "power1.inOut" } : { opacity: 1, duration: 1.15 * pace }, 0.2 * pace);
    if (f) {
      timeline.to(f.u, { add: 1, duration: 0.95 * pace, ease: "power1.inOut" }, 0.3 * pace);
      timeline.to(f.u, { noise: 0.55, duration: 1 }, 1.6 * pace);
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

    // Wheel and pinch are bound natively: React's wheel listeners are passive and could not stop the page zooming.
    const at = (event: { clientX: number; clientY: number }, factor: number) => {
      const now = live.current;
      if (now.phase === "ready") {
        moveCamera(zoomAt(now.camera, now.pivot, factor, event.clientX, event.clientY));
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const now = live.current;
      if (now.phase !== "ready") {
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        // a trackpad pinch arrives as a wheel with ctrl held
        at(event, Math.exp(-event.deltaY * 0.012));
      } else {
        moveCamera({ ...now.camera, panX: now.camera.panX - event.deltaX, panY: now.camera.panY - event.deltaY });
      }
    };
    // Safari reports a trackpad pinch as gesture events instead.
    let gestureZoom = 1;
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      gestureZoom = live.current.camera.zoom;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      const gesture = event as Event & { scale?: number; clientX?: number; clientY?: number };
      const now = live.current;
      at({ clientX: gesture.clientX ?? now.pivot.x, clientY: gesture.clientY ?? now.pivot.y }, (gestureZoom * (gesture.scale ?? 1)) / now.camera.zoom);
    };
    const block = (event: Event) => event.preventDefault();
    root.addEventListener("wheel", onWheel, { passive: false });
    root.addEventListener("touchmove", block, { passive: false });
    root.addEventListener("gesturestart", onGestureStart, { passive: false });
    root.addEventListener("gesturechange", onGestureChange, { passive: false });
    return () => {
      timeline.kill();
      cameraTween.current?.kill();
      root.removeEventListener("wheel", onWheel);
      root.removeEventListener("touchmove", block);
      root.removeEventListener("gesturestart", onGestureStart);
      root.removeEventListener("gesturechange", onGestureChange);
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

  // Every change of lens, focus, data or window size is one morph of the same points, seen from the front again.
  useEffect(() => {
    if (phase !== "ready") {
      return;
    }
    setSpot(null);
    setPinned(null);
    flyHome();
    show(buildScene(lens, model, focus, stage, rand), 1.7);
  }, [phase, lens, focus, model, stage, rand, show, flyHome]);

  // Light up the order under the pointer, or the one whose card is open.
  const lit = pinned ?? spot;
  useEffect(() => {
    const f = field.current;
    if (!f) {
      return;
    }
    if (lit) {
      f.u.hiStart = model.lineStart[lit.line];
      f.u.hiCount = model.lineCount[lit.line];
    }
    gsap.to(f.u, { hiAmt: lit ? (pinned ? 1 : 0.6) : 0, duration: 0.25, overwrite: "auto" });
  }, [lit, pinned, model]);

  const leave = useCallback(() => {
    const dash = dashboard.current;
    if (phase === "leaving" || !dash) {
      return;
    }
    setPhase("leaving");
    setHover(null);
    setSpot(null);
    setPinned(null);
    setScene(null);
    // Read where the bar sits now, with the dashboard back at rest for one synchronous moment.
    dash.style.visibility = "";
    dash.style.transform = "";
    const box = bar.getBoundingClientRect();
    applyZoom();
    const f = field.current;
    const pace = prefersReducedMotion() ? 0.35 : 1;
    flyHome(0.7 * pace);
    if (f) {
      f.morph(barFill(box), { duration: 1.25 * pace, spread: 0.2, burst: 22 });
      gsap.to(f.u, { add: 0, size: inkSize(box, f.count), noise: 0, hiAmt: 0, duration: 0.8 * pace, delay: 0.3 * pace, ease: "power1.inOut" });
    }
    gsap.to(f ? f.u : backdropRef.current, f ? { back: 0, duration: 0.9 * pace, delay: 0.25 * pace, ease: "power1.inOut" } : { opacity: 0, duration: 0.9 * pace });
    gsap.to(zoom.current, { p: 0, duration: 1.3 * pace, ease: "power2.inOut", onUpdate: applyZoom, onComplete: onClosed });
  }, [phase, dashboard, bar, applyZoom, barFill, flyHome, onClosed]);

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

  const zoomBy = (factor: number) => moveCamera(zoomAt(camera, pivot, factor, pivot.x + camera.panX, pivot.y + camera.panY));

  /* ── pointer: drag spins, shift-drag pans, two fingers pinch, a still click picks ── */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; camera: Camera; pan: boolean; moved: boolean; spread: number } | null>(null);

  const findUnder = (x: number, y: number) => {
    if (!scene) {
      return { spot: null, region: null };
    }
    if (canPick && !field.current?.moving) {
      const index = pickPoint(scene.positions, scene.placed, view, x, y);
      if (index >= 0 && owner[index] >= 0) {
        return { spot: { index, line: owner[index], x, y }, region: null };
      }
    }
    const on = toPlane(view, x, y);
    if (on) {
      for (let i = scene.regions.length - 1; i >= 0; i--) {
        if (inRegion(scene.regions[i], on.x, on.y)) {
          return { spot: null, region: scene.regions[i] };
        }
      }
    }
    return { spot: null, region: null };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (phase !== "ready") {
      return;
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // a pointer that is already gone cannot be captured; the gesture still works without it
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const all = [...pointers.current.values()];
    const spread = all.length === 2 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0;
    cameraTween.current?.kill();
    gesture.current = { x: event.clientX, y: event.clientY, camera: live.current.camera, pan: event.shiftKey || event.button !== 0, moved: all.length > 1, spread };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (phase !== "ready") {
      return;
    }
    const g = gesture.current;
    if (pointers.current.has(event.pointerId)) {
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    const all = [...pointers.current.values()];
    if (g && all.length === 2 && g.spread > 0) {
      // two fingers: zoom by how far they have spread, about the point between them
      const spread = Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y);
      moveCamera(zoomAt(g.camera, pivot, spread / g.spread, (all[0].x + all[1].x) / 2, (all[0].y + all[1].y) / 2));
      return;
    }
    if (g && all.length === 1) {
      const dx = event.clientX - g.x;
      const dy = event.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) < 4) {
        return;
      }
      if (!g.moved) {
        g.moved = true;
        setDragging(true);
        setHover(null);
        setSpot(null);
      }
      moveCamera(g.pan ? { ...g.camera, panX: g.camera.panX + dx, panY: g.camera.panY + dy } : { ...g.camera, yaw: g.camera.yaw + dx * SPIN, pitch: g.camera.pitch - dy * SPIN });
      return;
    }
    const under = findUnder(event.clientX, event.clientY);
    setSpot(under.spot);
    setHover(under.region ? { region: under.region, x: event.clientX, y: event.clientY } : null);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size > 0) {
      return;
    }
    gesture.current = null;
    setDragging(false);
    if (!g || g.moved || phase !== "ready") {
      return;
    }
    // a click that did not move
    const under = findUnder(event.clientX, event.clientY);
    if (under.spot) {
      setPinned({ index: under.spot.index, line: under.spot.line });
      setHover(null);
    } else if (pinned) {
      setPinned(null);
    } else if (under.region) {
      pickRegion(under.region);
    }
  };
  const onPointerLeave = () => {
    if (!gesture.current) {
      setHover(null);
      setSpot(null);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) {
      return;
    }
    if (event.key === "Escape") {
      if (pinned) {
        setPinned(null);
      } else {
        leave();
      }
    } else if (event.key === "ArrowRight") {
      step(1);
    } else if (event.key === "ArrowLeft") {
      step(-1);
    } else if (event.key === "+" || event.key === "=") {
      zoomBy(1.5);
    } else if (event.key === "-" || event.key === "_") {
      zoomBy(1 / 1.5);
    } else if (event.key === "0") {
      flyHome();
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
  const tipFlip = (x: number) => x > size.width - 300;
  // Labels are flat on the layout plane: fade them as it turns edge-on, where they would pile up.
  const facing = Math.abs(view.cosYaw * view.cosPitch);
  const labelOpacity = Math.min(1, Math.max(0, (facing - 0.2) / 0.3));
  // Zoomed in, the points fill the whole stage: the story steps back so it is not read through them.
  const copyOpacity = Math.min(1, Math.max(0, 1 - (camera.zoom - 1.05) / 0.3));
  const pinnedLine = pinned ? model.lines[pinned.line] : null;
  const pinnedAt = pinned && scene ? project(view, scene.positions[pinned.index * 3], scene.positions[pinned.index * 3 + 1], scene.positions[pinned.index * 3 + 2]) : null;
  const spotLine = spot && !pinned ? model.lines[spot.line] : null;
  const cardLeft = pinnedAt ? Math.min(Math.max(pinnedAt.x, 20), size.width - 20) : 0;
  const cardTop = pinnedAt ? Math.min(Math.max(pinnedAt.y, 150), size.height - 150) : 0;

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
        <svg className="eci-w-deco" width={size.width} height={size.height} style={{ opacity: labelOpacity }} aria-hidden="true">
          {scene?.deco.tiles.map((t, i) => <polygon key={"t" + i} points={outline(view, t)} className="eci-w-tile" />)}
          {scene?.deco.lines.map((l, i) => {
            const a = project(view, l.x1, l.y1);
            const b = project(view, l.x2, l.y2);
            return <line key={"l" + i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="eci-w-rule" />;
          })}
          {scene?.deco.texts.map((t, i) => {
            const p = project(view, t.x, t.y);
            return <text key={"x" + i} x={p.x} y={p.y} textAnchor={t.anchor} className={"eci-w-tick" + (t.strong ? " is-strong" : "") + (t.gold ? " is-gold" : "")}>{t.text}</text>;
          })}
          {hover && <polygon points={outline(view, hover.region.shape)} className="eci-w-ring" />}
        </svg>

        <div
          className={"eci-w-hit" + (dragging ? " is-dragging" : spot || (hover?.region.focus && detailed) ? " is-pick" : "")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onPointerLeave}
        />

        <div className="eci-w-labels" key={lens + focus.map((f) => f.value).join("|") + (detailed ? "d" : "s")} aria-hidden="true">
          <div style={{ opacity: labelOpacity }}>
            {scene?.labels.map((label) => {
              const p = project(view, label.x, label.y);
              return (
                <div key={label.id} className={`eci-w-label is-${label.align}`} style={{ left: p.x, top: p.y }}>
                  <div>
                    {label.title && <span className="t" style={{ color: label.color }}>{label.title}</span>}
                    {label.value && <span className="v">{label.value}</span>}
                    {label.sub && <span className="s">{label.sub}</span>}
                  </div>
                </div>
              );
            })}
          </div>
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

        <section className="eci-w-copy" aria-live="polite" style={{ opacity: copyOpacity, visibility: copyOpacity === 0 ? "hidden" : "visible" }}>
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

        <div className="eci-w-view" role="group" aria-label="View">
          <p className={"eci-w-view-note" + (canPick ? " is-on" : "")} role="status">
            {canPick ? "Points are clickable: each opens its order" : `Zoom to ${Math.round(PICK_ZOOM * 100)}% to pick single points`}
          </p>
          <div className="eci-w-zoom">
            <button aria-label="Zoom out" disabled={camera.zoom <= MIN_ZOOM} onClick={() => zoomBy(1 / 1.5)}>−</button>
            <input
              type="range"
              aria-label="Zoom"
              min={Math.log2(MIN_ZOOM)}
              max={Math.log2(MAX_ZOOM)}
              step={0.01}
              value={Math.log2(camera.zoom)}
              onChange={(event) => zoomBy(2 ** Number(event.target.value) / camera.zoom)}
            />
            <button aria-label="Zoom in" disabled={camera.zoom >= MAX_ZOOM} onClick={() => zoomBy(1.5)}>+</button>
            <output aria-label="Zoom level">{Math.round(camera.zoom * 100)}%</output>
            <button className="reset" disabled={isHome(camera)} onClick={() => flyHome()}>Reset view</button>
          </div>
          <p className="eci-w-view-keys">Drag to spin · pinch or ⌘-scroll to zoom · scroll or shift-drag to pan</p>
        </div>

        {hover && !spot && !pinned && (
          <div className={"eci-w-tip" + (tipFlip(hover.x) ? " is-flip" : "")} style={{ left: hover.x, top: hover.y }} role="status">
            <b>{hover.region.tip.title}</b>
            {hover.region.tip.rows.map(([name, value]) => (
              <div key={name}><span>{name}</span><span>{value}</span></div>
            ))}
            {hover.region.tip.hint && detailed && <em>{hover.region.tip.hint}</em>}
          </div>
        )}

        {spot && spotLine && (
          <div className={"eci-w-tip" + (tipFlip(spot.x) ? " is-flip" : "")} style={{ left: spot.x, top: spot.y }} role="status">
            <b>{spotLine.title}</b>
            <div><span>Order #{spotLine.id}</span><span>{fmtUSD2(spotLine.total)}</span></div>
            <em>Click for this order</em>
          </div>
        )}

        {pinned && pinnedLine && pinnedAt && (
          <div className={"eci-w-card" + (tipFlip(cardLeft) ? " is-flip" : "")} style={{ left: cardLeft, top: cardTop }} role="dialog" aria-label={`Order ${pinnedLine.id}`}>
            <button className="eci-w-card-x" aria-label="Close order" onClick={() => setPinned(null)}>×</button>
            <span className="k">Order #{pinnedLine.id}</span>
            <b>{pinnedLine.title}</b>
            <dl>
              <div><dt>Order total</dt><dd>{fmtUSD2(pinnedLine.total)}</dd></div>
              <div><dt>Category</dt><dd><i style={{ background: categoryColor(model, model.categories.indexOf(pinnedLine.category)) }} />{pinnedLine.category}</dd></div>
              <div><dt>Vendor</dt><dd>{pinnedLine.vendor}</dd></div>
              <div><dt>Quantity</dt><dd>{fmtInt(pinnedLine.quantity)}</dd></div>
              <div><dt>Date</dt><dd>{dateOfDay(model.quarter, pinnedLine.day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</dd></div>
              <div><dt>Customer in</dt><dd>{pinnedLine.city}, {pinnedLine.state}</dd></div>
              <div><dt>Found us via</dt><dd>{pinnedLine.source}</dd></div>
              {pinnedLine.discount > 0 && <div><dt>Discount</dt><dd>{fmtUSD2(pinnedLine.discount)}</dd></div>}
            </dl>
            <p>
              This point is {fmtUSD(model.unit)} of that order. Its {fmtInt(model.lineCount[pinned.line])} {model.lineCount[pinned.line] === 1 ? "point is" : "points are"} lit.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
