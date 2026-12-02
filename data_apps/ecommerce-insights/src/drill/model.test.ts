import { describe, expect, it } from "vitest";

import { point, rows } from "./fixtures";
import { buildScene } from "./layouts";
import { activeLines, detailModel, groupBy, largestRemainder, lineOfPoints, seedModel, totalsOf } from "./model";

describe("largestRemainder", () => {
  it("hands out every point and stays proportional", () => {
    const split = largestRemainder([1, 1, 1], 10);
    expect(split.reduce((a, b) => a + b, 0)).toBe(10);
    expect(Math.max(...split) - Math.min(...split)).toBeLessThanOrEqual(1);
    expect(largestRemainder([0, 0], 5)).toEqual([0, 0]);
  });
});

describe("the particle model", () => {
  const seed = seedModel(point);
  const model = detailModel(seed, rows);

  it("draws one point per dollar, largest category first", () => {
    expect(seed.unit).toBe(1);
    expect(seed.count).toBe(300);
    expect(seed.categories).toEqual(["Widget", "Gizmo"]);
    expect(seed.detailed).toBe(false);
  });

  it("gives every point to exactly one order without changing its category", () => {
    expect(model.count).toBe(seed.count);
    expect(Array.from(model.lineCount)).toEqual([100, 80, 70, 50]);
    expect(Array.from(model.category)).toEqual(Array.from(seed.category));
    model.lines.forEach((line, index) => {
      const category = model.categories.indexOf(line.category);
      for (let k = 0; k < model.lineCount[index]; k++) {
        expect(model.category[model.lineStart[index] + k]).toBe(category);
      }
    });
  });

  it("knows which order every point belongs to", () => {
    const owner = lineOfPoints(model);
    expect(owner[model.lineStart[1]]).toBe(1);
    expect(owner[model.lineStart[3] + model.lineCount[3] - 1]).toBe(3);
    expect(Array.from(owner).every((line) => line >= 0)).toBe(true);
  });

  it("buckets orders into the days and months of the quarter", () => {
    expect(model.lines.map((line) => line.month)).toEqual([0, 1, 2, 2]);
    expect(model.lines[2].day).toBe(model.quarter.days - 1);
  });

  it("totals and groups the lines a focus keeps", () => {
    const texas = activeLines(model, [{ dim: "state", value: "TX", label: "TX" }]);
    expect(totalsOf(model, texas)).toMatchObject({ revenue: 170, orders: 2, units: 17, points: 170 });
    const byProduct = groupBy(model, activeLines(model, []), (line) => line.title);
    expect(byProduct.map((g) => [g.key, g.revenue])).toEqual([["Plain Gizmo", 120], ["Small Widget", 100], ["Large Widget", 80]]);
  });

  it("places every point on the stage in every lens", () => {
    const stage = { width: 1200, height: 800, viz: { x: 500, y: 96, w: 560, h: 600 }, bar: { x: 600, y: 150, w: 120, h: 480 } };
    const rand = Float32Array.from({ length: model.count * 4 }, (_, i) => ((i * 7919) % 1000) / 1000);
    for (const lens of ["bar", "category", "product", "state", "time", "source", "orders"] as const) {
      const scene = buildScene(lens, model, [], stage, rand);
      expect(scene.positions.length).toBe(model.count * 3);
      expect(scene.placed.every((p) => p === 1), lens).toBe(true);
      expect(scene.positions.every(Number.isFinite), lens).toBe(true);
      expect(scene.regions.length, lens).toBeGreaterThan(0);
    }
    // a state the tile grid does not know still gets a tile
    const states = buildScene("state", model, [], stage, rand);
    expect(states.regions.map((r) => r.id)).toContain("Other");
    // a focus leaves the other points as dim dust
    const focused = buildScene("product", model, [{ dim: "category", value: "Gizmo", label: "Gizmo" }], stage, rand);
    expect(focused.regions.map((r) => r.id)).toEqual(["Plain Gizmo"]);
    expect(focused.colors[model.lineStart[0] * 4 + 3]).toBeLessThan(0.2);
    expect(focused.placed[model.lineStart[0]]).toBe(0);
    expect(focused.placed[model.lineStart[2]]).toBe(1);
  });
});
