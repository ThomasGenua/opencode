// Lumen Bot bridge — a dependency-free HTTP service that runs `suitellm run` against a repo
// and reports the resulting diff back to the caller (a Lumen Bot routine, or any webhook).
//
// Security notes:
// - Every route except /health requires `Authorization: Bearer $LUMEN_BRIDGE_TOKEN`.
// - Secrets (the bearer token, OPENCODE_PASSWORD, and any Authorization header) are never logged.
// - Jobs run sequentially through an in-memory queue; a process restart loses pending jobs.

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

type JobStatus = "queued" | "running" | "completed" | "failed"

interface JobResult {
  diffStat: string
  diff: string
  commitSha?: string
  summary?: string
}

interface Job {
  id: string
  repo: string
  prompt: string
  branch?: string
  model?: string
  callbackUrl?: string
  status: JobStatus
  result?: JobResult
  error?: string
  createdAt: number
}

const PORT = Number(process.env.PORT ?? 8080)
const WORK_ROOT = process.env.LUMEN_BRIDGE_WORK_DIR ?? path.join(tmpdir(), "lumen-bridge")
const DIFF_LIMIT = 4000
const SUMMARY_LIMIT = 2000

/** A job ID unique enough for an in-memory registry without pulling in a crypto dependency. */
function makeJobId() {
  return `job_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
}

/** Extracts and verifies the bearer token from a request header map. */
export function authorize(headers: Record<string, string | undefined>): { ok: boolean; status: number } {
  const token = process.env.LUMEN_BRIDGE_TOKEN
  if (!token) return { ok: false, status: 503 }
  if (headers["authorization"] !== `Bearer ${token}`) return { ok: false, status: 401 }
  return { ok: true, status: 200 }
}

/** Validates a /jobs request body. Returns the parsed job fields or a 4xx result. */
export function validateJob(
  body: unknown,
): { ok: true; job: Omit<Job, "id" | "status" | "createdAt"> } | { ok: false; status: number; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, status: 400, error: "body must be a JSON object" }
  const input = body as Record<string, unknown>
  const repo = typeof input.repo === "string" ? input.repo.trim() : ""
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : ""
  if (!repo) return { ok: false, status: 400, error: "repo is required" }
  if (!prompt) return { ok: false, status: 400, error: "prompt is required" }
  const branch = typeof input.branch === "string" && input.branch.trim() ? input.branch.trim() : undefined
  const model = typeof input.model === "string" && input.model.trim() ? input.model.trim() : undefined
  const callbackUrl =
    typeof input.callbackUrl === "string" && input.callbackUrl.trim() ? input.callbackUrl.trim() : undefined
  return { ok: true, job: { repo, prompt, branch, model, callbackUrl } }
}

const jobs = new Map<string, Job>()
let queue: Promise<void> = Promise.resolve()

function enqueue(job: Job) {
  jobs.set(job.id, job)
  // Chain each job onto the previous one so they run one at a time, in order.
  queue = queue.then(() => run(job)).catch(() => {})
}

function runSync(command: string, args: string[], cwd: string): string {
  // OPENCODE_PASSWORD reaches the child through the inherited environment, never the argument list.
  return execFileSync(command, args, { cwd, encoding: "utf8", env: { ...process.env } }).trim()
}

async function run(job: Job) {
  job.status = "running"
  try {
    const workDir = path.join(WORK_ROOT, job.id)
    mkdirSync(workDir, { recursive: true })
    const repoDir = path.join(workDir, "repo")

    if (job.repo.startsWith("http://") || job.repo.startsWith("https://") || job.repo.startsWith("git@")) {
      // Clone once, then fetch on later runs is handled by a fresh clone per job.
      runSync("git", ["clone", "--depth", "1", job.repo, repoDir], workDir)
    } else if (existsSync(job.repo)) {
      // Local path: clone it so the runner never mutates the caller's checkout.
      runSync("git", ["clone", job.repo, repoDir], workDir)
    } else {
      throw new Error(`repo is neither a git URL nor an existing local path: ${job.repo}`)
    }

    if (job.branch) {
      // Create (or reset) the named branch so the diff is isolated to this job.
      runSync("git", ["checkout", "-B", job.branch], repoDir)
    }

    const args = ["run", "--server", process.env.SUITELLM_SERVER_URL ?? "", "--auto"]
    if (job.model) args.push("--model", job.model)
    args.push(job.prompt)

    // OPENCODE_PASSWORD is inherited through process.env, so it never appears in the argument list.
    const resultOutput = runSync("suitellm", args, repoDir)

    job.result = {
      diffStat: runSync("git", ["diff", "--stat"], repoDir),
      diff: runSync("git", ["diff"], repoDir).slice(0, DIFF_LIMIT),
      commitSha: runSync("git", ["rev-parse", "HEAD"], repoDir) || undefined,
      summary: resultOutput.slice(-SUMMARY_LIMIT) || undefined,
    }
    job.status = "completed"
  } catch (error) {
    job.status = "failed"
    job.error = error instanceof Error ? error.message.replace(/OPENCODE_PASSWORD=[^\s]+/g, "OPENCODE_PASSWORD=[redacted]") : "unknown error"
  }

  if (job.callbackUrl) {
    const payload = { jobId: job.id, status: job.status, result: job.result, error: job.error }
    try {
      await fetch(job.callbackUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
    } catch {
      // A failed callback must not fail the job; the status endpoint still reports it.
    }
  }
}

function publicJob(job: Job) {
  return {
    jobId: job.id,
    status: job.status,
    ...(job.result ?? {}),
    ...(job.error ? { error: job.error } : {}),
  }
}

if (import.meta.main) {
  const server = Bun.serve({
    port: PORT,
    async fetch(request) {
      const url = new URL(request.url)

      if (request.method === "GET" && url.pathname === "/health") {
        return Response.json({ ok: true })
      }

      const auth = authorize(request.headers as unknown as Record<string, string | undefined>)
      if (!auth.ok) {
        return Response.json(
          { error: auth.status === 503 ? "LUMEN_BRIDGE_TOKEN is not configured" : "unauthorized" },
          { status: auth.status },
        )
      }

      if (request.method === "POST" && url.pathname === "/jobs") {
        const body = await request.json().catch(() => null)
        const parsed = validateJob(body)
        if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status })
        const id = makeJobId()
        const job: Job = { id, ...parsed.job, status: "queued", createdAt: Date.now() }
        enqueue(job)
        return Response.json({ jobId: id, status: "queued" }, { status: 202 })
      }

      if (request.method === "GET" && url.pathname.startsWith("/jobs/")) {
        const id = decodeURIComponent(url.pathname.slice("/jobs/".length))
        const job = jobs.get(id)
        if (!job) return Response.json({ error: "job not found" }, { status: 404 })
        return Response.json(publicJob(job))
      }

      return Response.json({ error: "not found" }, { status: 404 })
    },
  })

  console.log(`Lumen bridge listening on http://localhost:${server.port}`)
}
