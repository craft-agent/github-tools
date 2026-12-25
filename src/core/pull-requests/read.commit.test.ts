import { afterEach, beforeEach, expect, test } from "bun:test"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { gqlErrors } from "../../testing/gql"
import { tempRepo, type TempRepo } from "../../testing/git-repo"
import {
  COMMIT_PULLS,
  apiCalls,
  commitPullsRule,
  failure,
  pullRequestRow,
  rawRow,
  variable,
} from "../../testing/pull-request-fixtures"
import { COMMIT_SHA, rawClosingIssue } from "../../testing/pull-request-write-fixtures"
import { invoke } from "../tool"
import { prRead } from "./read"

let repo: TempRepo
let fake: FakeGh | undefined
beforeEach(() => {
  repo = tempRepo("https://github.com/octo/hello.git")
})
afterEach(() => {
  fake?.restore()
  fake = undefined
  repo.cleanup()
})
function useFake(rules: GhRule[]): FakeGh {
  fake = installFakeGh(rules)
  return fake
}
const read = (args: Record<string, unknown> = {}) =>
  invoke(prRead, { method: "commit", commit: COMMIT_SHA, ...args }, { cwd: repo.dir })

const rawCommit = (nodes: unknown[] = [], hasNextPage = false) => ({
  oid: COMMIT_SHA,
  associatedPullRequests: { pageInfo: { hasNextPage }, nodes },
})
const rawAssociated = (number: number, extra: Record<string, unknown> = {}) =>
  rawRow(number, { closingIssuesReferences: { nodes: [] }, ...extra })

const notFound = (sha: string) =>
  `Commit ${sha} was not found in octo/hello: it is not on GitHub, or the viewer cannot see it.`
const notFoundShort = (sha: string) =>
  `Commit ${sha} was not found in octo/hello: it is not on GitHub, the short SHA fits several objects (pass the full one), or the viewer cannot see it.`

test("maps a merged pull request with the issues it closes", async () => {
  const installed = useFake([
    commitPullsRule(
      rawCommit([
        rawAssociated(7, {
          state: "MERGED",
          reviewDecision: "APPROVED",
          labels: { nodes: [{ name: "bug" }] },
          assignees: { nodes: [{ login: "bob" }] },
          milestone: { title: "v1" },
          closingIssuesReferences: { nodes: [rawClosingIssue(4), rawClosingIssue(9, "other/thing")] },
        }),
      ]),
    ),
  ])
  expect(await read()).toEqual({
    repo: "octo/hello",
    commit: COMMIT_SHA,
    pull_requests: [
      {
        ...pullRequestRow(7, {
          state: "merged",
          review_decision: "approved",
          labels: ["bug"],
          assignees: ["bob"],
          milestone: "v1",
        }),
        closing_issues: [
          {
            number: 4,
            title: "Issue 4",
            url: "https://github.com/octo/hello/issues/4",
            state: "open",
            repo: "octo/hello",
          },
          {
            number: 9,
            title: "Issue 9",
            url: "https://github.com/other/thing/issues/9",
            state: "open",
            repo: "other/thing",
          },
        ],
      },
    ],
    truncated: false,
  })
  const calls = apiCalls(installed)
  expect(calls).toHaveLength(1)
  expect(variable(calls[0]!, "owner")).toBe("octo")
  expect(variable(calls[0]!, "name")).toBe("hello")
  expect(variable(calls[0]!, "sha")).toBe(COMMIT_SHA)
})

test("accepts a short, upper-case SHA and returns the full one", async () => {
  const short = COMMIT_SHA.slice(0, 12).toUpperCase()
  const installed = useFake([commitPullsRule(rawCommit())])
  expect((await read({ commit: short })).commit).toBe(COMMIT_SHA)
  expect(variable(apiCalls(installed)[0]!, "sha")).toBe(short)
})

test("keeps GitHub's order and drops null nodes", async () => {
  useFake([commitPullsRule(rawCommit([rawAssociated(9, { state: "MERGED" }), null, rawAssociated(3)]))])
  const result = await read()
  expect(result.pull_requests?.map((pull) => [pull.number, pull.state])).toEqual([
    [9, "merged"],
    [3, "open"],
  ])
})

test("a commit with no pull request gives an empty list", async () => {
  useFake([commitPullsRule(rawCommit())])
  const result = await read()
  expect(result.pull_requests).toEqual([])
  expect(result.truncated).toBe(false)
})

test("says when there are more pull requests", async () => {
  useFake([commitPullsRule(rawCommit([rawAssociated(1)], true))])
  expect((await read()).truncated).toBe(true)
})

test("repo names another repository", async () => {
  const installed = useFake([commitPullsRule(rawCommit())])
  expect((await read({ repo: "other/thing" })).repo).toBe("other/thing")
  expect(variable(apiCalls(installed)[0]!, "owner")).toBe("other")
  expect(variable(apiCalls(installed)[0]!, "name")).toBe("thing")
})

test.each([
  ["a full SHA with no object", COMMIT_SHA, null, notFound(COMMIT_SHA)],
  ["a short SHA with no object", "0123456", null, notFoundShort("0123456")],
  ["an object that is not a commit", "0123456", {}, notFoundShort("0123456")],
  ["a name resolved to another commit", "abcdef0", rawCommit(), notFoundShort("abcdef0")],
])("not_found: %s", async (_name, sha, object, message) => {
  useFake([commitPullsRule(object)])
  const error = await failure(read({ commit: sha }))
  expect(error.code).toBe("not_found")
  expect(error.message).toBe(message)
})

test("not_found: the repository", async () => {
  useFake([{ match: COMMIT_PULLS, stdout: JSON.stringify({ data: { repository: null } }) }])
  const error = await failure(read())
  expect(error.code).toBe("not_found")
  expect(error.message).toBe("Repository octo/hello was not found, or the viewer cannot see it.")
})

test("not_found: a GraphQL error", async () => {
  useFake([{ match: COMMIT_PULLS, stdout: gqlErrors([{ type: "NOT_FOUND", message: "Could not resolve" }]) }])
  expect((await failure(read())).code).toBe("not_found")
})

test.each([undefined, "", "   "])("missing commit %p", async (commit) => {
  const installed = useFake([])
  const error = await failure(read({ commit }))
  expect(error.code).toBe("invalid_argument")
  expect(error.message).toBe('method "commit" needs `commit`: a commit SHA, short (from 7 characters) or full.')
  expect(installed.calls()).toHaveLength(0)
})

test.each(["main", "abc123", `${COMMIT_SHA}8`, "HEAD~1", "main:README.md"])("refuses commit %p", async (commit) => {
  const installed = useFake([])
  const error = await failure(read({ commit }))
  expect(error.code).toBe("invalid_argument")
  expect(error.message).toBe("commit must be a commit SHA of 7 to 40 hexadecimal characters, not a branch or tag name.")
  expect(installed.calls()).toHaveLength(0)
})

test.each([
  ["pr", "7", "view"],
  ["limit", 5, "list"],
  ["state", "all", "list"],
  ["wait", 5, "checks"],
  ["paths", ["a.ts"], "diff"],
])("commit refuses %s", async (name, value, owner) => {
  const installed = useFake([])
  const error = await failure(read({ [name]: value }))
  expect(error.code).toBe("invalid_argument")
  expect(error.message).toBe(`"${name}" is an argument of method "${owner}", not "commit"; leave it out.`)
  expect(installed.calls()).toHaveLength(0)
})

test.each([
  ["list", {}],
  ["view", { pr: "7" }],
])("%s refuses commit", async (method, args) => {
  const installed = useFake([])
  const error = await failure(read({ method, ...args }))
  expect(error.code).toBe("invalid_argument")
  expect(error.message).toBe(`"commit" is an argument of method "commit", not "${method}"; leave it out.`)
  expect(installed.calls()).toHaveLength(0)
})
