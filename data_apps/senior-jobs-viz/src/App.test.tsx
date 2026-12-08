import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import App from "./App";
import { renderWithProviders } from "./test/render";

// The graphic needs WebGL, which jsdom lacks, so the engine is mocked: check that the app
// mounts the page, hands the engine every bundled post, and builds the graphic only once
// when the host remounts the app.
const { mountViz } = vi.hoisted(() => ({
  mountViz: vi.fn((_root: HTMLElement, _data: { meta: { n: number }; titles: string[] }) => () => {}),
}));
vi.mock("./viz/engine", () => ({ mountViz }));

it("mounts the graphic once, with the bundled posts, and keeps it across remounts", () => {
  const first = renderWithProviders(<App />);
  expect(screen.getByRole("heading", { name: "How employers are screening for AI in senior roles" })).toBeInTheDocument();
  expect(mountViz).toHaveBeenCalledTimes(1);
  const data = mountViz.mock.calls[0][1];
  expect(data.meta.n).toBe(96213);
  expect(data.titles).toHaveLength(96213);

  first.unmount();
  expect(screen.queryByRole("heading", { name: "How employers are screening for AI in senior roles" })).not.toBeInTheDocument();

  renderWithProviders(<App />);
  expect(screen.getByRole("heading", { name: "How employers are screening for AI in senior roles" })).toBeInTheDocument();
  expect(mountViz).toHaveBeenCalledTimes(1);
});
