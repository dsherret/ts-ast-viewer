import { Allotment } from "allotment";
import { useCallback, useMemo } from "react";
import "./App.css";
import "allotment/dist/style.css";
import { useAppContext } from "./AppContext.js";
import { getDescendantAtRange, getStartSafe, type Node } from "./compiler/index.js";
import { isTsgo } from "./compiler/tsgo/tsgoVersion.js";
import * as components from "./components/index.js";
import { ApiLoadingState, type OptionsState } from "./types/index.js";

export function App() {
  const { state, dispatch } = useAppContext();
  const compiler = state.compiler;

  const handleOptionsChange = useCallback(
    (options: Partial<OptionsState>) => dispatch({ type: "SET_OPTIONS", options }),
    [dispatch],
  );
  const handleSelectFile = useCallback(
    (file: string) => dispatch({ type: "SET_CURRENT_FILE", file }),
    [dispatch],
  );
  const handleRenameFile = useCallback(
    (file: string, newFile: string) => dispatch({ type: "RENAME_FILE", file, newFile }),
    [dispatch],
  );
  const handleDeleteFile = useCallback(
    (file: string) => dispatch({ type: "DELETE_FILE", file }),
    [dispatch],
  );
  const handleCodeChange = useCallback(
    (code: string) => dispatch({ type: "SET_CODE", code }),
    [dispatch],
  );
  const handleSelectNode = useCallback(
    (node: Node) => dispatch({ type: "SET_SELECTED_NODE", node }),
    [dispatch],
  );
  const sourceFile = compiler?.sourceFile;
  const compilerApi = compiler?.api;
  const handleCodeClick = useCallback(
    (range: [number, number]) => {
      if (sourceFile == null || compilerApi == null) {
        return;
      }
      const descendant = getDescendantAtRange(
        state.options.treeMode,
        sourceFile,
        range,
        compilerApi,
      );
      dispatch({ type: "SET_SELECTED_NODE", node: descendant });
    },
    [sourceFile, compilerApi, state.options.treeMode, dispatch],
  );

  const codeHighlightRange = useMemo(() => {
    if (compiler == null) {
      return undefined;
    }

    const { selectedNode, sourceFile } = compiler;
    return selectedNode === sourceFile ? undefined : {
      start: getStartSafe(selectedNode, sourceFile),
      end: selectedNode.end,
    };
  }, [compiler?.selectedNode, compiler?.sourceFile]);

  return (
    <div id="App" data-theme={state.editorTheme}>
      <header id="AppHeader">
        <h2 id="title">TypeScript AST Viewer</h2>
        <components.Options
          api={compiler == null ? undefined : compiler.api}
          options={state.options}
          onChange={handleOptionsChange}
        />
      </header>
      <div id="AppBody">
        <Allotment minSize={50}>
          <Allotment.Pane preferredSize="33%">
            {getCodeEditorArea()}
          </Allotment.Pane>
          {getCompilerDependentPanes()}
        </Allotment>
      </div>
    </div>
  );

  function getCodeEditorArea() {
    // factory code generation isn't available for tsgo, so don't show the pane
    if (state.options.showFactoryCode && !isTsgo(state.options.compilerPackageName)) {
      return (
        <Allotment vertical>
          <Allotment.Pane preferredSize="70%">
            {getFilesControl()}
            {getCodeEditor()}
          </Allotment.Pane>
          {getFactoryCodeEditor()}
        </Allotment>
      );
    } else {
      return (
        <>
          {getFilesControl()}
          {getCodeEditor()}
        </>
      );
    }

    function getFactoryCodeEditor() {
      if (compiler == null || state.apiLoadingState === ApiLoadingState.Loading) {
        return <components.Spinner />;
      }

      return (
        <components.ErrorBoundary getResetHash={() => state.files[state.currentFile]}>
          <components.FactoryCodeEditor compiler={compiler} theme={state.editorTheme} />
        </components.ErrorBoundary>
      );
    }

    function getFilesControl() {
      return (
        <components.FilesControl
          files={state.files}
          currentFile={state.currentFile}
          onSelect={handleSelectFile}
          onAdd={handleSelectFile}
          onRename={handleRenameFile}
          onDelete={handleDeleteFile}
        />
      );
    }

    function getCodeEditor() {
      return (
        <components.CodeEditor
          id="codeEditor"
          onChange={handleCodeChange}
          onClick={handleCodeClick}
          theme={state.editorTheme}
          text={state.files[state.currentFile]}
          filePath={state.currentFile}
          files={state.files}
          highlight={codeHighlightRange}
          showInfo
          renderWhiteSpace
          editorDidMount={codeEditorDidMount}
        />
      );
    }
  }

  function getCompilerDependentPanes() {
    if (compiler == null || state.apiLoadingState === ApiLoadingState.Loading) {
      return <components.Spinner />;
    } else if (state.apiLoadingState === ApiLoadingState.Error) {
      return <div className="errorMessage">Error loading compiler API. Please refresh the page to try again.</div>;
    }

    return (
      <Allotment>
        <Allotment.Pane minSize={50} preferredSize="50%">
          <components.ErrorBoundary>
            <components.TreeViewer
              api={compiler.api}
              selectedNode={compiler.selectedNode}
              sourceFile={compiler.sourceFile}
              onSelectNode={handleSelectNode}
              mode={state.options.treeMode}
            />
          </components.ErrorBoundary>
        </Allotment.Pane>
        <Allotment.Pane minSize={50} preferredSize="50%">
          <components.ErrorBoundary>
            <components.PropertiesViewer
              compiler={compiler}
              selectedNode={compiler.selectedNode}
              sourceFile={compiler.sourceFile}
              bindingTools={compiler.bindingTools}
              bindingEnabled={state.options.bindingEnabled}
              showInternals={state.options.showInternals}
            />
          </components.ErrorBoundary>
        </Allotment.Pane>
      </Allotment>
    );
  }
}

function codeEditorDidMount(editor: components.MonacoCodeEditor) {
  // For some reason a slight delay is necessary here. Otherwise it won't let the user type.
  setTimeout(() => editor.focus(), 100);
}
