import { expect } from "@std/expect";
import * as lzStringModule from "lz-string";
import { UrlSaver } from "../UrlSaver.js";

const lzString: typeof lzStringModule = (lzStringModule as unknown as { default?: typeof lzStringModule }).default ??
  lzStringModule;

Deno.test("UrlSaver clears the hash cleanly for the default empty /main.ts state", () => {
  const { saver, replacedUrls } = createSaver("#files/abc", "/app", "?x=1");
  saver.updateUrl({ "/main.ts": "" });
  expect(replacedUrls).toEqual(["/app?x=1"]);
});

Deno.test("UrlSaver preserves a renamed single empty file in the URL", () => {
  const { saver, replacedUrls } = createSaver();
  saver.updateUrl({ "/custom.tsx": "" });
  expect(replacedUrls[0].startsWith("#files/")).toBe(true);
  expect(saver.getUrlFiles()).toEqual({ "/custom.tsx": "" });
});

Deno.test("UrlSaver round-trips multiple files and decodes legacy #code/ hashes", () => {
  const { saver: badPrefix } = createSaver("#codefoo");
  expect(badPrefix.getUrlCode()).toBe("");

  const encodedCode = lzString.compressToEncodedURIComponent("const a = 1;");
  const { saver: legacySaver } = createSaver(`#code/${encodedCode}`);
  expect(legacySaver.getUrlCode()).toBe("const a = 1;");
  expect(legacySaver.getUrlFiles()).toEqual({ "/main.ts": "const a = 1;" });

  const { saver } = createSaver();
  const files = { "/main.ts": "const a = 1;", "/other.ts": "export const b = 2;" };
  saver.updateUrl(files);
  expect(saver.getUrlFiles()).toEqual(files);
});

Deno.test("UrlSaver ignores __proto__ and non-string entries in #files/ hashes", () => {
  const payload = '{"/main.ts":"const ok = 1;","__proto__":"evil","/bad.ts":123}';
  const { saver } = createSaver(`#files/${lzString.compressToEncodedURIComponent(payload)}`);
  const files = saver.getUrlFiles();
  expect(files).toEqual({ "/main.ts": "const ok = 1;" });
  expect(Object.hasOwn(files, "__proto__")).toBe(false);
});

function createSaver(initialHash = "", pathname = "/", search = "") {
  const location = { hash: initialHash, pathname, search };
  const replacedUrls: string[] = [];
  const history = {
    replaceState(_data: unknown, _unused: string, url?: string | URL | null) {
      const next = String(url ?? "");
      replacedUrls.push(next);
      const hashIndex = next.indexOf("#");
      location.hash = hashIndex >= 0 ? next.slice(hashIndex) : "";
    },
  };
  return { saver: new UrlSaver({ location, history }), location, replacedUrls };
}
