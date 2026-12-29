import { expect } from "@std/expect";
import { type NpmPackument, selectNpmTsgoNightly, selectNpmTsgoReleases, sortTsgoBuilds } from "./tsgoVersions.ts";

function makePackument(versions: string[], distTags?: Record<string, string>): NpmPackument {
  return {
    "dist-tags": distTags,
    versions: Object.fromEntries(
      versions.map((v) => [v, { dist: { tarball: `https://example.test/${v}.tgz` } }]),
    ),
  };
}

Deno.test("selectNpmTsgoReleases picks highest patch per 7.1+ minor present in both packages", () => {
  const ts = makePackument([
    "6.0.3",
    "7.0.2",
    "7.1.0-beta",
    "7.1.1-rc",
    "7.1.2",
    "7.1.3",
    "7.2.0",
    "7.2.1",
    "7.10.0",
    "7.11.0", // missing from wasm package
  ]);
  const wasm = makePackument([
    "0.0.0-stage",
    "7.0.2", // excluded because < 7.1
    "7.1.1-rc",
    "7.1.2",
    "7.1.3",
    "7.2.0",
    "7.2.1",
    "7.10.0",
    "7.12.0", // missing from typescript package
  ]);

  const releases = selectNpmTsgoReleases(ts, wasm);
  expect(releases.map((r) => r.version)).toEqual(["7.10.0", "7.2.1", "7.1.3"]);
  expect(releases.every((r) => !r.isNightly && r.id === r.version && r.label === r.version)).toBe(true);
});

Deno.test("selectNpmTsgoReleases caps results to maxReleases newest minors", () => {
  const versions = ["7.1.0", "7.2.0", "7.3.0", "7.4.0", "7.5.0", "7.6.0"];
  const packument = makePackument(versions);

  const releases = selectNpmTsgoReleases(packument, packument, 3);
  expect(releases.map((r) => r.version)).toEqual(["7.6.0", "7.5.0", "7.4.0"]);
});

Deno.test("selectNpmTsgoNightly uses matching next dist-tag and falls back when tags lag", () => {
  const ts = makePackument(["7.1.2", "7.2.0-dev.20261216.1", "7.2.0-dev.20261217.1"], {
    next: "7.2.0-dev.20261217.1",
  });
  const wasmSynced = makePackument(["7.1.2", "7.2.0-dev.20261216.1", "7.2.0-dev.20261217.1"], {
    next: "7.2.0-dev.20261217.1",
  });

  const synced = selectNpmTsgoNightly(ts, wasmSynced);
  expect(synced?.id).toBe("nightly");
  expect(synced?.version).toBe("7.2.0-dev.20261217.1");
  expect(synced?.label).toBe("nightly (7.2.0-dev.20261217.1)");
  expect(synced?.isNightly).toBe(true);

  // if typescript@next hasn't been published to wasm yet, fall back to wasm@next
  const wasmBehind = makePackument(["7.1.2", "7.2.0-dev.20261216.1"], {
    next: "7.2.0-dev.20261216.1",
  });
  expect(selectNpmTsgoNightly(ts, wasmBehind)?.version).toBe("7.2.0-dev.20261216.1");

  // explicit override must exist in both packages
  expect(selectNpmTsgoNightly(ts, wasmSynced, "7.2.0-dev.20261216.1")?.version).toBe("7.2.0-dev.20261216.1");
  expect(() => selectNpmTsgoNightly(ts, wasmBehind, "7.2.0-dev.20261217.1")).toThrow();
});

Deno.test("sortTsgoBuilds places stable versions newest first and nightly last", () => {
  const sorted = sortTsgoBuilds([
    { version: "7.0.2", isNightly: false },
    { version: "7.2.0-dev.20261217.1", isNightly: true },
    { version: "7.1.2", isNightly: false },
    { version: "7.10.0", isNightly: false },
  ]);

  expect(sorted.map((b) => b.version)).toEqual([
    "7.10.0",
    "7.1.2",
    "7.0.2",
    "7.2.0-dev.20261217.1",
  ]);
});
