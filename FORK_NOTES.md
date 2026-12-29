# Fork Notes — Suite LLM

Suite LLM is a thin-overlay rebrand of [OpenCode](https://github.com/anomalyco/opencode) (MIT),
kept deliberately small so it stays easy to merge with upstream.

## Base

- **Base commit:** `git rev-parse upstream/dev` → `2255b8932263fb368d3f4e16e60bf3901bde6c4f`
  (`refactor(core): replace Environment.Facts with Options, home, and rg; remove MachinePath (#66024)`).
- **Upstream default branch is `dev`** (not `main`). Base all work, worktrees, and PR targets on
  `origin/dev` / `upstream/dev`, and diff against `origin/dev`.
- `origin` (`ThomasGenua/opencode`) was freshly forked from `upstream` on **2026-11-24**, so it has
  **no custom commits beyond upstream** — everything here starts from the upstream `dev` tip.
- **Last sync:** `upstream/dev` at `3be14ff92f72e743a3675906c85561de2c33002b`
  (`fix(cli-rs): guard recalled prompt images and diff image reads (#69213)`), merged on 2026-12-08,
  1,028 commits after the base, on the branch `suite-llm-sync`.

## No Claude OpenCode fork

There is **no "Claude OpenCode" fork** to port from. Searches of the `ThomasGenua`,
`segunsalako`, and `segunsalako1` GitHub accounts and of `C:\Users\Woody\Code` found nothing, so
**nothing was ported** from any prior fork. All changes below are authored fresh on this branch.

## Syncing upstream

```sh
git fetch upstream
git merge upstream/dev
```

Because the changes are intentionally small and isolated (a brand module, two template files, a
few branding string swaps, and a standalone `infra/` service), merges should be trivial. If a
merge conflicts, prefer upstream's version and re-apply the branding on top.

The 2026-12-08 sync conflicted in two files. In `packages/desktop/electron-builder.config.ts`
upstream replaced the dev channel's update feed with `updateFeed("dev")`; the resolution keeps that
and the brand's product name. In `packages/server/src/fetch.ts` upstream moved the request chain into
the exported `middleware`, which `workerd.ts` and the server tests use as well; the brand header now
ends that chain, so the workerd host sends it too. `packages/server/src/process.ts` keeps its own
`serverIdentification` step. After the merge the tree differs from `upstream/dev` in this fork's 28
files only.

## Changes on `feat/suite-llm-rebrand`

### Branding (thin overlay)

- **`packages/util/src/brand.ts`** — one brand-constants module (`Brand`) exporting `productName`
  `"Suite LLM"`, `shortName` `"Suite"`, `cliName` `"suitellm"`, `domain()` (placeholder
  `SUITE_LLM_DOMAIN`, overridable via the `SUITE_LLM_DOMAIN` env var), `upstreamName`
  `"OpenCode"`, `upstreamUrl` `"https://github.com/anomalyco/opencode"`, and `serverHeader` /
  `serverHeaderValue` (`X-Powered-By: Suite LLM (OpenCode)`). Internal package names
  (`@opencode/*`), config file names (`opencode.json`), `OPENCODE_*` env vars, and protocol
  identifiers are all unchanged.
- **CLI** — `packages/cli/src/commands/commands.ts`: the root help heading description is now
  `` `${Brand.productName} command line interface` ``. The source-run name fallback stays
  `opencode`, matching the build-time `OPENCODE_CLI_NAME` define (the primary binary keeps its
  name; `suitellm` is an alias). Upstream CLI tests assert that command name in help and
  connection paths. `packages/cli-rs/crates/cli/src/args.rs` uses the same help description, and
  the generated help fixtures under `packages/cli-rs/crates/cli/tests/fixtures/` match it.
- **TUI** — `packages/tui/src/logo.ts`: the ASCII wordmark now spells `suitellm`.
  `packages/tui/src/app.tsx`: terminal window title uses `Brand.productName` / `Brand.shortName`.
  `packages/tui/test/app-lifecycle.test.tsx` waits for those branded titles instead of
  `OpenCode` / `OC | …`.
- **Web UI** — `packages/app/index.html` (`<title>`) and `packages/app/src/app.tsx` (`<Title>`)
  show `Brand.productName`.
- **Desktop** — `packages/desktop/src/main/identity.ts` (app names), `src/main/windows/early.ts`
  and `src/main/windows/appearance.ts` (window titles), and `electron-builder.config.ts`
  (`productName`) use `Brand.productName`. The `ai.opencode.desktop` app IDs and the
  `opencode://` protocol scheme are unchanged.
- **Server** — `packages/server/src/process.ts` and `src/fetch.ts` add an
  `X-Powered-By: Suite LLM (OpenCode)` response-header middleware to the shared HTTP chain.
- **CLI bin alias** — `packages/cli/package.json` adds a `suitellm` bin entry pointing at the same
  `./bin/opencode.cjs` launcher; `packages/cli/Dockerfile` adds `ln -s opencode /usr/local/bin/suitellm`
  beside the `opencode2` symlink.
- **Attribution** — `README.md` notes that Suite LLM is a modified distribution of OpenCode
  (Copyright © anomalyco/sst contributors, MIT). `LICENSE` is untouched.

### DeepSeek templates

- **`templates/suitellm.json`** and **`templates/opencode.json`** (identical) — a ready-to-copy
  `opencode.json` (schema `https://opencode.ai/config.json`) with two providers:
  - `ollama` (`package: @ai-sdk/openai-compatible`, `baseURL: {env:OLLAMA_BASE_URL}` — default
    `http://host.docker.internal:11434/v1` when unset), models `deepseek-v4-pro:cloud` and
    `deepseek-v4.1-flash:cloud`.
  - `deepseek` (`baseURL: https://api.deepseek.com/v1`, `apiKey: {env:DEEPSEEK_API_KEY}`), models
    `deepseek-chat` and `deepseek-reasoner`.
  - `model` = `ollama/deepseek-v4-pro:cloud`, `small_model` = `ollama/deepseek-v4.1-flash:cloud`
    (`small_model` is a V1 key that the normalizer migrates to the title agent's model).

### DeepSeek prompt caching — no change needed

DeepSeek caches on identical prefixes. The system prompt order is **already deterministic and
cache-friendly**. In `packages/core/src/session/context.ts` the instruction sources are combined
with an explicit ordering comment ("Ordered from most to least shared across sessions so the
baseline stays a reusable prompt-cache prefix"): code-mode catalog → MCP → references → skills →
machines → discovery (project `AGENTS.md`) → **builtins (today's date + `<env>` block, the
volatile parts)** → cwd → entries → agent. `packages/core/src/session/model-request.ts` puts the
stable `system.txt` system prompt before the joined instructions, so volatile content (date,
environment, working directory) never precedes stable content. No reordering was required, so no
code or test was changed here.

### Lumen bot bridge

- **`infra/lumen-bridge/`** — a dependency-free Bun HTTP service (`server.ts` + `README.md` +
  `Dockerfile` + `package.json` + `server.test.ts`) that runs `suitellm run --server
  $SUITELLM_SERVER_URL --auto <prompt>` against a cloned repo and returns the diff. Authenticated
  with `Authorization: Bearer $LUMEN_BRIDGE_TOKEN`; jobs run sequentially in an in-memory queue;
  secrets are never logged; `GET /health`, `POST /jobs`, `GET /jobs/:id`, plus an optional
  `callbackUrl` webhook. The README includes an MCP tool description for Lumen Bot routines.
  See `infra/lumen-bridge/README.md`.

### Linux musl Docker image (`packages/cli/Dockerfile.source`)

The linux-x64 `baseline-musl` CLI binary **must be built on Linux**, not cross-compiled on this
Windows host. Bun's cross-compile bakes the build machine's absolute paths into the binary, so a
Windows-built Linux binary crashes at startup inside the container:

```
TypeError: The argument 'filename' must be a file URL object, file URL string, or absolute path
string. Received 'C:\\srv\\lumen-stack\\suite-llm\\node_modules\\.bun\\…\\http.js' at createRequire
```

`packages/cli/Dockerfile.source` is a multi-stage build (build context = repo root) that compiles
`linux-x64-baseline-musl` inside `oven/bun:1.4.4` (Debian glibc) and copies the result into the
same Alpine runtime image as `packages/cli/Dockerfile`. It sets `OPENCODE_VERSION` (default `2.4.1`,
matching the root `package.json`) as a build ARG so the build does not need `.git` metadata; a
per-Dockerfile ignore file (`packages/cli/Dockerfile.source.dockerignore`) keeps the context small
by excluding `node_modules`, `dist`, `.bun-cache`, `.git`, and turbo caches. Build it from the repo
root with:

```sh
docker build --platform linux/amd64 -f packages/cli/Dockerfile.source -t suite-llm:local .
```

`packages/cli/Dockerfile` (which copies a prebuilt `dist/` binary) is left unchanged.

## CI after the 2026-12-08 sync

The merge left two fork-caused test failures against upstream `dev` at `3be14ff9`:

- CLI unit tests invoked the source tree, so help and connection paths used `suitellm` while
  upstream tests still expect `opencode`. The source-run fallback is `opencode` again.
- TUI lifecycle tests waited for the upstream terminal titles `OpenCode` and `OC | …`. Those
  assertions now use `Brand.productName` and `Brand.shortName`.
- `bun run check:drift` in `packages/cli-rs` regenerated help fixtures from the branded TypeScript
  description. The Rust root spec now uses that same description.

## Verification notes

- Typecheck (`bun run typecheck`) passes in `packages/util`, `packages/cli`, `packages/tui`,
  `packages/server`, `packages/app`, and `packages/desktop`.
- **Pre-existing Windows checkout issue (not from this fork):** `packages/app/src/custom-elements.d.ts`
  is a git *symlink* (mode `120000`) to `../../ui/src/custom-elements.d.ts`. With `core.symlinks=false`
  on this Windows machine it is checked out as a plain text file containing the target path, so
  `bun check` fails with `TS1128` ("Declaration or statement expected") in `app` and `desktop`
  before type checking starts. This reproduces on pristine `upstream/dev`; it is not caused by the
  rebrand. To typecheck locally, temporarily copy `packages/ui/src/custom-elements.d.ts` over the
  symlink and `git checkout --` it afterwards (it must not be committed as a regular file).

