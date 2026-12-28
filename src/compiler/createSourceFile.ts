import type {
  CompilerApi,
  CompilerHost,
  CompilerOptions,
  Program,
  ScriptTarget,
  SourceFile,
  TypeChecker,
} from "./CompilerApi.js";

const lastPrograms = new WeakMap<CompilerApi, Program>();

export function createSourceFiles(api: CompilerApi, files: Record<string, string>, scriptTarget: ScriptTarget) {
  const sourceFiles: Record<string, SourceFile> = Object.fromEntries(
    Object.entries(files).map(([name, code]) => {
      return [name, api.createSourceFile(name, code, scriptTarget, false)];
    }),
  );
  let bindingResult: { typeChecker: TypeChecker; program: Program } | undefined;

  return { sourceFiles, bindingTools: getBindingTools };

  // binding may be disabled, so make this deferred
  function getBindingTools() {
    if (bindingResult == null) {
      bindingResult = getBindingResult();
    }
    return bindingResult;
  }

  function getBindingResult() {
    const options: CompilerOptions = {
      strict: true,
      target: scriptTarget,
      allowJs: true,
      module: api.ModuleKind.NodeNext,
      moduleResolution: api.ModuleResolutionKind.NodeNext,
      jsx: api.JsxEmit.Preserve,
    };
    const { cachedSourceFiles, cachedLibFileTexts } = api.tsAstViewer;

    const compilerHost: CompilerHost = {
      getSourceFile: (fileName: string, _languageVersion: ScriptTarget, _onError?: (message: string) => void) => {
        if (Object.hasOwn(sourceFiles, fileName)) {
          return sourceFiles[fileName];
        }
        return getLibSourceFile(fileName);
      },
      // getSourceFileByPath: (...) => {}, // not providing these will force it to use the file name as the file path
      // getDefaultLibLocation: (...) => {},
      getDefaultLibFileName: (defaultLibOptions: CompilerOptions) => "/" + api.getDefaultLibFileName(defaultLibOptions),
      writeFile: () => {
        // do nothing
      },
      getCurrentDirectory: () => "/",
      getDirectories: (_path: string) => [],
      fileExists: (fileName: string) =>
        Object.hasOwn(sourceFiles, fileName) ||
        (Object.hasOwn(cachedSourceFiles, fileName) && cachedSourceFiles[fileName] != null) ||
        (cachedLibFileTexts != null && Object.hasOwn(cachedLibFileTexts, fileName) &&
          cachedLibFileTexts[fileName] != null),
      readFile: (fileName: string) => {
        if (Object.hasOwn(sourceFiles, fileName)) {
          return sourceFiles[fileName].getFullText();
        }
        const cached = Object.hasOwn(cachedSourceFiles, fileName) ? cachedSourceFiles[fileName] : undefined;
        if (cached != null) {
          return cached.getFullText();
        }
        return cachedLibFileTexts != null && Object.hasOwn(cachedLibFileTexts, fileName)
          ? cachedLibFileTexts[fileName]
          : undefined;
      },
      getCanonicalFileName: (fileName: string) => fileName,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => "\n",
      getEnvironmentVariable: () => "",
    };

    // pass only user files as roots so TypeScript loads just the libs for scriptTarget via getDefaultLibFileName
    const program = api.createProgram(
      Object.keys(sourceFiles),
      options,
      compilerHost,
      lastPrograms.get(api),
    );
    const typeChecker = program.getTypeChecker();
    lastPrograms.set(api, program);

    return { typeChecker, program };

    function getLibSourceFile(fileName: string): SourceFile | undefined {
      const cached = Object.hasOwn(cachedSourceFiles, fileName) ? cachedSourceFiles[fileName] : undefined;
      if (cached != null) {
        return cached;
      }
      if (cachedLibFileTexts != null && Object.hasOwn(cachedLibFileTexts, fileName)) {
        const text = cachedLibFileTexts[fileName];
        if (text != null) {
          const libSourceFile = api.createSourceFile(fileName, text, api.ScriptTarget.Latest, false);
          cachedSourceFiles[fileName] = libSourceFile;
          return libSourceFile;
        }
      }
      return undefined;
    }
  }
}
