// Prepares all selectable TypeScript 7.0+ builds:
//  - TypeScript 7.1+ releases and the nightly come from the official `typescript` and
//    `@typescript/typescript-wasip1-wasm` npm packages (prebuilt wasm reactor + browser-safe
//    sync client, no Go toolchain needed).
//  - TypeScript 7.0.2 is built from `microsoft/typescript-go` with our custom Go wasm
//    reactor (scripts/tsgoReactor/main.go) and its vendored `_packages/native-preview/src`
//    client.
//
// Each build places its content-hashed wasm in `public/tsgo-<id>-<hash>.wasm`, its JS
// client in `src/compiler/tsgo/vendor/<id>/mod.ts`, and an entry in
// `src/compiler/tsgo/tsgoBuildInfo.generated.ts`.
//
// Flags:
//  - `--skip-wasm`: vendor all JS clients without building or downloading any wasms.
//  - `--wasm-only=<id>[,<id>...]`: vendor all JS clients, and only build/download wasms
//    for the named build ID(s) (e.g. `--wasm-only=7.1.2,nightly`).
import $ from "@david/dax";
import * as path from "node:path";
import {
  type NpmPackument,
  type SelectedNpmBuild,
  selectNpmTsgoNightly,
  selectNpmTsgoReleases,
  sortTsgoBuilds,
} from "./tsgoVersions.ts";

const LEGACY_REPO = "https://github.com/microsoft/typescript-go.git";
const LEGACY_DEFAULT_REF = "typescript/v7.0.2";
const NPM_REGISTRY = "https://registry.npmjs.org";

const root = path.resolve(import.meta.dirname!, "..");
const wasmOutDir = path.join(root, "public");
const vendorRootDir = path.join(root, "src/compiler/tsgo/vendor");
const workDir = path.join(root, ".tsgo-build");
const npmCacheDir = path.join(workDir, "npm-cache");

const skipWasm = Deno.args.includes("--skip-wasm");
const wasmOnlyIds = parseWasmOnlyArgs(Deno.args);

type PlannedBuild =
  | {
    kind: "ts-wasm";
    id: string;
    version: string;
    label: string;
    isNightly: boolean;
    tsTarball: string;
    wasmTarball: string;
  }
  | {
    kind: "legacy-reactor";
    id: string;
    version: string;
    label: string;
    isNightly: false;
    ref: string;
  };

interface BuildResult {
  id: string;
  kind: "ts-wasm" | "legacy-reactor";
  version: string;
  label: string;
  isNightly: boolean;
  wasmFileName: string;
}

await $`git --version`.quiet();

const plan = await resolveBuildPlan();
validateWasmOnlyArgs(wasmOnlyIds, plan);

const needsGo = !skipWasm && plan.some((b) => b.kind === "legacy-reactor" && shouldBuildWasm(b.id));
if (needsGo) {
  await $`go version`.quiet();
}

// vendored clients are always rebuilt as a set, so nothing from an older layout survives
await $.path(vendorRootDir).remove({ recursive: true }).catch(() => {});

const builds: BuildResult[] = [];
for (const target of plan) {
  if (target.kind === "ts-wasm") {
    builds.push(await buildNpmVersion(target));
  } else {
    builds.push(await buildLegacyVersion(target));
  }
}

if (!skipWasm && wasmOnlyIds == null) {
  await removeOrphanedWasms(new Set(builds.map((b) => b.wasmFileName)));
}

await writeBuildInfo(builds);

function parseWasmOnlyArgs(args: string[]): Set<string> | undefined {
  const ids: string[] = [];
  for (const arg of args) {
    const value = /^--wasm-only=(.+)$/.exec(arg)?.[1];
    if (value != null) {
      for (const part of value.split(",")) {
        const trimmed = part.trim();
        if (trimmed.length > 0) {
          ids.push(trimmed);
        }
      }
    }
  }
  return ids.length > 0 ? new Set(ids) : undefined;
}

function validateWasmOnlyArgs(selected: Set<string> | undefined, builds: readonly PlannedBuild[]) {
  if (selected == null) return;
  const known = new Set(builds.map((b) => b.id));
  const unknown = [...selected].filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown --wasm-only build(s): ${unknown.join(", ")}. Expected one of ${[...known].join(", ")}.`,
    );
  }
}

function shouldBuildWasm(id: string): boolean {
  return !skipWasm && (wasmOnlyIds == null || wasmOnlyIds.has(id));
}

async function resolveBuildPlan(): Promise<PlannedBuild[]> {
  $.logStep("Fetching", "npm metadata for typescript and @typescript/typescript-wasip1-wasm");
  const [tsPackument, wasmPackument] = await Promise.all([
    fetchPackument("typescript"),
    fetchPackument("@typescript/typescript-wasip1-wasm"),
  ]);

  const npmReleases = selectNpmTsgoReleases(tsPackument, wasmPackument);
  const npmNightly = selectNpmTsgoNightly(tsPackument, wasmPackument, Deno.env.get("TSGO_NIGHTLY_VERSION"));

  const legacyRef = Deno.env.get("TSGO_7_0_REF") ?? LEGACY_DEFAULT_REF;
  const legacyVersion = getVersionFromRef(legacyRef) ?? "7.0.2";

  const planned: PlannedBuild[] = [
    ...npmReleases.map(toNpmPlannedBuild),
    {
      kind: "legacy-reactor",
      id: legacyVersion,
      version: legacyVersion,
      label: legacyVersion,
      isNightly: false,
      ref: legacyRef,
    },
  ];
  if (npmNightly != null) {
    planned.push(toNpmPlannedBuild(npmNightly));
  }
  return sortTsgoBuilds(planned);
}

function toNpmPlannedBuild(selected: SelectedNpmBuild): PlannedBuild {
  return {
    kind: "ts-wasm",
    id: selected.id,
    version: selected.version,
    label: selected.label,
    isNightly: selected.isNightly,
    tsTarball: selected.tsTarball,
    wasmTarball: selected.wasmTarball,
  };
}

async function fetchPackument(packageName: string): Promise<NpmPackument> {
  const response = await fetch(`${NPM_REGISTRY}/${packageName}`, {
    headers: { Accept: "application/vnd.npm.install-v1+json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch npm metadata for ${packageName}: ${response.status} ${response.statusText}`);
  }
  return await response.json() as NpmPackument;
}

// --- npm 7.1+ builds -------------------------------------------------------

async function buildNpmVersion(target: Extract<PlannedBuild, { kind: "ts-wasm" }>): Promise<BuildResult> {
  $.log(`typescript@${target.version} (${target.id})`);
  await vendorNpmClient(target.id, target.version, target.tsTarball);
  const wasmFileName = shouldBuildWasm(target.id)
    ? await fetchNpmWasm(target.id, target.version, target.wasmTarball)
    : await findExistingWasm(target.id);
  return {
    id: target.id,
    kind: "ts-wasm",
    version: target.version,
    label: target.label,
    isNightly: target.isNightly,
    wasmFileName,
  };
}

async function vendorNpmClient(id: string, version: string, tarballUrl: string) {
  const tarballPath = await downloadTarball(`typescript-${version}.tgz`, tarballUrl);
  const extractDir = await Deno.makeTempDir({ prefix: "ts-npm-client-" });
  const vendorOutDir = path.join(vendorRootDir, id, "typescript");
  try {
    $.logStep("Vendoring", `typescript@${version} client → ${path.relative(root, vendorOutDir)}`);
    await $`tar -xzf ${tarballPath} -C ${extractDir}`.quiet();

    const pkgRoot = path.join(extractDir, "package");
    await $.path(vendorOutDir).ensureDir();
    for await (const entry of walkFiles(pkgRoot)) {
      const rel = path.relative(pkgRoot, entry).replaceAll("\\", "/");
      if (!shouldVendorNpmFile(rel)) {
        continue;
      }
      const outPath = path.join(vendorOutDir, rel);
      await $.path(path.dirname(outPath)).ensureDir();
      await $.path(entry).copyFile(outPath);
    }

    await $.path(path.join(vendorOutDir, "GENERATED.md")).writeText(npmAttribution(version));
    await $.path(path.join(vendorRootDir, id, "mod.ts")).writeText(npmVendorModSource());
    await assertImportsResolve(path.join(vendorRootDir, id));
  } finally {
    await Deno.remove(extractDir, { recursive: true }).catch(() => {});
  }
}

/**
 * Keeps only the runtime browser-safe JS modules from a `typescript` 7.1+ npm package.
 * `.d.ts` files are skipped because upstream's emitted declarations contain `.ts` relative
 * specifiers that fail Deno's type-checker outside `node_modules` (our own `tsgoVendor.ts`
 * types the small surface the app imports).
 */
function shouldVendorNpmFile(rel: string): boolean {
  if (rel === "lib/getExePath.js" || rel === "lib/getExePath.d.ts") {
    return true;
  }
  if (!rel.endsWith(".js")) {
    return false;
  }
  if (rel.startsWith("enums/")) {
    return true;
  }
  if (rel.startsWith("dist/")) {
    return !rel.startsWith("dist/api/async/") && !rel.startsWith("dist/vscode/");
  }
  return false;
}

async function fetchNpmWasm(id: string, version: string, tarballUrl: string): Promise<string> {
  const tarballPath = await downloadTarball(`typescript-wasip1-wasm-${version}.tgz`, tarballUrl);
  const extractDir = await Deno.makeTempDir({ prefix: "ts-npm-wasm-" });
  try {
    $.logStep("Extracting", `tsgo-${id} wasm from @typescript/typescript-wasip1-wasm@${version}`);
    await $`tar -xzf ${tarballPath} -C ${extractDir} package/lib/tsc.wasm`.quiet();
    const extractedWasm = path.join(extractDir, "package/lib/tsc.wasm");
    const bytes = await Deno.readFile(extractedWasm);
    return await writeHashedWasm(id, bytes);
  } finally {
    await Deno.remove(extractDir, { recursive: true }).catch(() => {});
  }
}

async function downloadTarball(cacheFileName: string, url: string): Promise<string> {
  await $.path(npmCacheDir).ensureDir();
  const targetPath = path.join(npmCacheDir, cacheFileName);
  if (await $.path(targetPath).exists()) {
    return targetPath;
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: ${response.status} ${response.statusText}`);
  }
  const tempPath = `${targetPath}.downloading`;
  const bytes = new Uint8Array(await response.arrayBuffer());
  await Deno.writeFile(tempPath, bytes);
  await Deno.rename(tempPath, targetPath);
  return targetPath;
}

function npmVendorModSource(): string {
  return `// @ts-nocheck — generated by scripts/buildTsgo.ts, see typescript/GENERATED.md
export {
  API,
  ElementFlags,
  ModifierFlags,
  ObjectFlags,
  ScriptKind,
  ScriptTarget,
  SignatureKind,
  SymbolFlags,
  TypeFlags,
} from "./typescript/dist/api/sync/api.js";
export { NodeFlags, SyntaxKind } from "./typescript/dist/ast/index.js";
export { instantiateWasm, WasmTransport } from "./typescript/dist/wasm/index.js";
`;
}

function npmAttribution(version: string): string {
  return `# Vendored from typescript@${version}

These files are extracted by \`deno task buildTsgo\` from the \`typescript@${version}\`
npm package (Apache-2.0, © Microsoft).

Do not edit by hand — re-run the task to update.
`;
}

// --- legacy 7.0.x builds (microsoft/typescript-go) -------------------------

async function buildLegacyVersion(target: Extract<PlannedBuild, { kind: "legacy-reactor" }>): Promise<BuildResult> {
  const { repoDir, commit } = await checkoutLegacyTsgo(target.ref);
  await vendorLegacyClient(target.id, repoDir, commit);
  const wasmFileName = shouldBuildWasm(target.id)
    ? await buildLegacyWasm(target.id, repoDir)
    : await findExistingWasm(target.id);
  return {
    id: target.id,
    kind: "legacy-reactor",
    version: target.version,
    label: target.label,
    isNightly: false,
    wasmFileName,
  };
}

/** The release version a ref names (`typescript/v7.0.2` → `7.0.2`), if it names one. */
function getVersionFromRef(ref: string): string | undefined {
  return /\/v(\d+\.\d+\.\d+)$/.exec(ref)?.[1];
}

/** Sparse-clone typescript-go at `ref` and return the resolved commit. */
async function checkoutLegacyTsgo(ref: string): Promise<{ repoDir: string; commit: string; commitDate: string }> {
  const repoDir = path.join(workDir, "typescript-go");
  if (!(await $.path(repoDir).exists())) {
    $.logStep("Cloning", "typescript-go");
    await $`git clone --filter=blob:none --no-checkout ${LEGACY_REPO} ${repoDir}`;
    await $`git sparse-checkout init --no-cone`.cwd(repoDir);
    // everything except the huge conformance fixtures
    await $.path(path.join(repoDir, ".git/info/sparse-checkout"))
      .writeText("/*\n!/internal/testdata/\n!/testdata/\n!/_submodules/\n");
  }
  await $`git fetch --depth 1 origin ${ref}`.cwd(repoDir).quiet();
  // forced, because building a previous ref left the reactor package in the tree
  await $`git checkout -f FETCH_HEAD`.cwd(repoDir);
  const commit = (await $`git rev-parse HEAD`.cwd(repoDir).text()).trim();
  const commitDate = (await $`git log -1 --format=%cs`.cwd(repoDir).text()).trim();
  $.log(`typescript-go ${ref} → ${commit.slice(0, 8)} (${commitDate})`);
  return { repoDir, commit, commitDate };
}

/**
 * Vendor the 7.0.x native-preview JS client (`_packages/native-preview/src`) into the
 * repo, rewriting the handful of Node-only imports so it runs in the browser:
 *  - `#enums/x`      → the relative `.enum.ts` (a real TS enum: values + types),
 *  - `#getExePath`   → a stub (only the unused spawn path needs it),
 *  - `node:buffer`   → dropped (wtf8's one use becomes `Uint8Array.includes`),
 *  - the sync transport `client.ts` → our wasm-reactor version (see below).
 */
async function vendorLegacyClient(id: string, repoDir: string, commit: string) {
  const srcRoot = path.join(repoDir, "_packages/native-preview/src");
  const vendorOutDir = path.join(vendorRootDir, id, "native-preview");
  $.logStep("Vendoring", `native-preview client → ${path.relative(root, vendorOutDir)}`);
  await $.path(vendorOutDir).ensureDir();

  const enumsDir = path.join(vendorOutDir, "enums");
  for await (const entry of walkFiles(srcRoot)) {
    if (!entry.endsWith(".ts")) continue;
    const rel = path.relative(srcRoot, entry).replaceAll("\\", "/");
    if (rel.startsWith("api/async/") || rel === "api/syncChannel.ts") continue; // unused here
    if (rel.startsWith("enums/") && !rel.endsWith(".enum.ts")) continue; // keep only the real enums
    if (rel === "api/sync/client.ts") continue; // replaced with our reactor transport below

    const outPath = path.join(vendorOutDir, rel);
    await $.path(path.dirname(outPath)).ensureDir();
    await $.path(outPath).writeText(
      rewriteLegacy(rel, await $.path(entry).readText(), path.dirname(outPath), enumsDir),
    );
  }

  await $.path(path.join(vendorOutDir, "api/sync/client.ts")).writeText(legacyWasmClientSource());
  await $.path(path.join(vendorOutDir, "GENERATED.md")).writeText(legacyAttribution(commit));
  await $.path(path.join(vendorRootDir, id, "tsgo.commit")).writeText(commit + "\n");
  await $.path(path.join(vendorRootDir, id, "mod.ts")).writeText(legacyVendorModSource());
  await assertImportsResolve(path.join(vendorRootDir, id));
}

function legacyVendorModSource() {
  return `// @ts-nocheck — generated by scripts/buildTsgo.ts, see native-preview/GENERATED.md
export { API } from "./native-preview/api/sync/api.ts";
export {
  ModifierFlags,
  NodeFlags,
  ScriptKind,
  ScriptTarget,
  SyntaxKind,
} from "./native-preview/ast/index.ts";
export { ElementFlags } from "./native-preview/enums/elementFlags.enum.ts";
export { ObjectFlags } from "./native-preview/enums/objectFlags.enum.ts";
export { SignatureKind } from "./native-preview/enums/signatureKind.enum.ts";
export { SymbolFlags } from "./native-preview/enums/symbolFlags.enum.ts";
export { TypeFlags } from "./native-preview/enums/typeFlags.enum.ts";
`;
}

/** Apply the per-file import rewrites that make a vendored 7.0.x source browser-safe. */
function rewriteLegacy(rel: string, text: string, fileDir: string, enumsDir: string): string {
  text = `// @ts-nocheck — vendored from typescript-go, see GENERATED.md\n${text}`;

  // #enums/checkFlags → ../../enums/checkFlags.enum.ts (relative to this file)
  text = text.replaceAll(/(["'])#enums\/([A-Za-z0-9_]+)\1/g, (_m, q, name) => {
    const target = path.relative(fileDir, path.join(enumsDir, `${name}.enum.ts`)).replaceAll("\\", "/");
    return `${q}${target.startsWith(".") ? target : "./" + target}${q}`;
  });

  // api/async/x.ts → api/sync/x.ts
  text = text.replaceAll(/(["'](?:\.\.\/)+api\/)async\//g, "$1sync/");

  if (rel === "api/options.ts") {
    text = text.replace(
      `import getExePath from "#getExePath";`,
      `function getExePath(): string {\n    throw new Error("resolveExePath is not supported in the browser build");\n}`,
    );
    text = text.replace(
      `import type { FileSystem } from "./fs.ts";`,
      `import type { FileSystem } from "./fs.ts";\nimport type { TsgoWasmSession } from "../../../../tsgoWasmSession.ts";`,
    ).replace(
      `export interface ClientSpawnOptions {`,
      `export interface ClientSpawnOptions {\n    /** Injected in-process wasm reactor session (browser transport). */\n    session?: TsgoWasmSession;`,
    );
  }

  if (rel === "api/node/wtf8.ts") {
    text = text
      .replace(/import \{ Buffer \} from "node:buffer";\r?\n/, "")
      .replace(
        `    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).indexOf(surrogateLeadByte) >= 0;`,
        `    return bytes.includes(surrogateLeadByte);`,
      )
      .replaceAll("NodeJS.AllowSharedBufferSource", "ArrayBufferView | ArrayBuffer");
  }

  if (rel === "api/node/encoder.ts") {
    text = text.replace(
      `    return Buffer.from(data).toString("base64");`,
      `    let binary = "";\n    for (let i = 0; i < data.length; i++) binary += String.fromCharCode(data[i]);\n    return btoa(binary);`,
    );
  }

  return text;
}

async function buildLegacyWasm(id: string, repoDir: string): Promise<string> {
  await installReactor(repoDir);
  $.logStep("Building", `tsgo-${id} wasm (GOOS=wasip1 GOARCH=wasm) — this takes a few minutes`);
  await $.path(wasmOutDir).ensureDir();
  const tempFile = path.join(wasmOutDir, `tsgo-${id}.building`);
  try {
    // -buildmode=c-shared makes a reactor: `_initialize` plus the //go:wasmexport
    // entry points, instead of a `_start` that runs a server loop and never returns.
    await $`go build -buildmode=c-shared -o ${tempFile} ./cmd/tsgo-wasm`
      .cwd(repoDir)
      .env({ GOOS: "wasip1", GOARCH: "wasm", GOTOOLCHAIN: "auto" });
    const bytes = await Deno.readFile(tempFile);
    return await writeHashedWasm(id, bytes);
  } finally {
    await Deno.remove(tempFile).catch(() => {});
  }
}

async function installReactor(repoDir: string) {
  const source = path.join(root, "scripts/tsgoReactor/main.go");
  const target = path.join(repoDir, "cmd/tsgo-wasm/main.go");
  await $.path(path.dirname(target)).ensureDir();
  await $.path(source).copyFile(target);
  $.logStep("Installed", "cmd/tsgo-wasm (reactor)");
}

function legacyAttribution(commit: string) {
  return `# Vendored from microsoft/typescript-go

These files are generated by \`deno task buildTsgo\` from
\`_packages/native-preview/src\` at commit ${commit} (Apache-2.0, © Microsoft).

Do not edit by hand — re-run the task to update. The only local changes are the
import rewrites documented in scripts/buildTsgo.ts (Node-only imports made
browser-safe) and api/sync/client.ts, which is our in-process reactor transport.
`;
}

function legacyWasmClientSource() {
  // one level deeper than options.ts: this file is in api/sync/, that one in api/
  return `// Generated by scripts/buildTsgo.ts — in-process wasm reactor transport (not upstream).
import type { TsgoWasmSession } from "../../../../../tsgoWasmSession.ts";
import type {
    ClientOptions,
    ClientSocketOptions,
    ClientSpawnOptions,
} from "../options.ts";
import {
    combineTimingInfo,
    disabledServerTimingInfo,
    type ServerTimingInfo,
    TimingCollector,
    type TimingInfo,
} from "../timing.ts";

export type { ClientOptions, ClientSocketOptions, ClientSpawnOptions };

/**
 * Talks to a tsgo reactor wasm running in this thread, through the session supplied
 * as \`options.session\`. Every method is synchronous: a request is a single call into
 * the module, which runs it to completion before returning.
 */
export class Client {
    private session: TsgoWasmSession;
    private encoder = new TextEncoder();
    private timing: TimingCollector | undefined;

    constructor(options: ClientOptions) {
        const session = (options as ClientSpawnOptions).session;
        if (!session) {
            throw new Error(
                "No tsgo wasm session was injected (options.session). "
                    + "The browser build cannot spawn a tsgo process.",
            );
        }
        this.session = session;
        if ((options as ClientSpawnOptions).collectTiming) {
            this.timing = new TimingCollector();
        }
    }

    apiRequest<T>(method: string, params?: unknown): T {
        const start = performance.now();
        const result = this.session.requestSync(method, JSON.stringify(params) ?? "");
        this.recordTiming(method, start);
        return result.length ? JSON.parse(result) as T : undefined as unknown as T;
    }

    apiRequestBinary(method: string, params?: unknown): Uint8Array | undefined {
        const start = performance.now();
        const result = this.session.requestBinarySync(method, this.encoder.encode(JSON.stringify(params) ?? ""));
        this.recordTiming(method, start);
        return result.length === 0 ? undefined : result;
    }

    getTimingCollector(): TimingCollector | undefined {
        return this.timing;
    }

    getTimingInfo(): TimingInfo {
        if (!this.timing) {
            return { client: undefined, server: disabledServerTimingInfo() } as unknown as TimingInfo;
        }
        // requestSync bypasses recordTiming, so this query doesn't pollute the collector
        const result = this.session.requestSync("getServerTiming", "");
        return combineTimingInfo(this.timing.getInfo(), JSON.parse(result) as ServerTimingInfo);
    }

    resetTimingInfo(): void {
        if (!this.timing) return;
        this.timing.reset();
        this.session.requestSync("resetServerTiming", "");
    }

    close(): void {
        this.session.close();
    }

    private recordTiming(method: string, start: number): void {
        if (!this.timing) return;
        this.timing.record({
            method,
            roundTripMs: performance.now() - start,
            bytesSent: this.session.lastBytesSent,
            bytesReceived: this.session.lastBytesReceived,
        });
    }
}
`;
}

// --- shared wasm & manifest helpers ----------------------------------------

/**
 * Write a content-hashed wasm into `public/` and remove older hashes for the same build ID.
 * Hashing busts browser/CDN caches because Vite copies `public/` verbatim without hashing.
 */
async function writeHashedWasm(id: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  await $.path(wasmOutDir).ensureDir();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest).slice(0, 5), (b) => b.toString(16).padStart(2, "0")).join("");
  const fileName = `tsgo-${id}-${hash}.wasm`;
  const tempFile = path.join(wasmOutDir, `tsgo-${id}.staging`);

  await Deno.writeFile(tempFile, bytes);

  const stale = new RegExp(`^tsgo-${escapeRegExp(id)}(-[0-9a-f]+)?\\.wasm$`);
  for await (const entry of readDirOrEmpty(wasmOutDir)) {
    if (entry.isFile && entry.name !== fileName && stale.test(entry.name)) {
      await Deno.remove(path.join(wasmOutDir, entry.name));
    }
  }
  await Deno.rename(tempFile, path.join(wasmOutDir, fileName));
  $.log(`Wrote ${fileName} (${(bytes.length / 1024 / 1024).toFixed(0)} MB)`);
  return fileName;
}

/**
 * The wasm already in `public/` for a build, for runs that don't rebuild it (`--skip-wasm`
 * or `--wasm-only` for another build). Falls back to the unhashed name so the generated
 * manifest still type-checks before any wasms exist.
 */
async function findExistingWasm(id: string): Promise<string> {
  const pattern = new RegExp(`^tsgo-${escapeRegExp(id)}-[0-9a-f]+\\.wasm$`);
  for await (const entry of readDirOrEmpty(wasmOutDir)) {
    if (entry.isFile && pattern.test(entry.name)) {
      return entry.name;
    }
  }
  return `tsgo-${id}.wasm`;
}

async function removeOrphanedWasms(keepFileNames: Set<string>) {
  for await (const entry of readDirOrEmpty(wasmOutDir)) {
    if (entry.isFile && /^tsgo-.*\.wasm$/.test(entry.name) && !keepFileNames.has(entry.name)) {
      await Deno.remove(path.join(wasmOutDir, entry.name));
    }
  }
}

/** Record all prepared builds and their static dynamic-import loaders for Vite code-splitting. */
async function writeBuildInfo(builds: BuildResult[]) {
  const outPath = path.join(root, "src/compiler/tsgo/tsgoBuildInfo.generated.ts");
  const entries = builds.map((result) =>
    `  {\n` +
    `    id: ${JSON.stringify(result.id)},\n` +
    `    kind: ${JSON.stringify(result.kind)},\n` +
    `    version: ${JSON.stringify(result.version)},\n` +
    `    label: ${JSON.stringify(result.label)},\n` +
    `    isNightly: ${result.isNightly},\n` +
    `    wasmFileName: ${JSON.stringify(result.wasmFileName)},\n` +
    `    importVendor: () => import("./vendor/${result.id}/mod.ts"),\n` +
    `  },\n`
  );
  await $.path(outPath).writeText(
    `// deno-fmt-ignore-file\n` +
      `// Generated by scripts/buildTsgo.ts — do not edit.\n` +
      `import type { TsgoBuildKind } from "./tsgoVendor.js";\n\n` +
      `export interface GeneratedTsgoBuild {\n` +
      `  readonly id: string;\n` +
      `  readonly kind: TsgoBuildKind;\n` +
      `  readonly version: string;\n` +
      `  readonly label: string;\n` +
      `  readonly isNightly: boolean;\n` +
      `  readonly wasmFileName: string;\n` +
      `  readonly importVendor: () => Promise<unknown>;\n` +
      `}\n\n` +
      `export const TSGO_BUILDS: readonly GeneratedTsgoBuild[] = [\n${entries.join("")}];\n`,
  );
  $.logStep("Wrote", path.relative(root, outPath));
}

/**
 * Fail early when a vendored module imports a relative specifier that vendoring dropped.
 */
async function assertImportsResolve(buildDir: string) {
  const dangling: string[] = [];
  for await (const file of walkFiles(buildDir)) {
    if (!file.endsWith(".ts") && !file.endsWith(".js")) continue;
    const raw = await $.path(file).readText();
    // strip block comments and full-line comments so JSDoc `@typedef {import("...")}` doesn't trip
    const stripped = raw.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/^\s*\/\/.*$/gm, "");
    for (const [, specifier] of stripped.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'](\.[^"']+)["']/g)) {
      const target = path.resolve(path.dirname(file), specifier);
      if (!(await $.path(target).exists())) {
        dangling.push(`${path.relative(buildDir, file).replaceAll("\\", "/")} → ${specifier}`);
      }
    }
  }
  if (dangling.length > 0) {
    throw new Error(
      `Vendored client imports modules the vendoring dropped:\n  ${dangling.join("\n  ")}\n` +
        `Adjust the skip list or rewrites in scripts/buildTsgo.ts.`,
    );
  }
}

async function* walkFiles(dir: string): AsyncGenerator<string> {
  for await (const entry of Deno.readDir(dir)) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory) yield* walkFiles(full);
    else if (entry.isFile) yield full;
  }
}

async function* readDirOrEmpty(dir: string): AsyncGenerator<Deno.DirEntry> {
  try {
    yield* Deno.readDir(dir);
  } catch {
    // no public/ yet — nothing built
  }
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
