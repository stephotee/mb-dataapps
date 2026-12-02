import { mockDataAppQuery, mockDataAppQueryError } from "@metabase/embedding-sdk-react/testing";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { orderLines } from "../metabase.queries";
import { renderWithProviders } from "../test/render";

import { DrillWorld } from "./DrillWorld";
import { linesOfQuarter } from "./DrillWorld.query";
import { point, rows } from "./fixtures";

function open(queries: Parameters<typeof renderWithProviders>[1]) {
  const onClosed = vi.fn();
  const bar = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  const dashboard = { current: document.createElement("div") };
  renderWithProviders(
    <DrillWorld point={point} previous={undefined} bar={bar} dashboard={dashboard} onBarHidden={() => {}} onClosed={onClosed} />,
    queries,
  );
  return { onClosed, dashboard };
}

it("opens on the bar and tells what it holds", async () => {
  open({ dataAppQueries: [mockDataAppQuery(orderLines, linesOfQuarter(point.quarter), rows)] });
  expect(await screen.findByRole("heading", { name: "Inside the 30 bar" })).toBeInTheDocument();
  expect(screen.getByText(/What it counts is units sold/)).toHaveTextContent("30 of them, across 4 orders");
  // jsdom has no WebGL: the words stay, with a note that the points could not be drawn
  expect(screen.getByRole("alert")).toHaveTextContent("could not be drawn");
});

it("re-cuts the quarter by lens and follows a focus", async () => {
  open({ dataAppQueries: [mockDataAppQuery(orderLines, linesOfQuarter(point.quarter), rows)] });
  const category = await screen.findByRole("button", { name: "By category" });
  await waitFor(() => expect(category).toBeEnabled());
  await waitFor(() => expect(screen.getByRole("dialog")).toHaveClass("is-ready"), { timeout: 4000 });

  await userEvent.click(category);
  expect(await screen.findByRole("heading", { name: "Widget leads" })).toBeInTheDocument();
  expect(screen.getByText(/ahead of Gizmo/)).toHaveTextContent("Widget brought in $180, 60% of Q3 2026. That is $60 ahead of Gizmo.");

  await userEvent.click(screen.getByRole("button", { name: "By state" }));
  expect(await screen.findByRole("heading", { name: "TX buys the most" })).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Every order" }));
  expect(await screen.findByRole("heading", { name: "4 orders, one disc each" })).toBeInTheDocument();
  expect(screen.getByText(/The median order is/)).toHaveTextContent("The median order is $75.00. The largest, $100.00, was for Small Widget.");
  expect(screen.getByText(/adds up to the dashboard/)).toBeInTheDocument();
});

it("says so when the orders do not load, and keeps the other lenses closed", async () => {
  open({ dataAppQueries: [mockDataAppQueryError(orderLines, linesOfQuarter(point.quarter), { status: 500, message: "Query failed" })] });
  expect(await screen.findByText(/did not load: Query failed/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "By category" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

it("returns to the dashboard on request", async () => {
  const { onClosed, dashboard } = open({ dataAppQueries: [mockDataAppQuery(orderLines, linesOfQuarter(point.quarter), rows)] });
  await userEvent.click(await screen.findByRole("button", { name: "← Dashboard" }));
  await waitFor(() => expect(onClosed).toHaveBeenCalled(), { timeout: 4000 });
  expect(dashboard.current.style.filter).toBe("");
});

it("zooms from the controls and says when single points can be picked", async () => {
  open({ dataAppQueries: [mockDataAppQuery(orderLines, linesOfQuarter(point.quarter), rows)] });
  await waitFor(() => expect(screen.getByRole("dialog")).toHaveClass("is-ready"), { timeout: 4000 });
  await waitFor(() => expect(screen.getByRole("button", { name: "By category" })).toBeEnabled());
  const level = screen.getByLabelText("Zoom level");
  expect(level).toHaveTextContent("100%");
  expect(screen.getByText("Zoom to 150% to pick single points")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reset view" })).toBeDisabled();

  await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(level).toHaveTextContent("150%");
  expect(screen.getByText("Points are clickable: each opens its order")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
  await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
  expect(level).toHaveTextContent("67%");
  expect(screen.getByText("Zoom to 150% to pick single points")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Reset view" }));
  await waitFor(() => expect(level).toHaveTextContent("100%"), { timeout: 3000 });
});
