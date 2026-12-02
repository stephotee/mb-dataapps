import { filter } from "@metabase/embedding-sdk-react/data-app";

import type { Quarter } from "../lib/dates";

/** Every order line placed in one quarter. */
export function linesOfQuarter(quarter: Quarter) {
  return {
    filters: [filter({ type: "column", name: "CREATED_AT" }, "between", [quarter.start, quarter.end])],
  } as const;
}
