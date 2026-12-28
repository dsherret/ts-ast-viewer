import { expect } from "@std/expect";
import { UrlSaver } from "../UrlSaver.js";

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

Deno.test("UrlSaver round-trips multiple files and ignores #code without slash", () => {
  const { saver } = createSaver("#codefoo");
  expect(saver.getUrlCode()).toBe("");

  const files = { "/main.ts": "const a = 1;", "/other.ts": "export const b = 2;" };
  saver.updateUrl(files);
  expect(saver.getUrlFiles()).toEqual(files);
});
