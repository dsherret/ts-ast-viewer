import { Theme, TreeMode } from "../types/index.js";

export interface VersionedState {
  version: 1 | 2 | 3 | 4;
}

export interface SavedState extends VersionedState {
  treeMode: TreeMode;
  showFactoryCode: boolean;
  showInternals: boolean;
  theme: Theme;
}

export interface LocalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class StateSaver {
  static _stateKey = "tsSimpleAst_savedState"; // accidentally used name... oh well..
  private _cachedState: SavedState | undefined = undefined;

  constructor(private readonly localStorage: LocalStorage = globalThis.localStorage) {
  }

  private get defaultState(): SavedState {
    return {
      version: 4 as const,
      treeMode: TreeMode.forEachChild,
      showFactoryCode: true,
      showInternals: false,
      theme: Theme.OS,
    };
  }

  get(): SavedState {
    if (this._cachedState != null) {
      return { ...this._cachedState };
    }

    try {
      const text = this.localStorage.getItem(StateSaver._stateKey);
      if (text != null) {
        const parsed = JSON.parse(text);
        if (parsed != null && typeof parsed === "object") {
          const data = transform(parsed);
          if (this.verifyData(data)) {
            this._cachedState = data;
            return { ...data };
          }
        }
      }
    } catch (err) {
      console.error("Problem getting state: " + err);
    }

    const fallback = this.defaultState;
    this._cachedState = fallback;
    return { ...fallback };
  }

  set(sessionState: SavedState) {
    try {
      if (!this.verifyData(sessionState)) {
        return;
      }

      const copy = { ...sessionState };
      this.localStorage.setItem(
        StateSaver._stateKey,
        JSON.stringify(copy),
      );
      this._cachedState = copy;
    } catch (err) {
      console.error("Problem saving state: " + err);
    }
  }

  private verifyData(data: unknown): data is SavedState {
    // better to have some schema transforms in the future, but for now it's simple
    if (data == null || typeof data !== "object") {
      return false;
    }
    const candidate = data as SavedState;
    if (candidate.version !== 4) {
      return false;
    }
    if (
      candidate.treeMode !== TreeMode.forEachChild &&
      candidate.treeMode !== TreeMode.getChildren
    ) {
      return false;
    }
    if (typeof candidate.showFactoryCode !== "boolean") {
      return false;
    }
    if (typeof candidate.showInternals !== "boolean") {
      return false;
    }
    if (![Theme.OS, Theme.Dark, Theme.Light].includes(candidate.theme)) {
      return false;
    }
    return true;
  }
}

// todo: better transformations

function transform(data: SavedState) {
  transformToVersion2(data);
  transformToVersion3(data);
  transformToVersion4(data);
  return data;
}

function transformToVersion2(data: VersionedState) {
  if (data.version !== 1) {
    return;
  }
  (data as any).showFactoryCode = true;
  data.version = 2;
}

function transformToVersion3(data: VersionedState) {
  if (data.version !== 2) {
    return;
  }
  (data as any).showInternals = false;
  data.version = 3;
}

function transformToVersion4(data: VersionedState) {
  if (data.version !== 3) {
    return;
  }
  (data as any).theme = Theme.OS;
  data.version = 4;
}
