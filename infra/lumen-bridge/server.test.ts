import { describe, expect, test } from "bun:test"
import { authorize, validateJob } from "./server"

describe("authorize", () => {
  test("accepts the configured bearer token", () => {
    process.env.LUMEN_BRIDGE_TOKEN = "secret-token"
    expect(authorize({ authorization: "Bearer secret-token" })).toEqual({ ok: true, status: 200 })
  })

  test("rejects a missing or wrong token", () => {
    process.env.LUMEN_BRIDGE_TOKEN = "secret-token"
    expect(authorize({}).status).toBe(401)
    expect(authorize({ authorization: "Bearer wrong" }).status).toBe(401)
    expect(authorize({ authorization: "secret-token" }).status).toBe(401)
  })

  test("reports an unconfigured bridge instead of accepting anything", () => {
    delete process.env.LUMEN_BRIDGE_TOKEN
    expect(authorize({ authorization: "Bearer secret-token" }).status).toBe(503)
  })
})

describe("validateJob", () => {
  test("accepts a repo and prompt with optional fields", () => {
    const result = validateJob({
      repo: "https://github.com/example/repo.git",
      prompt: "fix the failing test",
      branch: "fix/thing",
      model: "ollama/deepseek-v4-pro:cloud",
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.job.repo).toBe("https://github.com/example/repo.git")
      expect(result.job.prompt).toBe("fix the failing test")
      expect(result.job.branch).toBe("fix/thing")
      expect(result.job.model).toBe("ollama/deepseek-v4-pro:cloud")
    }
  })

  test("rejects a missing repo or prompt", () => {
    expect(validateJob({ prompt: "do work" })).toEqual({ ok: false, status: 400, error: "repo is required" })
    expect(validateJob({ repo: "./repo" })).toEqual({ ok: false, status: 400, error: "prompt is required" })
  })

  test("rejects a non-object body", () => {
    expect(validateJob(null)).toEqual({ ok: false, status: 400, error: "body must be a JSON object" })
    expect(validateJob("not an object")).toEqual({ ok: false, status: 400, error: "body must be a JSON object" })
  })
})
