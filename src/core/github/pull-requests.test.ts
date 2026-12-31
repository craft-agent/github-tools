import { afterEach, describe, expect, test } from "bun:test"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { gqlReply } from "../../testing/gql"
import { apiCalls, failure, variable } from "../../testing/issue-fixtures"
import { baseRule, mergeStateRule } from "../../testing/merge-fixtures"
import { COMMIT_SHA, PULL_HEADING, pullHeadingRule } from "../../testing/pull-request-write-fixtures"
import { sent } from "../../testing/write-fixtures"
import { parseRepo } from "../refs"
import { readMergeState, readPullRequestHeading, setPullRequestBase } from "./pull-requests"

const CTX = { cwd: process.cwd() }
const REF = { repo: parseRepo("octo/hello"), number: 7 }

let fake: FakeGh | undefined

afterEach(() => {
  fake?.restore()
  fake = undefined
})

function useFake(rules: GhRule[]): FakeGh {
  fake = installFakeGh(rules)
  return fake
}

describe("readMergeState", () => {
  test("has the title, and no auto-merge unless GitHub holds a request for one", async () => {
    useFake([mergeStateRule(7)])
    expect(await readMergeState(REF, CTX)).toMatchObject({ title: "Pull request 7", auto_merge: false })
  })

  test("says when GitHub is set to merge it by itself", async () => {
    useFake([mergeStateRule(7, { autoMergeRequest: { mergeMethod: "SQUASH" } })])
    expect((await readMergeState(REF, CTX)).auto_merge).toBe(true)
  })
})

describe("setPullRequestBase", () => {
  test("patches the pull request with the branch, sent on stdin", async () => {
    const installed = useFake([baseRule(7)])
    await setPullRequestBase(REF, "release/1.x", CTX)
    expect(sent(installed)).toEqual([["api", "-X", "PATCH", "repos/octo/hello/pulls/7", "--input", "-"]])
    expect(installed.stdins().filter(Boolean)).toEqual([JSON.stringify({ base: "release/1.x" })])
  })

  test("a refusal is thrown with GitHub's reason", async () => {
    useFake([baseRule(7, "Validation Failed (HTTP 422)")])
    const error = await failure(setPullRequestBase(REF, "gone", CTX))
    expect(error.code).toBe("upstream_error")
    expect(error.message).toContain("Validation Failed (HTTP 422)")
  })
})

describe("readPullRequestHeading", () => {
  test("reads the id, the title, the state, the draft flag, the head and the branches in one query", async () => {
    const installed = useFake([
      pullHeadingRule({ id: "PR_9", title: "Fix it", state: "MERGED", isDraft: true, headRefName: "fix" }),
    ])
    expect(await readPullRequestHeading(REF, CTX)).toEqual({
      id: "PR_9",
      title: "Fix it",
      state: "merged",
      draft: true,
      head_sha: COMMIT_SHA,
      base: "main",
      head: "fix",
    })
    expect(apiCalls(installed)).toHaveLength(1)
    expect(variable(apiCalls(installed)[0]!, "n")).toBe("7")
  })

  test("an open pull request is open and not a draft", async () => {
    useFake([pullHeadingRule()])
    expect(await readPullRequestHeading(REF, CTX)).toMatchObject({ state: "open", draft: false })
  })

  test("a pull request that does not exist is not_found", async () => {
    useFake([{ match: PULL_HEADING, stdout: gqlReply({ repository: { pullRequest: null } }) }])
    const error = await failure(readPullRequestHeading(REF, CTX))
    expect(error.code).toBe("not_found")
    expect(error.message).toContain("octo/hello#7")
  })
})
