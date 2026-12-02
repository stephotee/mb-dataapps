import { expect, it } from "vitest";

import { HOME, makeView, project } from "./camera";
import { pickPoint } from "./pick";

const stage = { width: 1200, height: 800 };
const pivot = { x: 600, y: 400 };
// three points: two placed, one set aside as dust
const positions = Float32Array.from([500, 300, 0, 520, 300, 40, 700, 500, -30]);
const placed = Uint8Array.from([1, 1, 0]);

it("picks the placed point nearest the pointer", () => {
  const view = makeView(HOME, pivot, stage);
  expect(pickPoint(positions, placed, view, 501, 301)).toBe(0);
  expect(pickPoint(positions, placed, view, 400, 100)).toBe(-1);
});

it("never picks dust, even right under the pointer", () => {
  const view = makeView(HOME, pivot, stage);
  const dust = project(view, 700, 500, -30);
  expect(pickPoint(positions, placed, view, dust.x, dust.y)).toBe(-1);
});

it("follows the points through a spin and a zoom", () => {
  const view = makeView({ yaw: 2.4, pitch: -0.7, zoom: 3, panX: 30, panY: -12 }, pivot, stage);
  const at = project(view, 520, 300, 40);
  expect(pickPoint(positions, placed, view, at.x + 2, at.y - 2)).toBe(1);
});
