import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { quarterFromStart } from "../lib/dates";

import { ComboChart } from "./ComboChart";
import type { QuarterPoint } from "./overview";

const points: QuarterPoint[] = [
  { quarter: quarterFromStart("2026-04-01"), revenue: 44252.05, units: 3353, discount: 295.89, orders: 773, byCategory: [] },
  { quarter: quarterFromStart("2026-07-01"), revenue: 56686.65, units: 5746, discount: 521.01, orders: 1004, byCategory: [] },
];

it("labels each quarter with the dashboard's compact values", () => {
  render(<ComboChart points={points} onDrill={() => {}} hiddenIndex={null} />);
  expect(screen.getByText("5.7k")).toBeInTheDocument();
  expect(screen.getByText("56.7k")).toBeInTheDocument();
  expect(screen.getByText("Q3 2026")).toBeInTheDocument();
});

it("opens the drill-down for the quarter that is clicked", async () => {
  const onDrill = vi.fn();
  render(<ComboChart points={points} onDrill={onDrill} hiddenIndex={null} />);
  await userEvent.click(screen.getByRole("button", { name: /Q3 2026: revenue 56,687, orders 5,746/ }));
  expect(onDrill).toHaveBeenCalledTimes(1);
  expect(onDrill.mock.calls[0][0].index).toBe(1);
  expect(onDrill.mock.calls[0][0].bar.tagName).toBe("rect");
});

it("shows the quarter's numbers on hover", async () => {
  render(<ComboChart points={points} onDrill={() => {}} hiddenIndex={null} />);
  await userEvent.hover(screen.getByRole("button", { name: /Q2 2026/ }));
  expect(screen.getByRole("status")).toHaveTextContent("44,252.05");
  expect(screen.getByRole("status")).toHaveTextContent("3,353");
});
