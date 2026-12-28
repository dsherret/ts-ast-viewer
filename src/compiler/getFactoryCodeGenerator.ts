import { type FactoryCodeGenerator, getGenerateFactoryCodeFunction } from "./compiler.generated.js";
import type { CompilerPackageNames } from "./compilerVersions.generated.js";

const cache: { [packageName: string]: Promise<FactoryCodeGenerator> } = {};

export function getFactoryCodeGenerator(packageName: CompilerPackageNames): Promise<FactoryCodeGenerator> {
  if (cache[packageName] == null) {
    cache[packageName] = getGenerateFactoryCodeFunction(packageName);
    cache[packageName].catch(() => delete cache[packageName]);
  }
  return cache[packageName];
}
