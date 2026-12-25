import { afterEach, describe, expect, test } from "bun:test"
import {
  BRANCH,
  BRANCH_SHA,
  COMMITS,
  OPEN_FROM,
  OVERVIEW,
  branchPull,
  commitsRule,
  graphqlErrorRule,
  openFromRule,
  overviewRule,
  rawBranchPull,
} from "../../testing/branch-fixtures"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { gqlReply } from "../../testing/gql"
import { apiCalls, failure, variable } from "../../testing/issue-fixtures"
import { parseRepo } from "../refs"
import { MAX_BRANCH_COMMITS, readBranchCommits, readBranchOverview, readOpenPullRequestsFrom } from "./branch-work"

const CTX = { cwd: process.cwd() }
const REPO = parseRepo("octo/hello")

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
