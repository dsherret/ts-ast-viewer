import type { CompilerApi, FlowFlags, FlowNode } from "../compiler/index.js";
import { enumUtils } from "../utils/index.js";

export function getDotForFlowGraph(api: CompilerApi, node: FlowNode, darkMode: boolean): string {
  let nextId = 0;
  const getNextId = () => nextId++;
  const nodeIds = new Map<FlowNode, string>();
  const idForNode = (n: FlowNode) => {
    let id = nodeIds.get(n);
    if (id !== undefined) {
      return id;
    }
    id = "n" + getNextId();
    nodeIds.set(n, id);
    return id;
  };

  const nodeLines = [];
  const edgeLines = [];

  const nodeProps = darkMode ? 'color="white" fontcolor="white"' : "";
  const edgeProps = darkMode ? 'color="white"' : "";

  const seen = new Set<FlowNode>();
  const fringe = [node];
  for (let i = 0; i < fringe.length; i++) {
    const fn = fringe[i];
    if (seen.has(fn)) {
      continue;
    }
    seen.add(fn);
    const id = idForNode(fn);

    let nodeText = null;
    if ("node" in fn && fn.node && typeof fn.node?.getText === "function") {
      nodeText = fn.node.getText();
      if (nodeText.length > 50) {
        nodeText = nodeText.slice(0, 45) + "…";
      }
    }

    const flagText = getFlagText(api, fn.flags);
    const parts = [];
    if (nodeText) {
      parts.push(escapeRecordLabel(nodeText));
    }
    parts.push(flagText);
    nodeLines.push(`${id} [shape=record ${nodeProps} label="{${parts.join("|")}}"];`);
    const antecedents = "antecedent" in fn && fn.antecedent != null
      ? Array.isArray(fn.antecedent) ? fn.antecedent : [fn.antecedent]
      : ("antecedents" in fn && fn.antecedents)
      ? fn.antecedents
      : [];
    for (const antecedent of antecedents) {
      fringe.push(antecedent);
      const antId = idForNode(antecedent);
      edgeLines.push(`${id} -> ${antId} [${edgeProps}];`);
    }
  }

  return `digraph {
    bgcolor=transparent
    rankdir="BT";
${nodeLines.map((line) => "  " + line).join("\n")}
${edgeLines.map((line) => "  " + line).join("\n")}
}`;
}

export function getGraphvizOnlineUrl(dotLight: string): string {
  return "https://dreampuf.github.io/GraphvizOnline/#" + encodeURIComponent(dotLight);
}

/** Escape text for use inside a double-quoted Graphviz `shape=record` label. */
export function escapeRecordLabel(txt: string): string {
  return JSON.stringify(txt).slice(1, -1).replaceAll(/([{}|<>])/g, "\\$1");
}

export function getFlagText(api: CompilerApi, flags: FlowFlags): string {
  const { FlowFlags } = api;
  if (FlowFlags == null) {
    return `flags=${flags}`;
  }
  // these are optimizations, not semantic flags
  flags = flags & ~(FlowFlags.Shared | FlowFlags.Referenced);
  switch (flags) {
    case FlowFlags.TrueCondition:
    case FlowFlags.FalseCondition:
    case FlowFlags.Start:
    case FlowFlags.Assignment:
    case FlowFlags.BranchLabel:
    case FlowFlags.LoopLabel:
    case FlowFlags.Call:
    case FlowFlags.SwitchClause:
      return enumUtils.getEnumMemberName(FlowFlags, flags) ?? String(flags);
  }
  const flagElements = enumUtils.getEnumFlagLines(FlowFlags, flags);
  const flagLines = flagElements ? flagElements.join("\\n") : String(flags);
  return `flags=${(flagElements?.length ?? 0) > 1 ? "\\n" : ""}${flagLines}`;
}
