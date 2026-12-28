import { partition } from "./arrayUtils.js";

const namesForValuesCache = new WeakMap<object, { value: number; names: string[] }[]>();

export function getNames(e: any) {
  return Object.keys(e)
    .filter((k) => typeof e[k] === "number") as string[];
}

export function getValues<T extends number>(e: any) {
  return Object.keys(e)
    .map((k) => e[k])
    .filter((v) => typeof v === "number") as T[];
}

export function getNamesForValues(e: any) {
  if (e != null && typeof e === "object") {
    const cached = namesForValuesCache.get(e);
    if (cached != null) {
      return cached;
    }
  }

  const values: { [value: number]: string[] } = {};

  for (const name of getNames(e)) {
    const value = e[name];
    if (values[value] == null) {
      values[value] = [];
    }
    values[value].push(name);
  }

  const result = Object.keys(values).map((key) => ({
    value: parseInt(key, 10),
    names: (values as any)[key] as string[],
  }));
  if (e != null && typeof e === "object") {
    namesForValuesCache.set(e, result);
  }
  return result;
}

export function getEnumMemberName(enumObj: any, value: number): string | undefined {
  if (enumObj == null || typeof enumObj !== "object") {
    return undefined;
  }
  const entry = getNamesForValues(enumObj).find((e) => e.value === value);
  return entry?.names[0];
}

export function getEnumFlagLines(enumObj: any, value: number): string[] | null {
  if (enumObj == null || typeof enumObj !== "object") {
    return null;
  }

  const names = getNamesForValues(enumObj).filter((entry) => entry.value & value);
  if (names.length === 0) {
    return null;
  }

  const [powersOfTwo, others] = partition(names, ({ value }) => isPowerOfTwo32(value));

  return [...powersOfTwo, ...others].flatMap(({ value, names }) => {
    if (isPowerOfTwo32(value)) {
      const power = 31 - Math.clz32(value >>> 0);
      return names.map((name) => `${name} (2 ^ ${power})`);
    }
    return names;
  });
}

function isPowerOfTwo32(value: number) {
  const unsigned = value >>> 0;
  return unsigned !== 0 && (unsigned & (unsigned - 1)) === 0;
}
