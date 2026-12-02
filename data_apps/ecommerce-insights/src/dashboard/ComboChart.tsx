import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { fmtCompact, fmtInt, fmtUSD2 } from "../lib/format";

import type { QuarterPoint } from "./overview";

export type DrillRequest = { index: number; bar: SVGRectElement };

type Props = {
  points: QuarterPoint[];
  onDrill: (request: DrillRequest) => void;
  /** The quarter whose bar is currently drawn by the drill-down instead of the chart. */
  hiddenIndex: number | null;
};

const HEIGHT = 300;
const M = { left: 54, right: 50, top: 28, bottom: 36 };
const REVENUE = "#88BF4D";
const ORDERS = "#7172AD";

function niceScale(max: number, ticks: number): { max: number; step: number } {
  if (max <= 0) {
    return { max: 1, step: 1 };
  }
  const raw = max / ticks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / magnitude;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * magnitude;
  return { max: Math.ceil(max / step) * step, step };
}

const axisLabel = (v: number) => (v === 0 ? "0" : v >= 1000 ? (v / 1000).toFixed(1) + "k" : String(v));

/**
 * "Revenue and orders over time", hand-drawn so a quarter can be clicked: Metabase's own chart
 * components report no click. Series, colors and labels follow the dashboard's question.
 */
export function ComboChart({ points, onDrill, hiddenIndex }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const bars = useRef<(SVGRectElement | null)[]>([]);
  const [width, setWidth] = useState(960);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) {
      return;
    }
    const measure = () => setWidth(Math.max(320, el.clientWidth || 960));
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const left = M.left;
  const right = width - M.right;
  const bottom = HEIGHT - M.bottom;
  const plotH = bottom - M.top;
  const band = (right - left) / Math.max(points.length, 1);
  const barW = Math.min(band * 0.72, 118);
  const revenueScale = niceScale(Math.max(...points.map((p) => p.revenue), 0), 7);
  const unitsScale = niceScale(Math.max(...points.map((p) => p.units), 0), 6);
  const x = (i: number) => left + band * (i + 0.5);
  const yRevenue = (v: number) => bottom - (v / revenueScale.max) * plotH;
  const yUnits = (v: number) => bottom - (v / unitsScale.max) * plotH;
  const linePath = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${yRevenue(p.revenue).toFixed(1)}`).join(" ");

  const drill = (index: number) => {
    const bar = bars.current[index];
    if (bar) {
      onDrill({ index, bar });
    }
  };
  const onKey = (event: KeyboardEvent, index: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      drill(index);
    }
  };

  const ticks = (scale: { max: number; step: number }) =>
    Array.from({ length: Math.round(scale.max / scale.step) + 1 }, (_, k) => k * scale.step);
  const hovered = hover == null ? null : points[hover];
  const tipLeft = hover == null ? 0 : Math.min(Math.max(x(hover), 110), width - 110);

  return (
    <div className="eci-combo" ref={wrap}>
      <div className="eci-legend">
        <span><i style={{ background: REVENUE }} />Revenue</span>
        <span><i style={{ background: ORDERS }} />Orders</span>
      </div>
      <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="group" aria-label="Revenue and orders over time, by quarter">
        {ticks(revenueScale).map((v) => (
          <g key={"l" + v}>
            <line x1={left} x2={right} y1={yRevenue(v)} y2={yRevenue(v)} stroke="#EDEFF1" />
            <text x={left - 10} y={yRevenue(v) + 4} textAnchor="end" className="eci-axis">{axisLabel(v)}</text>
          </g>
        ))}
        {ticks(unitsScale).map((v) => (
          <text key={"r" + v} x={right + 10} y={yUnits(v) + 4} className="eci-axis">{axisLabel(v)}</text>
        ))}
        {points.map((p, i) => {
          const top = yUnits(p.units);
          return (
            <rect
              key={p.quarter.start}
              ref={(el) => { bars.current[i] = el; }}
              className={"eci-bar" + (hover === i ? " is-hover" : "")}
              x={x(i) - barW / 2}
              y={top}
              width={barW}
              height={Math.max(bottom - top, 1)}
              fill={ORDERS}
              style={{ visibility: hiddenIndex === i ? "hidden" : "visible" }}
            />
          );
        })}
        <path d={linePath} fill="none" stroke={REVENUE} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => {
          const barLabelY = yUnits(p.units) - 6;
          let lineLabelY = yRevenue(p.revenue) - 10;
          if (Math.abs(lineLabelY - barLabelY) < 14) {
            lineLabelY = Math.min(lineLabelY, barLabelY) - 14;
          }
          return (
            <g key={"v" + p.quarter.start} style={{ visibility: hiddenIndex === i ? "hidden" : "visible" }}>
              <text x={x(i)} y={barLabelY} className="eci-value">{fmtCompact(p.units)}</text>
              <text x={x(i)} y={lineLabelY} className="eci-value">{fmtCompact(p.revenue)}</text>
            </g>
          );
        })}
        {points.map((p, i) => (
          <text key={"x" + p.quarter.start} x={x(i)} y={HEIGHT - 12} textAnchor="middle" className="eci-axis">{p.quarter.label}</text>
        ))}
        {points.map((p, i) => (
          <rect
            key={"h" + p.quarter.start}
            className="eci-hit"
            x={left + band * i}
            y={M.top - 20}
            width={band}
            height={plotH + 20}
            fill="transparent"
            role="button"
            tabIndex={0}
            aria-label={`${p.quarter.label}: revenue ${fmtInt(p.revenue)}, orders ${fmtInt(p.units)}. Explore this quarter`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover((h) => (h === i ? null : h))}
            onFocus={() => setHover(i)}
            onBlur={() => setHover((h) => (h === i ? null : h))}
            onClick={() => drill(i)}
            onKeyDown={(event) => onKey(event, i)}
          />
        ))}
      </svg>
      {hovered && (
        <div className="eci-tip" style={{ left: tipLeft, top: Math.max(yUnits(hovered.units) - 8, 96) }} role="status">
          <div className="eci-tip-t">{hovered.quarter.label}</div>
          <div className="eci-tip-r"><span><i style={{ background: REVENUE }} />Revenue</span><b>{fmtUSD2(hovered.revenue).slice(1)}</b></div>
          <div className="eci-tip-r"><span><i style={{ background: ORDERS }} />Orders</span><b>{fmtInt(hovered.units)}</b></div>
          <div className="eci-tip-r"><span>Count</span><b>{fmtInt(hovered.orders)}</b></div>
          <div className="eci-tip-r"><span>Sum of Discount</span><b>{fmtUSD2(hovered.discount).slice(1)}</b></div>
          <div className="eci-tip-cta">Click to explore this quarter →</div>
        </div>
      )}
    </div>
  );
}
