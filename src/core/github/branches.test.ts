import { afterEach, describe, expect, test } from "bun:test"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { failure } from "../../testing/issue-fixtures"
import { compareFailureRule, compareRule, headSha } from "../../testing/merge-fixtures"
import { sent } from "../../testing/write-fixtures"
import { parseRepo } from "../refs"
import { holdsCommit } from "./branches"

const CTX = { cwd: process.cwd() }
const REPO = parseRepo("octo/hello")
const SHA = headSha(1)
const HEAD = headSha(2)

let fake: FakeGh | undefined

afterEach(() => {
  fake?.restore()
  fake = undefined
})

function useFake(rules: GhRule[]): FakeGh {
  fake = installFakeGh(rules)
  return fake
}

describe("holdsCommit", () => {
  test("is true when the head is behind the commit by nothing, asking for that number alone", async () => {
    const installed = useFake([compareRule(SHA, HEAD, 0)])
    expect(await holdsCommit(REPO, SHA, HEAD, CTX)).toBe(true)
    expect(sent(installed)).toEqual([["api", `repos/octo/hello/compare/${SHA}...${HEAD}`, "--jq", "{behind_by}"]])
  })

  test("is false when the head lacks some of the commit's history", async () => {
    useFake([compareRule(SHA, HEAD, 1)])
    expect(await holdsCommit(REPO, SHA, HEAD, CTX)).toBe(false)
  })

  test("a commit holds itself without a call", async () => {
    const installed = useFake([])
    expect(await holdsCommit(REPO, SHA, SHA.toUpperCase(), CTX)).toBe(true)
    expect(sent(installed)).toEqual([])
  })

  test("commits GitHub cannot compare are not held", async () => {
    useFake([compareFailureRule(SHA, HEAD, "Not Found (HTTP 404)")])
    expect(await holdsCommit(REPO, SHA, HEAD, CTX)).toBe(false)
  })

  test("any other failure is thrown", async () => {
    useFake([compareFailureRule(SHA, HEAD, "Server Error (HTTP 500)")])
    expect((await failure(holdsCommit(REPO, SHA, HEAD, CTX))).code).toBe("upstream_error")
  })

  test("a reply without the number is an upstream error", async () => {
    useFake([{ match: "compare/", stdout: JSON.stringify({ behind_by: null }) }])
    const error = await failure(holdsCommit(REPO, SHA, HEAD, CTX))
    expect(error.code).toBe("upstream_error")
    expect(error.message).toContain(SHA)
  })
})
