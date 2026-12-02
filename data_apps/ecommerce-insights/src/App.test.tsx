import { mockDataAppQuery } from "@metabase/embedding-sdk-react/testing";
import { screen } from "@testing-library/react";
import { expect, it } from "vitest";

import App from "./App";
import { withinWindow } from "./dashboard/overview.query";
import { dashboardWindow } from "./lib/dates";
import {
  monthlyRevenueByCategory,
  ordersByCategory,
  ordersByCategoryPerQuarter,
  ordersThisQuarter,
  quarterlyByCategory,
  revenueBySourcePerQuarter,
  revenuePerQuarter,
  revenueThisQuarter,
} from "./metabase.queries";
import { renderWithProviders } from "./test/render";

const window = withinWindow(dashboardWindow());

it("rebuilds the Overview and offers each quarter for drilling", async () => {
  renderWithProviders(<App />, {
    dataAppQueries: [
      mockDataAppQuery(quarterlyByCategory, window, [
        { CREATED_AT: "2026-07-01", CATEGORY: "Widget", revenue: 30000, units: 3000, discount: 300, orders: 500 },
        { CREATED_AT: "2026-07-01", CATEGORY: "Gizmo", revenue: 26686.65, units: 2746, discount: 221.01, orders: 504 },
        { CREATED_AT: "2026-10-01", CATEGORY: "Widget", revenue: 67863.4, units: 4222, discount: 738.56, orders: 1166 },
      ]),
      mockDataAppQuery(revenuePerQuarter, window, []),
      mockDataAppQuery(revenueThisQuarter, [{ sum: 67863.4 }]),
      mockDataAppQuery(ordersThisQuarter, [{ CREATED_AT: "2026-10-01", count: 1166 }]),
      mockDataAppQuery(ordersByCategory, []),
      mockDataAppQuery(monthlyRevenueByCategory, []),
      mockDataAppQuery(ordersByCategoryPerQuarter, window, []),
      mockDataAppQuery(revenueBySourcePerQuarter, window, []),
    ],
  });

  expect(screen.getByRole("heading", { name: "E-commerce Insights" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Overall Business Health" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Deeper Dive" })).toBeInTheDocument();

  // the clickable chart sums the categories of a quarter
  expect(await screen.findByRole("button", { name: /Q3 2026: revenue 56,687, orders 5,746/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Q4 2026: revenue 67,863, orders 4,222/ })).toBeInTheDocument();

  // the two hand-drawn KPIs
  expect(await screen.findByText("1,166")).toHaveStyle({ color: "#E75454" });
  expect(await screen.findByRole("img", { name: "Revenue this quarter 67,863 of a 250,000 goal" })).toBeInTheDocument();
  expect(screen.getByText("Goal 250,000")).toBeInTheDocument();
});
