import type { ReactNode } from "react";

import type { QuarterPoint } from "../dashboard/overview";
import { WEEKDAYS, dateOfDay } from "../lib/dates";
import { fmtCompact, fmtInt, fmtShare, fmtUSD, fmtUSD2, plural } from "../lib/format";

import { type LensKey, monthName } from "./layouts";
import { type Focus, type Model, activeLines, groupBy, keyOf, totalsOf } from "./model";

/**
 * The words beside the points. Every sentence is computed from the rows on screen: rankings, shares
 * and differences only, no causes and no forecasts.
 */

export type Story = { kicker: string; headline: ReactNode; body: ReactNode[] };

const B = ({ children }: { children: ReactNode }) => <b>{children}</b>;
const joinNames = (names: string[]) =>
  names.length <= 1 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];

export function scopeLabel(model: Model, focus: readonly Focus[]): string {
  return [model.quarter.label, ...focus.map((f) => f.label)].join(" · ");
}

export function tellStory(lens: LensKey, model: Model, focus: readonly Focus[], point: QuarterPoint, previous: QuarterPoint | undefined): Story {
  const lines = activeLines(model, focus);
  const scope = totalsOf(model, lines);
  const where = focus.length ? focus.map((f) => f.label).join(" · ") : model.quarter.label;
  const by = (dim: Parameters<typeof keyOf>[1]) => groupBy(model, lines, (line) => keyOf(line, dim));
  const perPoint = model.unit === 1 ? "one dollar" : fmtUSD(model.unit);

  if (lens === "bar") {
    if (focus.length) {
      return {
        kicker: "The bar, opened",
        headline: <>What is left of the bar: <em>{where}</em></>,
        body: [
          <>The lit points are <B>{fmtUSD(scope.revenue)}</B> from <B>{plural(scope.orders, "order")}</B>: {fmtShare(scope.revenue, point.revenue, 1)} of the quarter. The rest of the bar has drifted off as dust.</>,
          <>Clear a focus above to bring those dollars back.</>,
        ],
      };
    }
    const change = previous && previous.revenue > 0 ? point.revenue / previous.revenue - 1 : null;
    return {
      kicker: "The bar, opened",
      headline: <>Inside the <em>{fmtCompact(point.units)}</em> bar</>,
      body: [
        <>The dashboard titles this bar “Orders”. What it counts is units sold: <B>{fmtInt(point.units)}</B> of them, across <B>{plural(point.orders, "order")}</B>.</>,
        <>
          Together they brought in <B>{fmtUSD(point.revenue)}</B>
          {change != null && previous && <>, {Math.abs(change * 100).toFixed(0)}% {change >= 0 ? "more" : "less"} than {previous.quarter.label}</>}. Every point of light is {perPoint} of it, colored by product category.
        </>,
      ],
    };
  }

  if (lens === "category" || lens === "source") {
    const groups = by(lens);
    const top = groups[0];
    const second = groups[1];
    const noun = lens === "category" ? "category" : "channel";
    const body: ReactNode[] = [];
    if (second) {
      body.push(
        <><B>{top.key}</B> brought in <B>{fmtUSD(top.revenue)}</B>, {fmtShare(top.revenue, scope.revenue)} of {where}. That is {fmtUSD(top.revenue - second.revenue)} ahead of {second.key}.</>,
      );
      if (model.detailed) {
        const byValue = [...groups].sort((a, b) => b.revenue / b.orders - a.revenue / a.orders);
        const high = byValue[0];
        const low = byValue[byValue.length - 1];
        body.push(
          <>An average order is worth {fmtUSD2(low.revenue / low.orders)} in {low.key} and {fmtUSD2(high.revenue / high.orders)} in {high.key}.{lens === "source" && " The bands inside each column are product categories."}</>,
        );
      }
    } else {
      body.push(<>Only one {noun} is in view: <B>{top.key}</B>, with {fmtUSD(top.revenue)} from {plural(top.orders, "order")}.</>);
    }
    return {
      kicker: lens === "category" ? "By product category" : "By channel",
      headline: second ? (lens === "category" ? <><em>{top.key}</em> leads</> : <><em>{top.key}</em> sends the most</>) : <>All <em>{top.key}</em></>,
      body,
    };
  }

  if (lens === "product") {
    const groups = by("product");
    let running = 0;
    let half = 0;
    for (const g of groups) {
      running += g.revenue;
      half++;
      if (running >= scope.revenue / 2) {
        break;
      }
    }
    const top = groups[0];
    return {
      kicker: "By product",
      headline: groups.length > 1 ? <><em>{half}</em> of {fmtInt(groups.length)} products make half the revenue</> : <>One product: <em>{top.key}</em></>,
      body: [
        <>The best seller is <B>{top.key}</B>: {fmtUSD(top.revenue)} from {plural(top.orders, "order")}, {fmtShare(top.revenue, scope.revenue, 1)} of {where}.</>,
        <>Each disc is one product and its area is its revenue. Hover any disc to read it; click to follow that product.</>,
      ],
    };
  }

  if (lens === "state") {
    const groups = by("state");
    const five = groups.slice(0, 5).reduce((sum, g) => sum + g.revenue, 0);
    return {
      kicker: "By customer state",
      headline: <><em>{groups[0].key}</em> buys the most</>,
      body: [
        <>Customers in <B>{plural(groups.length, "state")}</B> ordered. {joinNames(groups.slice(0, 3).map((g) => g.key))} lead, and the top five states account for {fmtShare(five, scope.revenue)} of {where}.</>,
        <>Each state’s disc is its revenue. The rings inside it are product categories.</>,
      ],
    };
  }

  if (lens === "time") {
    const perDay = new Map<number, { revenue: number; orders: number }>();
    for (const index of lines) {
      const line = model.lines[index];
      const day = perDay.get(line.day) ?? { revenue: 0, orders: 0 };
      day.revenue += line.total;
      day.orders += 1;
      perDay.set(line.day, day);
    }
    const best = [...perDay.entries()].sort((a, b) => b[1].revenue - a[1].revenue)[0];
    const weekdayRevenue = Array<number>(7).fill(0);
    const weekdayCount = Array<number>(7).fill(0);
    for (let day = 0; day < model.quarter.days; day++) {
      const weekday = dateOfDay(model.quarter, day).getUTCDay();
      weekdayCount[weekday]++;
      weekdayRevenue[weekday] += perDay.get(day)?.revenue ?? 0;
    }
    const averages = weekdayRevenue.map((revenue, weekday) => revenue / Math.max(weekdayCount[weekday], 1));
    const strongest = averages.indexOf(Math.max(...averages));
    const weakest = averages.indexOf(Math.min(...averages));
    const months = [0, 1, 2].map((month) => ({ name: monthName(model, month), revenue: totalsOf(model, lines.filter((index) => model.lines[index].month === month)).revenue }));
    const bestDate = dateOfDay(model.quarter, best[0]).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
    return {
      kicker: "Day by day",
      headline: <><em>{WEEKDAYS[strongest]}s</em> run highest</>,
      body: [
        <>An average {WEEKDAYS[strongest]} brought in {fmtUSD(averages[strongest])}, against {fmtUSD(averages[weakest])} on a {WEEKDAYS[weakest]}. The best single day was <B>{bestDate}</B>: {fmtUSD(best[1].revenue)} from {plural(best[1].orders, "order")}.</>,
        <>Month by month: {months.map((m, i) => <span key={m.name}>{i > 0 && " → "}{m.name} {fmtUSD(m.revenue)}</span>)}. Click a month under the axis to focus on it.</>,
      ],
    };
  }

  // every order
  const totals = lines.map((index) => model.lines[index].total).sort((a, b) => a - b);
  const median = totals.length % 2 ? totals[(totals.length - 1) / 2] : (totals[totals.length / 2 - 1] + totals[totals.length / 2]) / 2;
  const largest = lines.reduce((a, b) => (model.lines[b].total > model.lines[a].total ? b : a), lines[0]);
  const tenth = Math.max(1, Math.round(totals.length / 10));
  const topTenth = totals.slice(-tenth).reduce((a, b) => a + b, 0);
  const discounted = lines.filter((index) => model.lines[index].discount > 0);
  return {
    kicker: "Every order",
    headline: <><em>{fmtInt(lines.length)}</em> {lines.length === 1 ? "order" : "orders"}, one disc each</>,
    body: [
      <>The median order is <B>{fmtUSD2(median)}</B>. The largest, {fmtUSD2(model.lines[largest].total)}, was for {model.lines[largest].title}.</>,
      <>
        The largest tenth of orders bring in {fmtShare(topTenth, scope.revenue)} of {where}.
        {discounted.length > 0 && <> {plural(discounted.length, "order")} carried a discount, worth {fmtUSD(scope.discount)} in total.</>} Hover any disc to read the order.
      </>,
    ],
  };
}
