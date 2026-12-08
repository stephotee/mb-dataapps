import { useEffect, useRef } from "react";

import { core, meta, titles } from "./viz/data";
import { mountViz } from "./viz/engine";
import { MARKUP } from "./viz/markup";
import { CSS } from "./viz/styles";

/**
 * The "How employers are screening for AI in senior roles" graphic: 96,213 senior job posts,
 * one particle each, drawn with WebGL. It is the website's version, ported by
 * scripts/port.py; its data is bundled, and only a post's details (quotes, pay) are fetched,
 * from jobsviz.talentquill.ai, when it is opened.
 *
 * The host can remount the app while it starts up. The graphic is built once, in a node kept
 * outside React, and moved into each new mount, so the swarm, filters, and an open post survive.
 */
let graphic: HTMLDivElement | null = null;

function getGraphic(): HTMLDivElement {
  if (!graphic) {
    graphic = document.createElement("div");
    graphic.className = "tqv";
    graphic.innerHTML = MARKUP;
    mountViz(graphic, { meta, core, titles });
  }
  return graphic;
}

export default function App() {
  const slotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) {
      return;
    }
    const node = getGraphic();
    slot.appendChild(node);
    return () => {
      node.remove();
    };
  }, []);

  return (
    <>
      <style>{CSS}</style>
      <div ref={slotRef} style={{ minHeight: "100vh" }} />
    </>
  );
}
