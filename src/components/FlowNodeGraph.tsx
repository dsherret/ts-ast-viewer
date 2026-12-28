import { instance as vizJsInstance, type Viz } from "@viz-js/viz";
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
  const [vizJs, setVizJs] = React.useState<Viz | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    vizJsInstance().then((instance) => {
      if (!cancelled) {
        setVizJs(instance);
      }
    }).catch((err) => {
      console.error(err);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  React.useEffect(() => {
    const div = ref.current;
    if (!div || !vizJs) {
      return;
    }
    div.innerHTML = "";
    div.appendChild(vizJs.renderSVGElement(dot));
  }, [dot, vizJs]);

  return <div className="flowNodeGraph" ref={ref} />;
}
