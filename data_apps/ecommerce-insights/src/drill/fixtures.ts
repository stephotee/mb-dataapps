import type { QuarterPoint } from "../dashboard/overview";
import { quarterFromStart } from "../lib/dates";

/** A small quarter for tests: four orders, two categories, $300. */
export const point: QuarterPoint = {
  quarter: quarterFromStart("2026-07-01"),
  revenue: 300,
  units: 30,
  discount: 4,
  orders: 4,
  byCategory: [
    { name: "Widget", totals: { revenue: 180, units: 18, orders: 2 } },
    { name: "Gizmo", totals: { revenue: 120, units: 12, orders: 2 } },
  ],
};

export const rows = [
  { ID: 1, CREATED_AT: "2026-07-04T10:00:00Z", TOTAL: 100, DISCOUNT: null, QUANTITY: 10, TITLE: "Small Widget", CATEGORY: "Widget", VENDOR: "Acme", STATE: "TX", CITY: "Austin", SOURCE: "Google" },
  { ID: 2, CREATED_AT: "2026-08-15T10:00:00Z", TOTAL: 80, DISCOUNT: 4, QUANTITY: 8, TITLE: "Large Widget", CATEGORY: "Widget", VENDOR: "Acme", STATE: "CA", CITY: "Fresno", SOURCE: "Organic" },
  { ID: 3, CREATED_AT: "2026-09-30T23:00:00Z", TOTAL: 70, DISCOUNT: null, QUANTITY: 7, TITLE: "Plain Gizmo", CATEGORY: "Gizmo", VENDOR: "Bolt", STATE: "TX", CITY: "Dallas", SOURCE: "Google" },
  { ID: 4, CREATED_AT: "2026-09-01T00:00:00Z", TOTAL: 50, DISCOUNT: null, QUANTITY: 5, TITLE: "Plain Gizmo", CATEGORY: "Gizmo", VENDOR: "Bolt", STATE: "ZZ", CITY: "Nowhere", SOURCE: "Twitter" },
];
