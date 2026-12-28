export function getUntitledFileName(files: Record<string, string>) {
  for (let i = 1;; i++) {
    const file = i === 1 ? "/untitled.ts" : `/untitled${i}.ts`;
    if (!Object.hasOwn(files, file)) {
      return file;
    }
  }
}

export function getDisplayName(file: string) {
  return file.replace(/^\//, "");
}

/** Normalize a typed name into a file path, or undefined when it isn't usable. */
export function toFilePath(name: string) {
  name = name.trim();
  if (name.length === 0) {
    return undefined;
  }
  // keep files in the root directory so imports between them work
  if (!name.startsWith("/")) {
    name = "/" + name;
  }
  const segments = name.slice(1).split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    return undefined;
  }
  const baseName = segments[segments.length - 1];
  if (baseName.endsWith(".") || baseName.startsWith(".")) {
    return undefined;
  }
  // the file also ought to have an extension in all cases
  if (!baseName.includes(".")) {
    name += ".ts";
  }
  return name;
}
