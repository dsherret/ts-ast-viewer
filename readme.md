# TypeScript AST Viewer

[![CI](https://github.com/dsherret/ts-ast-viewer/workflows/CI/badge.svg)](https://github.com/dsherret/ts-ast-viewer/actions?query=workflow%3ACI)

Source code for https://ts-ast-viewer.com

## Developing

Install [Deno](https://deno.com).

```
# install packages
deno install

# prepare the TypeScript 7.0+ (tsgo) wasms + vendored clients: 7.1+ releases and
# nightly from npm, plus 7.0.2 from microsoft/typescript-go. Required for
# `deno task check` and for the 7.0+ versions in the app. Outputs are gitignored.
# Go is only required when building the 7.0.2 wasm; use `--wasm-only=7.1.2,nightly`
# for npm-provided wasms without Go, or `--skip-wasm` for the clients alone.
deno task buildTsgo

# run locally
deno task dev

# run unit tests
deno task test
```

### Factory Code Generation

The code that code generates the factory code is automatically maintained by
[ts-factory-code-generator-generator](https://github.com/dsherret/ts-factory-code-generator-generator/).
