import type { Viz } from "@viz-js/viz";
import React from "react";

import { useAppContext } from "../AppContext.js";
import type { CompilerApi, FlowNode } from "../compiler/index.js";
import { getDotForFlowGraph, getGraphvizOnlineUrl } from "./flowNodeGraphHelpers.js";

export interface FlowNodeGraphProps {
  api: CompilerApi;
  flowNode: FlowNode;
}

export function FlowNodeGraph({ flowNode, api }: FlowNodeGraphProps) {
  const { state } = useAppContext();
  const darkMode = state.editorTheme === "dark";
  const dot = React.useMemo(() => getDotForFlowGraph(api, flowNode, darkMode), [api, flowNode, darkMode]);
  // GraphvizOnline doesn't have a dark mode, so always use light mode for the external link.
  const dotLight = React.useMemo(
    () => !darkMode ? dot : getDotForFlowGraph(api, flowNode, false),
    [darkMode, dot, api, flowNode],
  );
  const url = getGraphvizOnlineUrl(dotLight);
  return (
    <>
      <DotViz dot={dot} />
      <div className="graphLink">
        <a href={url} target="_blank" rel="noopener">View Graph</a>
      </div>
    </>
  );
}

interface DotVizProps {
  dot: string;
}

function DotViz({ dot }: DotVizProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const failedDotRef = React.useRef<string | undefined>(undefined);
  const [vizJs, setVizJs] = React.useState<Viz | null>(cachedViz ?? null);

  React.useEffect(() => {
    if (vizJs != null) {
      return;
    }
    let cancelled = false;
    getVizInstance().then((instance) => {
      if (!cancelled) {
        setVizJs(instance);
      }
    }).catch((err) => {
      console.error(err);
    });
    return () => {
      cancelled = true;
    };
  }, [vizJs, dot]);

  React.useEffect(() => {
    const div = ref.current;
    if (!div || !vizJs) {
      return;
    }
    // don't re-run a graph that just failed on this mount
    if (failedDotRef.current === dot) {
      return;
    }
    failedDotRef.current = undefined;
    // a prior render failure may have invalidated this cached wasm instance; reload before rendering the next graph
    if (cachedViz !== vizJs) {
      setVizJs(cachedViz ?? null);
      return;
    }
    try {
      div.replaceChildren(vizJs.renderSVGElement(dot));
    } catch (err) {
      console.error(err);
      div.replaceChildren();
      failedDotRef.current = dot;
      invalidateVizInstance(vizJs);
    }
  }, [dot, vizJs]);

  return <div className="flowNodeGraph" ref={ref} />;
}

let cachedViz: Viz | undefined;
let vizPromise: Promise<Viz> | undefined;

// dynamically imported so @viz-js/viz (graphviz wasm) stays out of the initial entry bundle,
// and cached so switching nodes reuses a single compiled wasm instance
function getVizInstance(): Promise<Viz> {
  if (vizPromise == null) {
    const promise = import("@viz-js/viz").then((m) => m.instance()).then((instance) => {
      if (vizPromise === promise) {
        cachedViz = instance;
      }
      return instance;
    });
    vizPromise = promise;
    // don't cache a rejected load so a later render can retry
    promise.catch(() => {
      if (vizPromise === promise) {
        vizPromise = undefined;
      }
    });
  }
  return vizPromise;
}

// drop a wedged emscripten wasm instance after a render error so subsequent graphs start fresh
function invalidateVizInstance(instance: Viz) {
  if (cachedViz === instance) {
    cachedViz = undefined;
    vizPromise = undefined;
  }
}
