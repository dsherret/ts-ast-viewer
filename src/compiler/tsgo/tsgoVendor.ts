// The app's view of a vendored TypeScript 7.0+ client. Every build vendors its own copy
// matching its wasm (see scripts/buildTsgo.ts, which generates each `mod.ts`), so its
// enums decode that wasm's nodes, types, and symbols.
import type { TsgoWasmSession } from "./tsgoWasmSession.js";

/**
 * How a TypeScript 7.0+ build runs in the browser:
 *  - `"ts-wasm"` (7.1+): official `typescript` + `@typescript/typescript-wasip1-wasm`
 *    packages, driven via TypeScript's own `instantiateWasm` and `WasmTransport`.
 *  - `"legacy-reactor"` (7.0.x): built from `microsoft/typescript-go` with our custom
 *    Go reactor (`scripts/tsgoReactor/main.go`) and `TsgoWasmSession`.
 */
export type TsgoBuildKind = "ts-wasm" | "legacy-reactor";

export interface TsgoEnums {
  readonly SyntaxKind: Record<string | number, string | number>;
  readonly ModifierFlags: Record<string | number, string | number>;
  readonly NodeFlags: Record<string | number, string | number>;
  readonly ScriptKind: Record<string | number, string | number>;
  readonly ScriptTarget: Record<string | number, string | number>;
  readonly ElementFlags: Record<string | number, string | number>;
  readonly ObjectFlags: Record<string | number, string | number>;
  readonly SignatureKind: Record<string | number, string | number>;
  readonly SymbolFlags: Record<string | number, string | number>;
  readonly TypeFlags: Record<string | number, string | number>;
}

export interface TsgoSourceFile {
  readonly kind: number;
  readonly pos: number;
  readonly end: number;
  readonly text: string;
  forEachChild<T>(
    cbNode: (node: any) => T | undefined,
    cbNodes?: (nodes: readonly any[]) => T | undefined,
  ): T | undefined;
  getChildren?(sourceFile?: TsgoSourceFile): readonly any[];
  getStart(sourceFile?: TsgoSourceFile, includeJsDocComment?: boolean): number;
  getEnd(): number;
  getFullStart(): number;
  getWidth(sourceFile?: TsgoSourceFile): number;
  getLeadingTriviaWidth(sourceFile?: TsgoSourceFile): number;
  getFullText(sourceFile?: TsgoSourceFile): string;
  getText(sourceFile?: TsgoSourceFile): string;
  getLineAndCharacterOfPosition(pos: number): { line: number; character: number };
}

export interface TsgoProject {
  readonly program: {
    getSourceFile(file: string): TsgoSourceFile | undefined;
  };
  readonly checker: unknown;
}

export interface TsgoLegacySnapshot {
  getDefaultProjectForFile(file: string): TsgoProject | undefined;
}

export interface TsgoLegacyApi {
  updateSnapshot(params: {
    openFiles?: string[];
    closeFiles?: string[];
    fileChanges?: { changed?: string[]; deleted?: string[] };
  }): TsgoLegacySnapshot;
  close(): void;
}

export interface TsgoLegacyVendor extends TsgoEnums {
  readonly API: new (options: { session: TsgoWasmSession }) => TsgoLegacyApi;
}

export interface TsgoWasmTransport {
  setFile(path: string, content: string): void;
  removeFile(path: string): void;
  close(): void;
}

export interface TsgoWasmSnapshotParams {
  openFiles?: string[];
  closeFiles?: string[];
  fileNotifications?: { changed?: string[]; created?: string[]; deleted?: string[] };
}

export interface TsgoWasmSnapshot {
  getDefaultProjectForFile(file: string): TsgoProject | undefined;
  update(params: TsgoWasmSnapshotParams): TsgoWasmSnapshot;
  dispose(): void;
}

export interface TsgoWasmApi {
  createSnapshot(params: TsgoWasmSnapshotParams): TsgoWasmSnapshot;
  close(): void;
}

export interface TsgoWasmVendor extends TsgoEnums {
  readonly API: new (options: { transport: TsgoWasmTransport }) => TsgoWasmApi;
  readonly WasmTransport: new (options: { instance: unknown; cwd?: string }) => TsgoWasmTransport;
  readonly instantiateWasm: (module: WebAssembly.Module) => Promise<unknown>;
}

export type TsgoVendor = TsgoLegacyVendor | TsgoWasmVendor;

/** Type a build's `import("./vendor/<id>/mod.ts")` as the canonical vendor shape. */
export function toVendorLoader(load: () => Promise<unknown>): () => Promise<TsgoVendor> {
  return load as () => Promise<TsgoVendor>;
}
