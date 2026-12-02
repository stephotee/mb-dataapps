import { useMetabaseQuery } from "@metabase/embedding-sdk-react/data-app";
import { useCallback, useMemo, useRef, useState } from "react";

import type { DrillRequest } from "./dashboard/ComboChart";
import { Dashboard } from "./dashboard/Dashboard";
import { shapeQuarters } from "./dashboard/overview";
import { withinWindow } from "./dashboard/overview.query";
import { DrillWorld } from "./drill/DrillWorld";
import { dashboardWindow } from "./lib/dates";
import { quarterlyByCategory } from "./metabase.queries";
import "./styles/fonts.css";
import "./styles/dashboard.css";
import "./styles/world.css";

export default function App() {
  const dashRef = useRef<HTMLDivElement>(null);
  const range = useMemo(() => dashboardWindow(), []);
  const quarterly = useMetabaseQuery(quarterlyByCategory, withinWindow(range));
  const points = useMemo(() => shapeQuarters(quarterly.data?.rows ?? []), [quarterly.data]);
  const [drill, setDrill] = useState<DrillRequest | null>(null);
  const [hiddenBar, setHiddenBar] = useState<number | null>(null);

  const onDrill = useCallback((request: DrillRequest) => setDrill((current) => current ?? request), []);
  const onClosed = useCallback(() => {
    setHiddenBar(null);
    setDrill(null);
  }, []);
  const point = drill ? points[drill.index] : undefined;

  return (
    <div className="eci-app">
      <Dashboard
        rootRef={dashRef}
        range={range}
        quarters={{ points, isLoading: quarterly.isLoading || (quarterly.data == null && !quarterly.error), error: quarterly.error }}
        hiddenBar={hiddenBar}
        onDrill={onDrill}
      />
      {drill && point && (
        <DrillWorld
          key={point.quarter.start}
          point={point}
          previous={drill.index > 0 ? points[drill.index - 1] : undefined}
          bar={drill.bar}
          dashboard={dashRef}
          onBarHidden={(hidden) => setHiddenBar(hidden ? drill.index : null)}
          onClosed={onClosed}
        />
      )}
    </div>
  );
}
