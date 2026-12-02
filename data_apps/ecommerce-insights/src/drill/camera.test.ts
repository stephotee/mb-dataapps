import { describe, expect, it } from "vitest";

import { HOME, MAX_ZOOM, makeView, project, toPlane, zoomAt } from "./camera";

const stage = { width: 1200, height: 800 };
const pivot = { x: 700, y: 400 };

describe("the camera", () => {
  it("leaves the layout plane untouched at rest", () => {
    const view = makeView(HOME, pivot, stage);
    const at = project(view, 123, 456, 0);
    expect(at.x).toBeCloseTo(123);
    expect(at.y).toBeCloseTo(456);
    expect(at.scale).toBeCloseTo(1);
  });

  it("finds the plane point under the pointer from any angle", () => {
    for (const camera of [
      { yaw: 0.9, pitch: -0.4, zoom: 2.5, panX: 40, panY: -25 },
      { yaw: 3.6, pitch: 0.3, zoom: 0.7, panX: 0, panY: 0 },
      { yaw: -2.2, pitch: 2.8, zoom: 5, panX: -300, panY: 120 },
    ]) {
      const view = makeView(camera, pivot, stage);
      const screen = project(view, 540, 310, 0);
      const back = toPlane(view, screen.x, screen.y);
      expect(back?.x).toBeCloseTo(540, 3);
      expect(back?.y).toBeCloseTo(310, 3);
    }
  });

  it("has no plane point when the plane is edge-on", () => {
    const view = makeView({ ...HOME, yaw: Math.PI / 2 }, pivot, stage);
    expect(toPlane(view, 600, 400)).toBeNull();
  });

  it("zooms about the pointer and stops at its limits", () => {
    const zoomed = zoomAt(HOME, pivot, 2, 500, 300);
    const before = project(makeView(HOME, pivot, stage), 500, 300);
    const after = project(makeView(zoomed, pivot, stage), 500, 300);
    expect(zoomed.zoom).toBe(2);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(zoomAt(zoomed, pivot, 1000, 0, 0).zoom).toBe(MAX_ZOOM);
  });

  it("brings nearer points forward", () => {
    const view = makeView(HOME, pivot, stage);
    expect(project(view, 900, 400, 200).scale).toBeGreaterThan(1);
    expect(project(view, 900, 400, 200).x).toBeGreaterThan(900);
  });
});
