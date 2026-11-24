# Lumen Bridge

A dependency-free Bun HTTP service that runs `suitellm run` against a repository and reports the
resulting diff back to the caller. It is the glue between Lumen Bot routines and the Suite LLM
CLI: a routine submits a repo and a prompt, and the bridge returns the changes Suite LLM made.

## Endpoints

| Method | Path        | Auth   | Description                                                                  |
| ------ | ----------- | ------ | ---------------------------------------------------------------------------- |
| `GET`  | `/health`   | none   | Liveness check; returns `{"ok":true}`.                                       |
| `POST` | `/jobs`     | Bearer | Submit a job; returns `{"jobId","status":"queued"}` with HTTP `202`.          |
| `GET`  | `/jobs/:id` | Bearer | Poll a job's status and result.                                              |

Every route except `/health` requires `Authorization: Bearer $LUMEN_BRIDGE_TOKEN`.

## Configuration

| Variable               | Required | Default                       | Purpose                                       |
| ---------------------- | -------- | ----------------------------- | --------------------------------------------- |
| `LUMEN_BRIDGE_TOKEN`   | yes      | —                             | Bearer token that protects `/jobs`.           |
| `SUITELLM_SERVER_URL`  | yes      | —                             | Passed to `suitellm run --server <url>`.       |
| `OPENCODE_PASSWORD`    | yes      | —                             | Server password for the Suite LLM server.     |
| `PORT`                 | no       | `8080`                        | HTTP listen port.                             |
| `LUMEN_BRIDGE_WORK_DIR`| no       | `<tmpdir>/lumen-bridge`       | Where repos are cloned.                       |

Secrets (the token, `OPENCODE_PASSWORD`, and any `Authorization` header) are never logged. Jobs
run sequentially through an in-memory queue, so a restart drops pending work.

## POST /jobs

```json
{
  "repo": "https://github.com/org/repo.git | /local/path",
  "prompt": "Fix the failing test in src/foo.ts",
  "branch": "optional-branch-name",
  "model": "ollama/deepseek-v4-pro:cloud",
  "callbackUrl": "https://optional.webhook/endpoint"
}
```

The bridge clones (or copies, for a local path) the repo into a per-job work directory, creates
`branch` when given, then runs:

```sh
suitellm run --server "$SUITELLM_SERVER_URL" --auto [--model <model>] <prompt>
```

The result, returned by `GET /jobs/:id` and POSTed to `callbackUrl` when set:

```json
{
  "jobId": "job_…",
  "status": "completed",
  "diffStat": "src/foo.ts | 3 ++-",
  "diff": "… (truncated to 4000 chars) …",
  "commitSha": "abc123…",
  "summary": "… tail of the run output …"
}
```

## Run

```sh
bun server.ts        # or: bun run start
```

Docker:

```sh
docker build -t lumen-bridge .
docker run --rm -p 8080:8080 \
  -e LUMEN_BRIDGE_TOKEN=... \
  -e SUITELLM_SERVER_URL=... \
  -e OPENCODE_PASSWORD=... \
  lumen-bridge
```

## Calling it from a Lumen Bot routine (MCP)

The bridge is plain HTTP, so a routine can drive it as a single MCP tool. Register an MCP server
whose `run_job` tool posts to the bridge, then poll for the diff:

```jsonc
// MCP tool description (what a Lumen Bot routine exposes)
{
  "name": "suite_llm_fix",
  "description": "Ask Suite LLM to modify a repository and return the resulting diff.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "repo": { "type": "string", "description": "Local path or git URL of the repository." },
      "prompt": { "type": "string", "description": "Instruction for Suite LLM." },
      "branch": { "type": "string", "description": "Optional branch to create before running." },
      "model": { "type": "string", "description": "Optional model, e.g. ollama/deepseek-v4-pro:cloud." }
    },
    "required": ["repo", "prompt"]
  }
}
```

The tool implementation is two HTTP calls: `POST /jobs` to start, then `GET /jobs/{jobId}` until
`status` is `completed` or `failed`, with the caller supplying
`Authorization: Bearer $LUMEN_BRIDGE_TOKEN`.

## Test

```sh
bun test
```
