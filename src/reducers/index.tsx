import type { AllActions } from "../actions/index.js";
import { type CompilerApi, convertOptions, createSourceFiles } from "../compiler/index.js";
import type { AnyCompilerPackageName } from "../compiler/tsgo/tsgoVersion.js";
import type { CodeEditorTheme } from "../components/index.js";
import { actions as actionNames } from "./../constants/index.js";
import type { OptionsState, StoreState } from "../types/index.js";
import { Theme } from "../types/index.js";

export function appReducer(
  state: StoreState & { editorTheme: CodeEditorTheme },
  action: AllActions,
): StoreState & { editorTheme: CodeEditorTheme } {
  switch (action.type) {
    case actionNames.SET_SELECTED_NODE: {
      if (state.compiler == null || state.compiler.selectedNode === action.node) {
        return state;
      }

      return {
        ...state,
        compiler: {
          ...state.compiler,
          selectedNode: action.node,
        },
      };
    }
    case actionNames.SET_API_LOADING_STATE: {
      return {
        ...state,
        apiLoadingState: action.loadingState,
      };
    }
    case actionNames.REFRESH_SOURCEFILE: {
      const newState = {
        ...state,
        options: convertOptions(state.compiler == null ? undefined : state.compiler.api, action.api, state.options),
      };
      if (action.prebuilt != null) {
        newState.compiler = {
          packageName: newState.options.compilerPackageName,
          api: action.api,
          sourceFile: action.prebuilt.sourceFile,
          bindingTools: action.prebuilt.bindingTools,
          selectedNode: action.prebuilt.sourceFile,
        };
      } else {
        fillNewSourceFileState(newState.options.compilerPackageName, action.api, newState, newState.options);
      }
      return newState;
    }
    case actionNames.SET_CODE: {
      return {
        ...state,
        files: {
          ...state.files,
          [state.currentFile]: action.code,
        },
      };
    }
    case actionNames.SET_CURRENT_FILE: {
      const hasFile = Object.hasOwn(state.files, action.file);
      if (hasFile && state.currentFile === action.file) {
        return state;
      }
      return {
        ...state,
        currentFile: action.file,
        files: hasFile ? state.files : {
          ...state.files,
          [action.file]: "",
        },
      };
    }
    case actionNames.RENAME_FILE: {
      if (
        action.newFile === "__proto__" ||
        !Object.hasOwn(state.files, action.file) ||
        Object.hasOwn(state.files, action.newFile)
      ) {
        return state; // missing source or unusable/taken target name — keep the old state
      }

      // rebuilt in order so the renamed file keeps its place in the tab strip
      const renamedFiles: Record<string, string> = {};
      for (const [file, text] of Object.entries(state.files)) {
        renamedFiles[file === action.file ? action.newFile : file] = text;
      }

      return {
        ...state,
        currentFile: state.currentFile === action.file ? action.newFile : state.currentFile,
        files: renamedFiles,
      };
    }
    case actionNames.DELETE_FILE: {
      if (!Object.hasOwn(state.files, action.file)) {
        return state;
      }
      const deletedIndex = Object.keys(state.files).indexOf(action.file);
      const remainingFiles = { ...state.files };
      delete remainingFiles[action.file];
      const remainingNames = Object.keys(remainingFiles);

      let newCurrentFile = state.currentFile;
      if (state.currentFile === action.file) {
        // select the neighbouring file, like closing a tab in an editor
        newCurrentFile = remainingNames[Math.min(deletedIndex, remainingNames.length - 1)];
      }
      if (!newCurrentFile) {
        newCurrentFile = "/main.ts";
        remainingFiles[newCurrentFile] = "";
      }

      return {
        ...state,
        currentFile: newCurrentFile,
        files: remainingFiles,
      };
    }
    case actionNames.SET_OPTIONS: {
      return {
        ...state,
        options: {
          ...state.options,
          ...action.options,
        },
        editorTheme: action.options.theme != null ? deriveEditorTheme(action.options.theme) : state.editorTheme,
      };
    }
    case actionNames.OS_THEME_CHANGE: {
      return {
        ...state,
        editorTheme: deriveEditorTheme(state.options.theme),
      };
    }
    default: {
      const _assertNever: never = action;
      return state;
    }
  }
}

export function deriveEditorTheme(theme: Theme): CodeEditorTheme {
  switch (theme) {
    case Theme.OS:
      return globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    case Theme.Dark:
      return "dark";
    case Theme.Light:
      return "light";
  }
}

function fillNewSourceFileState(
  compilerPackageName: AnyCompilerPackageName,
  api: CompilerApi,
  state: StoreState,
  options: OptionsState,
) {
  const { sourceFiles, bindingTools } = createSourceFiles(api, state.files, options.scriptTarget);
  state.compiler = {
    packageName: compilerPackageName,
    api,
    sourceFile: sourceFiles[state.currentFile],
    bindingTools,
    selectedNode: sourceFiles[state.currentFile],
  };
}
