import { afterEach, describe, expect, test } from "bun:test"
import {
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
  referencesRule,
  sentTo,
} from "../../testing/branch-fixtures"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { gqlReply } from "../../testing/gql"
import { apiCalls, failure, rawRow as rawIssueRow, searchPage, variable } from "../../testing/issue-fixtures"
import { rawRow as rawPullRow } from "../../testing/pull-request-fixtures"
import { parseRepo } from "../refs"
import { branchReferences, branchSchema, type BranchOptions } from "./branch"

const CTX = { cwd: process.cwd() }
const REPO = parseRepo("octo/hello")
const HEAD = "feat/12-crash-save"

let fake: FakeGh | undefined

afterEach(() => {
  fake?.restore()
  fake = undefined
})

const issuesRule = (numbers: number[] = [], next: string | null = null): GhRule => ({
  match: "is:issue",
  stdout: searchPage(
    numbers.map((number) => rawIssueRow(number)),
    next,
  ),
})

const pullsRule = (numbers: number[] = [], next: string | null = null): GhRule => ({
  match: "is:pr",
  stdout: searchPage(
    numbers.map((number) => rawPullRow(number)),
    next,
  ),
})

/** Runs the function against `rules`; the rules given first win over the empty defaults. */
function run(rules: GhRule[], options: Partial<BranchOptions> = {}) {
  const defaults = [overviewRule(), openFromRule(), commitsRule([]), referencesRule({}), issuesRule(), pullsRule()]
  fake = installFakeGh([...rules, ...defaults])
  return branchReferences(REPO, { head: HEAD, ...options }, CTX)
}

const TOKENS = { overview: OVERVIEW, open_from: OPEN_FROM, commits: COMMITS, references: REFERENCES }

/** Which reads and searches were made, sorted, since the concurrent ones have no order. */
const made = (): string[] =>
  apiCalls(fake!)
    .map((args) => {
      const line = args.join(" ")
      const read = Object.entries(TOKENS).find(([, token]) => new RegExp(token).test(line))
      return read?.[0] ?? (line.includes("is:issue") ? "issues" : "pulls")
    })
    .sort()

const searches = () =>
  apiCalls(fake!)
    .filter((args) => variable(args, "q") !== undefined)
    .map((args) => ({ q: variable(args, "q")!, first: variable(args, "first") }))
    .sort((a, b) => a.q.localeCompare(b.q))

const hit = (path: "issues" | "pull", number: number) => ({
  number,
  title: `${path === "issues" ? "Issue" : "Pull request"} ${number}`,
  url: `https://github.com/octo/hello/${path}/${number}`,
})

const numbers = (rows: { number: number }[]) => rows.map((row) => row.number)

describe("the gathered branch", () => {
  test("has the resolved references and the candidates, merged from commits and the branch name", async () => {
    const result = await run([
      commitsRule(["Closes #12", "See octo/other#3 and #99"]),
      referencesRule({
        r0: { n12: rawReference("Issue", 12), n99: null },
        r1: { n3: rawReference("PullRequest", 3, { state: "MERGED" }) },
      }),
      issuesRule([12, 20]),
      pullsRule([21]),
    ])
    const unseen = { kind: null, title: null, state: null, url: null }
    expect(result).toEqual({
      head: HEAD,
      head_sha: BRANCH_SHA,
      base: "main",
      commits: 2,
      commits_truncated: false,
      closes: [
        {
          repo: "octo/hello",
          number: 12,
          kind: "issue",
          title: "Number 12",
          state: "open",
          url: "https://github.com/octo/hello/issues/12",
          sources: ["commit", "branch_name"],
        },
      ],
      mentions: [
        {
          repo: "octo/other",
          number: 3,
          kind: "pull_request",
          title: "Number 3",
          state: "merged",
          url: "https://github.com/octo/hello/pull/3",
          sources: ["commit"],
        },
        { repo: "octo/hello", number: 99, ...unseen, sources: ["commit"] },
      ],
      references_truncated: false,
      open: [],
      below: [],
      candidates: {
        words: "crash OR save",
        issues: [hit("issues", 20)],
        pull_requests: [hit("pull", 21)],
        truncated: false,
      },
    })
    expect(branchSchema.strict().parse(result)).toEqual(result)
    expect(made()).toEqual(["commits", "issues", "open_from", "overview", "pulls", "references"])
    expect(searches()).toEqual([
      { q: "repo:octo/hello is:issue state:open crash OR save", first: "12" },
      { q: "repo:octo/hello is:pr state:open crash OR save", first: "12" },
    ])
  })
})

describe("the base", () => {
  const comparedWith = () => sentTo(fake!, COMMITS, "ref")

  /** The ref of each read of open pull requests, in the order made. */
  const openReads = () =>
    apiCalls(fake!)
      .filter((args) => new RegExp(OPEN_FROM).test(args.join(" ")))
      .map((args) => variable(args, "ref"))

  test("is the argument before the open pull request's, and what is below it is read", async () => {
    const rules = [
      openFromRule([rawBranchPull(5, { baseRefName: "develop" })], { branch: HEAD }),
      openFromRule([rawBranchPull(4, { headRefName: "release" })], { branch: "release" }),
    ]
    const result = await run(rules, { base: "release" })
    expect(result.base).toBe("release")
    expect(result.below).toEqual([branchPull(4, { head: "release" })])
    expect(comparedWith()).toBe("refs/heads/release")
    expect(openReads()).toEqual([`refs/heads/${HEAD}`, "refs/heads/release"])
  })

  test("is that of the single open pull request", async () => {
    const result = await run([openFromRule([rawBranchPull(5, { baseRefName: "develop" })], { branch: HEAD })])
    expect(result.base).toBe("develop")
    expect(result.open).toEqual([branchPull(5, { base: "develop" })])
    expect(comparedWith()).toBe("refs/heads/develop")
    expect(openReads()).toEqual([`refs/heads/${HEAD}`, "refs/heads/develop"])
  })

  const others = Array.from({ length: 100 }, (_, i) => rawBranchPull(i + 100, { isCrossRepository: true }))

  test("is found past a first page of other repositories' pull requests", async () => {
    const result = await run([
      openFromRule(others, { branch: HEAD, next: "c1", times: 1 }),
      openFromRule([rawBranchPull(5, { baseRefName: "develop" })], { branch: HEAD }),
    ])
    expect(result.base).toBe("develop")
    expect(result.open).toEqual([branchPull(5, { base: "develop" })])
  })

  test("has what is below it found past such a page too", async () => {
    const rules = [
      openFromRule(others, { branch: "develop", next: "c1", times: 1 }),
      openFromRule([rawBranchPull(4, { headRefName: "develop" })], { branch: "develop" }),
    ]
    const result = await run(rules, { base: "develop" })
    expect(result.below).toEqual([branchPull(4, { head: "develop" })])
  })

  test.each([
    ["none", []],
    ["two", [rawBranchPull(5, { baseRefName: "develop" }), rawBranchPull(6, { baseRefName: "release" })]],
  ])("is the default branch with %s open, and nothing is below it", async (_, open) => {
    const result = await run([openFromRule(open, { branch: HEAD })])
    expect(result.base).toBe("main")
    expect(result.below).toEqual([])
    expect(openReads()).toEqual([`refs/heads/${HEAD}`])
  })

  test.each<[string, GhRule[], Partial<BranchOptions>, string]>([
    [
      "there is no default branch",
      [overviewRule({ defaultBranchRef: null })],
      {},
      "octo/hello has no default branch; pass base.",
    ],
    [
      "the argument is the head",
      [],
      { base: HEAD },
      `head and base are both ${HEAD}; pass the branch the pull request goes into as base.`,
    ],
    [
      "the head is the default branch",
      [],
      { head: "main" },
      "head and base are both main; pass the branch the pull request goes into as base.",
    ],
  ])("is refused when %s, before anything else is read", async (_, rules, options, message) => {
    const error = await failure(run(rules, options))
    expect([error.code, error.message]).toEqual(["invalid_argument", message])
    expect(made()).toEqual(["open_from", "overview"])
  })

  test("is not looked for on a branch that is not there, which asks for a push", async () => {
    const missing = { match: OPEN_FROM, stdout: gqlReply({ repository: { ref: null } }) }
    const error = await failure(run([overviewRule({ ref: null }), missing]))
    expect([error.code, error.message]).toEqual(["not_found", `Branch "${HEAD}" is not on octo/hello; push it first.`])
  })
})

describe("the references", () => {
  test("leave the branch's own pull request out of the mentions", async () => {
    const rules = [openFromRule([rawBranchPull(5)]), commitsRule(["See #5, #6 and octo/other#5"])]
    const result = await run(rules, { head: "topic" })
    expect(result.mentions.map((ref) => `${ref.repo}#${ref.number}`)).toEqual(["octo/hello#6", "octo/other#5"])
  })

  test("are at most 100, closes first, and the ones left out are still no candidates", async () => {
    const closing = Array.from({ length: 70 }, (_, i) => `Closes #${i + 101}`)
    const named = Array.from({ length: 40 }, (_, i) => `#${i + 201}`)
    const result = await run([commitsRule([...named, ...closing]), issuesRule([240, 300])], { head: "topic" })
    expect(numbers(result.closes)).toEqual(Array.from({ length: 70 }, (_, i) => i + 101))
    expect(numbers(result.mentions)).toEqual(Array.from({ length: 30 }, (_, i) => i + 201))
    expect(result.references_truncated).toBe(true)
    expect(numbers(result.candidates.issues)).toEqual([300])
    expect(searches().map((search) => search.first)).toEqual(["100", "100"])
  })

  test("say when only some of the commits were read", async () => {
    const result = await run([commitsRule(Array<string>(251).fill("Work"), { total: 300 })])
    expect([result.commits, result.commits_truncated]).toEqual([300, true])
  })
})

describe("the candidates", () => {
  test("are searched with the words given", async () => {
    const result = await run([], { words: "panic" })
    expect(result.candidates.words).toBe("panic")
    expect(searches().map((search) => search.q)).toEqual([
      "repo:octo/hello is:issue state:open panic",
      "repo:octo/hello is:pr state:open panic",
    ])
  })

  test("are not searched when the branch name gives no words", async () => {
    const result = await run([], { head: "feat/12" })
    expect(result.candidates).toEqual({ words: null, issues: [], pull_requests: [], truncated: false })
    expect(searches()).toEqual([])
  })

  test("leave out what is already known and are cut to 10, saying so", async () => {
    const found = Array.from({ length: 14 }, (_, i) => i + 1)
    const rules = [
      openFromRule([rawBranchPull(3, { baseRefName: "develop" })], { branch: "topic" }),
      openFromRule([rawBranchPull(4, { headRefName: "develop" })], { branch: "develop" }),
      commitsRule(["Fixes #2", "octo/other#1"]),
      issuesRule(found),
      pullsRule([2, 3, 4, 5]),
    ]
    const result = await run(rules, { head: "topic" })
    expect(numbers(result.candidates.issues)).toEqual([1, 5, 6, 7, 8, 9, 10, 11, 12, 13])
    expect(numbers(result.candidates.pull_requests)).toEqual([5])
    expect(result.candidates.truncated).toBe(true)
    expect(searches().map((search) => search.first)).toEqual(["13", "13"])
  })

  test("are truncated when a search is", async () => {
    const result = await run([pullsRule([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], "c1")], { head: "topic" })
    expect(numbers(result.candidates.pull_requests)).toHaveLength(10)
    expect(result.candidates.truncated).toBe(true)
  })
})

describe("a failure", () => {
  const broken = (match: string): GhRule => ({ match, stderr: "gh: boom", code: 1 })

  test.each<[string, GhRule]>([
    ["search", broken("is:pr")],
    ["lookup", graphqlErrorRule(REFERENCES, [{ type: "SOMETHING_ELSE", path: ["r0", "n1"] }])],
    ["comparison", broken(COMMITS)],
  ])("of the %s fails the call", async (_, rule) => {
    const error = await failure(run([rule, commitsRule(["#1"])]))
    expect(error.code).toBe("upstream_error")
  })

  test("to read the own repository's references is not their absence", async () => {
    const refused = graphqlErrorRule(REFERENCES, [{ type: "FORBIDDEN", path: ["r0", "n1"] }], { r0: { n1: null } })
    const error = await failure(run([refused, commitsRule(["#1"])]))
    expect(error.code).toBe("forbidden")
  })
})
