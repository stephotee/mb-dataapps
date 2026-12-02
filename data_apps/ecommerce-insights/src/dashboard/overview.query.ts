import { filter } from "@metabase/embedding-sdk-react/data-app";

/** Keeps the quarters inside the dashboard's window; the sample data also holds future-dated orders. */
export function withinWindow(range: readonly [string, string]) {
  return {
    filters: [filter({ type: "column", name: "CREATED_AT" }, "between", [range[0], range[1]])],
  } as const;
}
