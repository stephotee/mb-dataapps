import { expect, test } from "@playwright/test";

const quarterBar = /^Q\d \d{4}: revenue [\d,]+, orders [\d,]+/;

test("overview shows every panel of the dashboard with data", async ({ page }) => {
  await page.goto("");
  await expect(page.getByRole("heading", { name: "E-commerce Insights" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Overall Business Health" })).toBeVisible();

  // the hand-drawn panels
  await expect(page.getByRole("button", { name: quarterBar }).first()).toBeVisible();
  await expect(page.getByRole("img", { name: /Revenue this quarter [\d,]+ of a 250,000 goal/ })).toBeVisible();
  await expect(page.getByText("Total orders this quarter")).toBeVisible();

  // the Metabase charts: titles, a goal line, the category series, the pivoted sources table
  for (const title of ["Revenue per quarter", "Total orders by product category", "Revenue by product category", "Orders by product category", "Orders according to sources per quarter"]) {
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  await expect(page.getByText("vs. previous quarter")).toBeVisible();
  await expect(page.getByText("Goal", { exact: true })).toBeVisible();
  await expect(page.getByText("Widget").first()).toBeVisible();
  await expect(page.getByText("Affiliate").first()).toBeVisible();
  await expect(page.getByText("Twitter").first()).toBeVisible();
});

test("a quarter opens into the drill-down, re-cuts by every lens, and returns", async ({ page }) => {
  await page.goto("");
  await page.getByRole("button", { name: quarterBar }).last().click();

  const world = page.getByRole("dialog");
  await expect(world.getByRole("heading", { name: /Inside the .+ bar/ })).toBeVisible();
  await expect(world.getByText(/adds up to the dashboard/)).toBeVisible();

  const lenses: [string, RegExp][] = [
    ["By category", /leads|^All /],
    ["By product", /products make half the revenue|One product/],
    ["By state", /buys the most/],
    ["Day by day", /run highest/],
    ["By channel", /sends the most|^All /],
    ["Every order", /orders?, one disc each/],
  ];
  for (const [lens, headline] of lenses) {
    await world.getByRole("button", { name: lens, exact: true }).click();
    await expect(world.getByRole("heading", { name: headline })).toBeVisible();
  }

  // the view: zoom in until single points can be picked, then back to the front
  await expect(world.getByText("Zoom to 150% to pick single points")).toBeVisible();
  await world.getByRole("button", { name: "Zoom in" }).click();
  await expect(world.getByLabel("Zoom level")).toHaveText("150%");
  await expect(world.getByText("Points are clickable: each opens its order")).toBeVisible();
  await world.getByRole("button", { name: "Reset view" }).click();
  await expect(world.getByLabel("Zoom level")).toHaveText("100%");

  await world.getByRole("button", { name: "← Dashboard" }).click();
  await expect(world).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Deeper Dive" })).toBeVisible();
});
