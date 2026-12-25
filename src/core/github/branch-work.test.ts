import { afterEach, describe, expect, test } from "bun:test"
import {
  BRANCH,
  BRANCH_SHA,
  COMMITS,
  OPEN_FROM,
  OVERVIEW,
  REFERENCES,
  branchPull,
  commitsRule,
  graphqlErrorRule,
  openFromRule,
  overviewRule,
  rawBranchPull,
  rawReference,
  reference,
  referencesRule,
} from "../../testing/branch-fixtures"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { gqlReply } from "../../testing/gql"
import { apiCalls, failure, variable } from "../../testing/issue-fixtures"
import type { ErrorCode } from "../errors"
import { GraphQLToolError } from "../gh"
import { parseRepo } from "../refs"
import {
  MAX_BRANCH_COMMITS,
  readBranchCommits,
  readBranchOverview,
  readOpenPullRequestsFrom,
  resolveReferences,
} from "./branch-work"

const CTX = { cwd: process.cwd() }
const REPO = parseRepo("octo/hello")
const OTHER = parseRepo("octo/other")

let fake: FakeGh | undefined

function useFake(rules: GhRule[]): FakeGh {
  fake = installFakeGh(rules)
  return fake
}

afterEach(() => {
  fake?.restore()
  fake = undefined
})

const messages = (from: number, count: number): string[] => Array.from({ length: count }, (_, i) => `c${from + i}`)

/** The query text of every `gh api graphql` call. */
const queries = (installed: FakeGh): string[] => apiCalls(installed).map((args) => variable(args, "query")!)

describe("the branch overview", () => {
  test("has the head commit and the default branch, asked for by qualified name", async () => {
    const installed = useFake([overviewRule()])
    expect(await readBranchOverview(REPO, BRANCH, CTX)).toEqual({ head_sha: BRANCH_SHA, default_branch: "main" })
    expect(variable(apiCalls(installed)[0]!, "ref")).toBe(`refs/heads/${BRANCH}`)
    expect(apiCalls(installed)).toHaveLength(1)
  })

  test("may have no default branch", async () => {
    useFake([overviewRule({ defaultBranchRef: null })])
    expect(await readBranchOverview(REPO, BRANCH, CTX)).toEqual({ head_sha: BRANCH_SHA, default_branch: null })
  })

  test("a branch that is not there asks for a push", async () => {
    useFake([overviewRule({ ref: null })])
    const error = await failure(readBranchOverview(REPO, BRANCH, CTX))
    expect(error.code).toBe("not_found")
    expect(error.message).toBe(`Branch "${BRANCH}" is not on octo/hello; push it first.`)
  })

  test("a repository that is null or NOT_FOUND is not_found", async () => {
    for (const rule of [
      overviewRule(null),
      graphqlErrorRule(OVERVIEW, [{ type: "NOT_FOUND", path: ["repository"] }]),
    ]) {
      useFake([rule])
      const error = await failure(readBranchOverview(REPO, BRANCH, CTX))
      expect(error.code).toBe("not_found")
      expect(error.message).toContain("Repository octo/hello was not found")
      fake!.restore()
    }
  })
})

describe("open pull requests from a branch", () => {
  const read = () => readOpenPullRequestsFrom(REPO, BRANCH, CTX)

  test("are those of the qualified ref, without the ones into another repository", async () => {
    const installed = useFake([
      openFromRule([
        rawBranchPull(1, { stack: { number: 5, size: 3 }, stackEntry: { position: 2 } }),
        rawBranchPull(2, { isDraft: true, stack: { number: 5, size: 3 } }),
        rawBranchPull(3, { isCrossRepository: true }),
      ]),
    ])
    expect(await read()).toEqual([
      branchPull(1, { stack: { number: 5, position: 2, size: 3 } }),
      branchPull(2, { draft: true }),
    ])
    expect(variable(apiCalls(installed)[0]!, "ref")).toBe(`refs/heads/${BRANCH}`)
  })

  test("are found past a first page that holds only other repositories' ones", async () => {
    const others = Array.from({ length: 100 }, (_, i) => rawBranchPull(i + 100, { isCrossRepository: true }))
    const installed = useFake([openFromRule(others, { next: "c1", times: 1 }), openFromRule([rawBranchPull(1)])])
    expect(await read()).toEqual([branchPull(1)])
    expect(apiCalls(installed).map((args) => variable(args, "after"))).toEqual(["null", "c1"])
    expect(variable(apiCalls(installed)[0]!, "first")).toBe("100")
  })

  test("are none for a branch that is not there", async () => {
    useFake([{ match: OPEN_FROM, stdout: gqlReply({ repository: { ref: null } }) }])
    expect(await read()).toEqual([])
  })

  test("a repository that is null or NOT_FOUND is not_found", async () => {
    const rules = [
      { match: OPEN_FROM, stdout: gqlReply({ repository: null }) },
      graphqlErrorRule(OPEN_FROM, [{ type: "NOT_FOUND", path: ["repository"] }]),
    ]
    for (const rule of rules) {
      useFake([rule])
      const error = await failure(read())
      expect(error.code).toBe("not_found")
      expect(error.message).toContain("Repository octo/hello was not found")
      fake!.restore()
    }
  })
})

describe("branch commits", () => {
  const read = () => readBranchCommits(REPO, "main", BRANCH_SHA, CTX)

  test("walks the pages against the qualified base and the pinned commit", async () => {
    const installed = useFake([
      commitsRule(messages(0, 100), { total: 102, next: "c1", times: 1 }),
      commitsRule(messages(100, 2), { total: 102 }),
    ])
    expect(await read()).toEqual({ total: 102, messages: messages(0, 102), truncated: false })
    const calls = apiCalls(installed)
    expect(calls.map((args) => variable(args, "after"))).toEqual(["null", "c1"])
    expect(variable(calls[0]!, "ref")).toBe("refs/heads/main")
    expect(variable(calls[0]!, "head")).toBe(BRANCH_SHA)
    expect(variable(calls[0]!, "first")).toBe("100")
  })

  test("stops at the cap and keeps the real total", async () => {
    const installed = useFake([
      commitsRule(messages(0, 100), { total: 400, next: "c1", times: 1 }),
      commitsRule(messages(100, 100), { total: 400, next: "c2", times: 1 }),
      commitsRule(messages(200, 100), { total: 400, next: "c3" }),
    ])
    const commits = await read()
    expect(commits).toEqual({ total: 400, messages: messages(0, MAX_BRANCH_COMMITS), truncated: true })
    expect(apiCalls(installed)).toHaveLength(3)
  })

  test("may be empty", async () => {
    useFake([commitsRule([])])
    expect(await read()).toEqual({ total: 0, messages: [], truncated: false })
  })

  test("a missing base, comparison or repository is not_found, each named", async () => {
    const cases: [unknown, string][] = [
      [{ repository: { ref: null } }, 'Base branch "main" is not on octo/hello.'],
      [{ repository: { ref: { compare: null } } }, "Commit 0123456789ab could not be compared"],
      [{ repository: null }, "Repository octo/hello was not found"],
    ]
    for (const [data, message] of cases) {
      useFake([{ match: COMMITS, stdout: gqlReply(data) }])
      const error = await failure(read())
      expect(error.code).toBe("not_found")
      expect(error.message).toContain(message)
      fake!.restore()
    }
  })

  test("a NOT_FOUND below the repository blames the commit, one without it the repository", async () => {
    const cases: [string[], unknown, string][] = [
      [
        ["repository", "ref", "compare"],
        { repository: { ref: { compare: null } } },
        "Commit 0123456789ab could not be compared",
      ],
      [["repository"], { repository: null }, "Repository octo/hello was not found"],
    ]
    for (const [path, data, message] of cases) {
      useFake([graphqlErrorRule(COMMITS, [{ type: "NOT_FOUND", path }], data)])
      const error = await failure(read())
      expect(error.code).toBe("not_found")
      expect(error.message).toContain(message)
      fake!.restore()
    }
  })
})

describe("references", () => {
  test("none makes no call", async () => {
    const installed = useFake([])
    expect(await resolveReferences(REPO, [], CTX)).toEqual([])
    expect(installed.calls()).toEqual([])
  })

  test("asks each number once per repository, whatever its case, and keeps the order", async () => {
    const installed = useFake([
      referencesRule({
        r0: { n1: rawReference("Issue", 1), n2: rawReference("PullRequest", 2, { state: "MERGED" }) },
        r1: { n1: rawReference("Issue", 1, { state: "CLOSED" }) },
      }),
    ])
    const refs = [
      { repo: REPO, number: 2 },
      { repo: OTHER, number: 1 },
      { repo: REPO, number: 1 },
      { repo: parseRepo("Octo/Hello"), number: 2 },
    ]
    expect(await resolveReferences(REPO, refs, CTX)).toEqual([
      reference("pull_request", 2, { state: "merged" }),
      reference("issue", 1, { state: "closed" }),
      reference("issue", 1),
      reference("pull_request", 2, { state: "merged" }),
    ])
    expect(queries(installed)).toHaveLength(1)
    const [query] = queries(installed)
    expect(query!.toLowerCase()).toContain('r0:repository(owner:"octo",name:"hello")')
    expect(query).toContain('r1:repository(owner:"octo",name:"other")')
    expect(query!.match(/issueOrPullRequest\(number:2\)/g)).toHaveLength(1)
  })

  test("a missing number, and another repository that is missing or forbidden, are null", async () => {
    useFake([
      graphqlErrorRule(
        REFERENCES,
        [
          { type: "NOT_FOUND", path: ["r0", "n9"] },
          { type: "NOT_FOUND", path: ["r1"] },
          { type: "FORBIDDEN", path: ["r2", "n1"] },
          { type: "FORBIDDEN", path: ["r3"] },
          { type: "NOT_FOUND", path: ["r4", "n7"] },
        ],
        { r0: { n1: rawReference("Issue", 1), n9: null }, r1: null, r2: { n1: null }, r3: null, r4: { n7: null } },
      ),
    ])
    const refs = [
      { repo: REPO, number: 1 },
      { repo: REPO, number: 9 },
      { repo: OTHER, number: 1 },
      { repo: parseRepo("octo/third"), number: 1 },
      { repo: parseRepo("octo/fourth"), number: 1 },
      { repo: parseRepo("octo/fifth"), number: 7 },
    ]
    const own = parseRepo("Octo/HELLO")
    expect(await resolveReferences(own, refs, CTX)).toEqual([reference("issue", 1), null, null, null, null, null])
  })

  type Errors = Parameters<typeof graphqlErrorRule>[1]
  const tolerated: Errors[number] = { type: "NOT_FOUND", path: ["r0", "n1"] }
  const unread = { r0: { n1: null } }

  test.each<[string, Errors, unknown, ErrorCode]>([
    ["a forbidden number of the own repository", [{ type: "FORBIDDEN", path: ["r0", "n1"] }], unread, "forbidden"],
    ["the own repository forbidden", [{ type: "FORBIDDEN", path: ["r0"] }], { r0: null }, "forbidden"],
    ["the own repository missing", [{ type: "NOT_FOUND", path: ["r0"] }], { r0: null }, "not_found"],
    ["an error without a path", [{ type: "NOT_FOUND" }], unread, "not_found"],
    ["an error without a type", [{ path: ["r0", "n1"] }], unread, "upstream_error"],
    ["a path outside the query", [{ type: "NOT_FOUND", path: ["r1", "n1"] }], unread, "not_found"],
    ["another type beside a tolerated one", [tolerated, { ...tolerated, type: "RATE_LIMITED" }], unread, "not_found"],
    ["a forbidden one after a tolerated one", [tolerated, { type: "FORBIDDEN", path: ["r0"] }], unread, "not_found"],
    ["a tolerated one without data", [tolerated], null, "not_found"],
  ])("%s is thrown", async (_, errors, data, code) => {
    useFake([graphqlErrorRule(REFERENCES, errors, data)])
    const error = await failure(resolveReferences(REPO, [{ repo: REPO, number: 1 }], CTX))
    expect(error).toBeInstanceOf(GraphQLToolError)
    expect(error.code).toBe(code)
  })

  test("more than a query holds goes in two calls", async () => {
    const found = (from: number, count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`n${from + i}`, rawReference("Issue", from + i)]))
    const installed = useFake([referencesRule({ r0: found(1, 100) }, 1), referencesRule({ r0: found(101, 1) })])
    const refs = Array.from({ length: 101 }, (_, i) => ({ repo: REPO, number: i + 1 }))
    expect(await resolveReferences(REPO, refs, CTX)).toEqual(refs.map(({ number }) => reference("issue", number)))
    expect(queries(installed).map((query) => query.match(/issueOrPullRequest/g)!.length)).toEqual([100, 1])
  })
})
