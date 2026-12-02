import {
  aggregations,
  breakout,
  defineQuery,
  filter,
} from "@metabase/embedding-sdk-react/data-app";

import { numberOfOrders, orders, revenue } from "./metabase.schema";

// Columns reached from Orders through its foreign keys (Product ID, User ID).
const product = revenue.dimensions.products;
const customer = revenue.dimensions.people;

/* ── Overview: the questions behind the E-commerce Insights "Overview" tab ── */

// "Revenue per quarter" (trend number)
export const revenuePerQuarter = defineQuery({
  entityId: "zEdMwrFyZFw0SGeRFV8vY",
  source: orders,
  aggregations: [revenue],
  breakouts: [breakout(orders.fields.createdAt, { unit: "quarter" })],
});

// "Revenue goal for this quarter" (progress bar)
export const revenueThisQuarter = defineQuery({
  entityId: "jLg4vtkOw2R_mECmqi02b",
  source: orders,
  aggregations: [revenue],
  filters: [filter(orders.fields.createdAt, "time-interval", [0, "quarter"])],
});

// "Total orders this quarter" (number)
export const ordersThisQuarter = defineQuery({
  entityId: "VLaBClcUbz0IXGS7jW_rb",
  source: orders,
  aggregations: [aggregations.count()],
  breakouts: [breakout(orders.fields.createdAt, { unit: "quarter" })],
  filters: [filter(orders.fields.createdAt, "time-interval", [0, "quarter"])],
});

// "Revenue and orders over time" (the clickable combo chart)
export const quarterlyByCategory = defineQuery({
  entityId: "VH85qoNC45xVEInx75Hdm",
  source: orders,
  aggregations: [
    aggregations.metric(revenue, { name: "revenue" }),
    aggregations.sum(orders.fields.quantity, { name: "units" }),
    aggregations.sum(orders.fields.discount, { name: "discount" }),
    aggregations.count({ name: "orders" }),
  ],
  breakouts: [breakout(orders.fields.createdAt, { unit: "quarter" }), breakout(product.category)],
});

// "Total orders by product category" (donut)
export const ordersByCategory = defineQuery({
  entityId: "gFF1mjrHtWgsgMAwJJbq2",
  source: orders,
  aggregations: [numberOfOrders],
  breakouts: [breakout(product.category)],
});

// "Revenue by product category" (stacked bars, last four full months)
export const monthlyRevenueByCategory = defineQuery({
  entityId: "JxBCNBoXpxNymuJ0DhV4N",
  source: orders,
  aggregations: [revenue],
  breakouts: [breakout(orders.fields.createdAt, { unit: "month" }), breakout(product.category)],
  filters: [filter(orders.fields.createdAt, "time-interval", [-4, "month"])],
});

// "Orders by product category" (lines)
export const ordersByCategoryPerQuarter = defineQuery({
  entityId: "O6GfRAlN3BCYJdCb8QF2s",
  source: orders,
  aggregations: [numberOfOrders],
  breakouts: [breakout(product.category), breakout(orders.fields.createdAt, { unit: "quarter" })],
});

// "Orders according to sources per quarter" (pivot of revenue)
export const revenueBySourcePerQuarter = defineQuery({
  entityId: "EFZb-vGM29Q8UL25lsM6b",
  source: orders,
  aggregations: [revenue],
  breakouts: [breakout(orders.fields.createdAt, { unit: "quarter" }), breakout(customer.source)],
});

/* ── Drill-down: every order line, filtered to one quarter at runtime ── */

export const orderLines = defineQuery({
  entityId: "2oPhLVPN0uZiy61AU3HoS",
  source: orders,
  fields: [
    orders.fields.id,
    orders.fields.createdAt,
    orders.fields.total,
    orders.fields.discount,
    orders.fields.quantity,
    product.title,
    product.category,
    product.vendor,
    customer.state,
    customer.city,
    customer.source,
  ],
});
