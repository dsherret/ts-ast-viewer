import * as semver from "@std/semver";
import * as fs from "node:fs";

export interface CompilerVersionEntry {
  version: string;
  name: string;
}

export function getCompilerVersions(): CompilerVersionEntry[] {
  const fileData = JSON.parse(fs.readFileSync("./package.json", "utf-8"));
  const dependencies = fileData["dependencies"];
  const keyRegEx = /^typescript(-[0-9]+\.[0-9]+\.[0-9]+)$/;
  const versionRegEx = /[0-9]+\.[0-9]+\.[0-9]+/;
  const versions: CompilerVersionEntry[] = [];

  for (const key of Object.keys(dependencies)) {
    if (key === "typescript-next") {
      const tsNextInfo = JSON.parse(fs.readFileSync("./node_modules/typescript-next/package.json", "utf-8"));
      versions.push({ version: `@next (${tsNextInfo.version})`, name: key });
      continue;
    }

    if (!keyRegEx.test(key)) {
      continue;
    }
    const matches = versionRegEx.exec(dependencies[key])!;
    versions.push({ version: matches[0], name: key });
  }

  // this means that it's for local development... just use the dev dependency
  if (versions.length === 0) {
    const devDependencies = fileData["devDependencies"];
    versions.push({
      name: `typescript`,
      version: devDependencies["typescript"],
    });
  }

  return sortCompilerVersions(versions);
}

/** Sort compiler versions newest first, with `@next` at the end. */
export function sortCompilerVersions(versions: CompilerVersionEntry[]): CompilerVersionEntry[] {
  return [...versions].sort((a, b) => {
    const aNext = a.version.startsWith("@next");
    const bNext = b.version.startsWith("@next");
    if (aNext && bNext) {
      return 0;
    }
    if (aNext) {
      return 1;
    }
    if (bNext) {
      return -1;
    }
    const aSemver = semver.tryParse(a.version);
    const bSemver = semver.tryParse(b.version);
    if (aSemver != null && bSemver != null) {
      return semver.compare(bSemver, aSemver);
    }
    if (aSemver != null) {
      return -1;
    }
    if (bSemver != null) {
      return 1;
    }
    return a.version < b.version ? 1 : a.version > b.version ? -1 : 0;
  });
}
