import * as semver from "@std/semver";

export interface NpmPackument {
  "dist-tags"?: Record<string, string>;
  versions: Record<string, { dist: { tarball: string } }>;
}

export interface SelectedNpmBuild {
  id: string;
  version: string;
  label: string;
  isNightly: boolean;
  tsTarball: string;
  wasmTarball: string;
}

/** Maximum number of 7.1+ stable minor releases included alongside 7.0.2 and nightly. */
export const MAX_NPM_TSGO_RELEASES = 5;

/**
 * Selects the newest patch for each stable TypeScript 7.1+ minor that has both a
 * `typescript` package and a matching `@typescript/typescript-wasip1-wasm` package,
 * ordered newest first.
 */
export function selectNpmTsgoReleases(
  tsPackument: NpmPackument,
  wasmPackument: NpmPackument,
  maxReleases = MAX_NPM_TSGO_RELEASES,
): SelectedNpmBuild[] {
  const highestByMinor = new Map<string, { parsed: semver.SemVer; raw: string }>();

  for (const raw of Object.keys(wasmPackument.versions)) {
    if (!(raw in tsPackument.versions)) {
      continue;
    }
    const parsed = semver.tryParse(raw);
    if (
      parsed == null ||
      (parsed.prerelease?.length ?? 0) > 0 ||
      (parsed.build?.length ?? 0) > 0 ||
      !isTs71OrNewer(parsed)
    ) {
      continue;
    }
    const minorKey = `${parsed.major}.${parsed.minor}`;
    const existing = highestByMinor.get(minorKey);
    if (existing == null || semver.compare(existing.parsed, parsed) < 0) {
      highestByMinor.set(minorKey, { parsed, raw });
    }
  }

  return Array.from(highestByMinor.values())
    .sort((a, b) => semver.compare(b.parsed, a.parsed))
    .slice(0, maxReleases)
    .map(({ raw }) => ({
      id: raw,
      version: raw,
      label: raw,
      isNightly: false,
      tsTarball: tsPackument.versions[raw].dist.tarball,
      wasmTarball: wasmPackument.versions[raw].dist.tarball,
    }));
}

/**
 * Selects the nightly TypeScript 7.1+ build whose exact version exists in both
 * `typescript` and `@typescript/typescript-wasip1-wasm`.
 */
export function selectNpmTsgoNightly(
  tsPackument: NpmPackument,
  wasmPackument: NpmPackument,
  overrideVersion?: string,
): SelectedNpmBuild | undefined {
  if (overrideVersion != null) {
    const tsEntry = tsPackument.versions[overrideVersion];
    const wasmEntry = wasmPackument.versions[overrideVersion];
    if (tsEntry == null || wasmEntry == null) {
      throw new Error(
        `TSGO_NIGHTLY_VERSION=${overrideVersion} is not published in both typescript and @typescript/typescript-wasip1-wasm.`,
      );
    }
    return toNightlyBuild(overrideVersion, tsEntry.dist.tarball, wasmEntry.dist.tarball);
  }

  const taggedCandidates = [
    tsPackument["dist-tags"]?.next,
    wasmPackument["dist-tags"]?.next,
  ];
  for (const candidate of taggedCandidates) {
    if (candidate != null && candidate in tsPackument.versions && candidate in wasmPackument.versions) {
      return toNightlyBuild(
        candidate,
        tsPackument.versions[candidate].dist.tarball,
        wasmPackument.versions[candidate].dist.tarball,
      );
    }
  }

  // fallback if `@next` tags are briefly out of sync between the two packages during a publish
  let latest: { parsed: semver.SemVer; raw: string } | undefined;
  for (const raw of Object.keys(wasmPackument.versions)) {
    if (!(raw in tsPackument.versions)) {
      continue;
    }
    const parsed = semver.tryParse(raw);
    if (parsed == null || (parsed.prerelease?.length ?? 0) === 0 || !isTs71OrNewer(parsed)) {
      continue;
    }
    if (latest == null || semver.compare(latest.parsed, parsed) < 0) {
      latest = { parsed, raw };
    }
  }
  if (latest == null) {
    return undefined;
  }
  return toNightlyBuild(
    latest.raw,
    tsPackument.versions[latest.raw].dist.tarball,
    wasmPackument.versions[latest.raw].dist.tarball,
  );
}

/** Sort tsgo builds newest semver first, placing nightly builds at the end. */
export function sortTsgoBuilds<T extends { version: string; isNightly: boolean }>(builds: readonly T[]): T[] {
  return [...builds].sort((a, b) => {
    if (a.isNightly !== b.isNightly) {
      return a.isNightly ? 1 : -1;
    }
    const aSemver = semver.tryParse(a.version);
    const bSemver = semver.tryParse(b.version);
    if (aSemver != null && bSemver != null) {
      return semver.compare(bSemver, aSemver);
    }
    return a.version < b.version ? 1 : a.version > b.version ? -1 : 0;
  });
}

function isTs71OrNewer(version: semver.SemVer): boolean {
  return version.major > 7 || (version.major === 7 && version.minor >= 1);
}

function toNightlyBuild(version: string, tsTarball: string, wasmTarball: string): SelectedNpmBuild {
  return {
    id: "nightly",
    version,
    label: `nightly (${version})`,
    isNightly: true,
    tsTarball,
    wasmTarball,
  };
}
