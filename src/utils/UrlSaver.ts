import * as lzStringModule from "lz-string";

// lz-string ships a UMD bundle with named-export types, so Vite exposes named exports while Deno exposes `default`
const lzString: typeof lzStringModule = (lzStringModule as unknown as { default?: typeof lzStringModule }).default ??
  lzStringModule;

export interface UrlSaverEnvironment {
  location: Pick<Location, "hash" | "pathname" | "search">;
  history: Pick<History, "replaceState">;
}

export class UrlSaver {
  private readonly env?: UrlSaverEnvironment;

  constructor(env?: UrlSaverEnvironment) {
    this.env = env;
  }

  getUrlFiles(): Record<string, string> {
    const hash = this.getLocation().hash;
    if (hash.startsWith("#files/")) {
      try {
        const code = hash.slice("#files/".length).trim();
        const parsed = JSON.parse(lzString.decompressFromEncodedURIComponent(code) || "{}"); // null on error

        // keep only string-valued entries; ignore anything malformed in the hash
        if (parsed != null && typeof parsed === "object" && !Array.isArray(parsed)) {
          const files: Record<string, string> = {};
          for (const key of Object.keys(parsed)) {
            if (key !== "__proto__" && typeof parsed[key] === "string") {
              files[key] = parsed[key];
            }
          }
          if (Object.keys(files).length !== 0) {
            return files;
          }
        }
      } catch (err) {
        console.error(err);
      }
    }

    return { "/main.ts": this.getUrlCode() };
  }

  getUrlCode() {
    const hash = this.getLocation().hash;
    if (hash.startsWith("#code/")) {
      try {
        const code = hash.slice("#code/".length).trim();
        return lzString.decompressFromEncodedURIComponent(code) || ""; // will be null on error
      } catch (err) {
        console.error(err);
      }
    }

    return "";
  }

  updateUrl(files: Record<string, string>) {
    const entries = Object.entries(files);
    // a single empty default file is the initial state — keep the URL clean (no hash)
    const isEmpty = entries.length === 0 ||
      (entries.length === 1 && entries[0][0] === "/main.ts" && entries[0][1] === "");
    const location = this.getLocation();
    const history = this.getHistory();
    if (isEmpty) {
      history.replaceState(undefined, "", `${location.pathname}${location.search}`);
    } else {
      history.replaceState(undefined, "", `#files/${lzString.compressToEncodedURIComponent(JSON.stringify(files))}`);
    }
  }

  private getLocation() {
    return this.env?.location ?? document.location;
  }

  private getHistory() {
    return this.env?.history ?? history;
  }
}
