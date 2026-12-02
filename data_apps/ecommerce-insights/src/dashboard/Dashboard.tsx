import { type MetabaseCard, StaticQuestion } from "@metabase/embedding-sdk-react";
import { useMetabaseQuery, useMetabaseQueryObject } from "@metabase/embedding-sdk-react/data-app";
import { type ReactNode, type Ref, useMemo } from "react";

import { errorMessage } from "../lib/errors";
import { fmtInt } from "../lib/format";
import {
  monthlyRevenueByCategory,
  ordersByCategory,
  ordersByCategoryPerQuarter,
  ordersThisQuarter,
  revenueBySourcePerQuarter,
  revenuePerQuarter,
  revenueThisQuarter,
} from "../metabase.queries";

import { ComboChart, type DrillRequest } from "./ComboChart";
import type { QuarterPoint } from "./overview";
import { withinWindow } from "./overview.query";

/** The category colors the dashboard's questions set. */
const CATEGORY_COLORS: Record<string, string> = {
  Doohickey: "#7172AD",
  Gadget: "#A989C5",
  Gizmo: "#C7EAEA",
  Widget: "#227FD2",
};
const SERIES_COLORS = Object.fromEntries(Object.entries(CATEGORY_COLORS).map(([name, color]) => [name, { color }]));

/** The goal set on the dashboard's "Revenue goal for this quarter" question. */
const REVENUE_GOAL = 250_000;
/** The color ranges set on the dashboard's "Total orders this quarter" question. */
const ORDER_SEGMENTS = [
  { max: 1500, color: "#E75454" },
  { max: 1700, color: "#51528D" },
  { max: Infinity, color: "#689735" },
];

type Range = readonly [string, string];

type Props = {
  rootRef: Ref<HTMLDivElement>;
  range: Range;
  quarters: { points: QuarterPoint[]; isLoading: boolean; error: unknown };
  hiddenBar: number | null;
  onDrill: (request: DrillRequest) => void;
};

export function Dashboard({ rootRef, range, quarters, hiddenBar, onDrill }: Props) {
  return (
    <div className="eci-dash" ref={rootRef}>
      <header className="eci-head">
        <div className="eci-wrap">
          <h1>E-commerce Insights</h1>
          <div className="eci-tabs"><span className="is-on">Overview</span></div>
        </div>
      </header>
      <main className="eci-wrap eci-body">
        <h2>Overall Business Health</h2>
        <p className="eci-note">
          Business KPIs <em>look strong</em> based on the consistent MoM revenue growth following the growth in the number of orders
        </p>
        <div className="eci-grid eci-g3">
          <RevenuePerQuarter range={range} />
          <RevenueGoal />
          <OrdersThisQuarter />
        </div>
        <Card title="Revenue and orders over time" badge="Click a quarter to explore it">
          <PanelState isLoading={quarters.isLoading} error={quarters.error} isEmpty={quarters.points.length === 0} height={330}>
            <ComboChart points={quarters.points} onDrill={onDrill} hiddenIndex={hiddenBar} />
          </PanelState>
        </Card>
        <h2>Deeper Dive</h2>
        <p className="eci-note">Widget and Gizmo are our leading products, generating the most revenue and orders</p>
        <div className="eci-grid eci-g2">
          <OrdersDonut />
          <MonthlyRevenue />
        </div>
        <OrdersLines range={range} />
        <SourcePivot range={range} />
      </main>
    </div>
  );
}

function Card({ title, badge, children, className }: { title?: string; badge?: string; children: ReactNode; className?: string }) {
  return (
    <section className={"eci-card" + (className ? " " + className : "")}>
      {title && (
        <div className="eci-card-t">
          <span>{title}</span>
          {badge && <span className="eci-badge">{badge}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

function PanelState({ isLoading, error, isEmpty, height, children }: { isLoading: boolean; error: unknown; isEmpty?: boolean; height: number; children: ReactNode }) {
  if (error) {
    return <div className="eci-state" style={{ minHeight: height }} role="alert">{errorMessage(error)}</div>;
  }
  if (isLoading) {
    return <div className="eci-skeleton" style={{ height }} aria-busy="true" aria-label="Loading" />;
  }
  if (isEmpty) {
    return <div className="eci-state" style={{ minHeight: height }}>No results</div>;
  }
  return <>{children}</>;
}

function RevenuePerQuarter({ range }: { range: Range }) {
  const { query, isLoading, error } = useMetabaseQueryObject(revenuePerQuarter, withinWindow(range));
  const card = useMemo(
    () =>
      query
        ? ({
            query,
            visualization: "smartscalar",
            visualizationSettings: {
              "scalar.comparisons": [
                { id: "previous-quarter", type: "previousPeriod" },
                { id: "four-quarters-ago", type: "periodsAgo", value: 4 },
              ],
              column_settings: { '["name","sum"]': { decimals: 0 } },
            },
          } satisfies MetabaseCard)
        : null,
    [query],
  );
  return (
    <Card title="Revenue per quarter">
      <PanelState isLoading={isLoading || !card} error={error} height={176}>
        {card && <StaticQuestion card={card} height={176} title={false} />}
      </PanelState>
    </Card>
  );
}

/** Hand-drawn: the goal lives on the dashboard's question, and the SDK's progress chart takes none. */
function RevenueGoal() {
  const { data, isLoading, error } = useMetabaseQuery(revenueThisQuarter);
  const value = data?.rows[0]?.sum ?? null;
  const share = value == null ? 0 : Math.min(value / REVENUE_GOAL, 1);
  return (
    <Card title="Revenue goal for this quarter">
      <PanelState isLoading={isLoading || (data == null && !error)} error={error} isEmpty={value == null} height={120}>
        <div className="eci-goal" role="img" aria-label={`Revenue this quarter ${fmtInt(value ?? 0)} of a ${fmtInt(REVENUE_GOAL)} goal`}>
          <div className="eci-goal-mark" style={{ left: `${share * 100}%` }}>
            <span>{fmtInt(value ?? 0)}</span>
            <i />
          </div>
          <div className="eci-goal-bar"><b style={{ width: `${share * 100}%` }} /></div>
          <div className="eci-goal-ends"><span>0</span><span>Goal {fmtInt(REVENUE_GOAL)}</span></div>
        </div>
      </PanelState>
    </Card>
  );
}

/** Hand-drawn: the number takes its color from the ranges set on the dashboard's question. */
function OrdersThisQuarter() {
  const { data, isLoading, error } = useMetabaseQuery(ordersThisQuarter);
  const value = data?.rows[0]?.count ?? null;
  const color = ORDER_SEGMENTS.find((segment) => (value ?? 0) <= segment.max)?.color;
  return (
    <Card className="eci-kpi">
      <PanelState isLoading={isLoading || (data == null && !error)} error={error} isEmpty={value == null} height={150}>
        <div className="eci-number" style={{ color }}>{fmtInt(value ?? 0)}</div>
        <div className="eci-kpi-l">Total orders this quarter</div>
      </PanelState>
    </Card>
  );
}

function OrdersDonut() {
  const { query, isLoading, error } = useMetabaseQueryObject(ordersByCategory);
  const card = useMemo(
    () =>
      query
        ? ({
            query,
            visualization: "pie",
            visualizationSettings: {
              "pie.colors": CATEGORY_COLORS,
              "pie.percent_visibility": "both",
              "pie.decimal_places": 0,
              "pie.show_labels": false,
              "pie.sort_rows": false,
            },
          } satisfies MetabaseCard)
        : null,
    [query],
  );
  return (
    <Card title="Total orders by product category">
      <PanelState isLoading={isLoading || !card} error={error} height={250}>
        {card && <StaticQuestion card={card} height={250} title={false} />}
      </PanelState>
    </Card>
  );
}

function MonthlyRevenue() {
  const { query, isLoading, error } = useMetabaseQueryObject(monthlyRevenueByCategory);
  const card = useMemo(
    () =>
      query
        ? ({
            query,
            visualization: "bar",
            visualizationSettings: {
              "graph.dimensions": ["CREATED_AT", "CATEGORY"],
              "graph.metrics": ["sum"],
              "graph.show_values": true,
              "graph.x_axis.title_text": "",
              "graph.y_axis.title_text": "",
              "stackable.stack_type": "stacked",
              series_settings: SERIES_COLORS,
            },
          } satisfies MetabaseCard)
        : null,
    [query],
  );
  return (
    <Card title="Revenue by product category">
      <PanelState isLoading={isLoading || !card} error={error} height={250}>
        {card && <StaticQuestion card={card} height={250} title={false} />}
      </PanelState>
    </Card>
  );
}

function OrdersLines({ range }: { range: Range }) {
  const { query, isLoading, error } = useMetabaseQueryObject(ordersByCategoryPerQuarter, withinWindow(range));
  const card = useMemo(
    () =>
      query
        ? ({
            query,
            visualization: "line",
            visualizationSettings: {
              "graph.dimensions": ["CREATED_AT", "CATEGORY"],
              "graph.metrics": ["count"],
              "graph.show_values": true,
              "graph.show_goal": true,
              "graph.goal_value": 500,
              "graph.x_axis.title_text": "",
              "graph.y_axis.title_text": "",
              series_settings: { ...SERIES_COLORS, Doohickey: { color: CATEGORY_COLORS.Doohickey, display: "area" } },
            },
          } satisfies MetabaseCard)
        : null,
    [query],
  );
  return (
    <Card title="Orders by product category">
      <PanelState isLoading={isLoading || !card} error={error} height={280}>
        {card && <StaticQuestion card={card} height={280} title={false} />}
      </PanelState>
    </Card>
  );
}

function SourcePivot({ range }: { range: Range }) {
  const { query, isLoading, error } = useMetabaseQueryObject(revenueBySourcePerQuarter, withinWindow(range));
  const card = useMemo(
    () =>
      query
        ? ({
            query,
            visualization: "table",
            visualizationSettings: {
              "table.pivot": true,
              "table.column_formatting": [
                {
                  type: "range",
                  columns: ["sum"],
                  colors: ["white", "#A7D07C"],
                  min_type: null,
                  max_type: null,
                  min_value: 0,
                  max_value: 100,
                },
              ],
            },
          } satisfies MetabaseCard)
        : null,
    [query],
  );
  return (
    <Card title="Orders according to sources per quarter">
      <PanelState isLoading={isLoading || !card} error={error} height={300}>
        {card && <StaticQuestion card={card} height={300} title={false} />}
      </PanelState>
    </Card>
  );
}
