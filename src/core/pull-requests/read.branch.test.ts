import { afterEach, beforeEach, expect, test } from "bun:test"
import {
  BRANCH,
  BRANCH_SHA,
  COMMITS,
  OVERVIEW,
  branchPull,
  commitsRule,
  openFromRule,
  overviewRule,
  rawBranchPull,
  rawReference,
  referencesRule,
  sentTo,
} from "../../testing/branch-fixtures"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { tempRepo, type TempRepo } from "../../testing/git-repo"
import { apiCalls, failure, searchRule } from "../../testing/pull-request-fixtures"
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
const read = (args: Record<string, unknown>) => invoke(prRead, { method: "branch", ...args }, { cwd: repo.dir })

test("gives the branch under its own key, with the repository of the working tree", async () => {
  useFake([
    overviewRule(),
    openFromRule(),
    commitsRule(["Closes #12"]),
    referencesRule({ r0: { n12: rawReference("Issue", 12) } }),
    searchRule(),
  ])
  expect(await read({ head: ` ${BRANCH} ` })).toEqual({
    repo: "octo/hello",
    branch: {
      head: BRANCH,
      head_sha: BRANCH_SHA,
      base: "main",
      commits: 1,
      commits_truncated: false,
      closes: [
        {
          repo: "octo/hello",
          number: 12,
          kind: "issue",
          title: "Number 12",
          state: "open",
          url: "https://github.com/octo/hello/issues/12",
          sources: ["commit"],
        },
      ],
      mentions: [],
      references_truncated: false,
      open: [],
      below: [],
      candidates: { words: "topic", issues: [], pull_requests: [], truncated: false },
    },
  })
})

test("base, query and repo reach the reads", async () => {
  const installed = useFake([
    overviewRule(),
    openFromRule([rawBranchPull(4, { headRefName: "develop" })], { branch: "develop" }),
    openFromRule(),
    commitsRule([]),
    searchRule(),
  ])
  const result = await read({ head: BRANCH, base: "develop", query: " crash OR hang ", repo: "other/thing" })
  expect(result.repo).toBe("other/thing")
  expect(result.branch).toMatchObject({ base: "develop", below: [branchPull(4, { head: "develop" })] })
  expect(result.branch!.candidates.words).toBe("crash OR hang")
  expect(sentTo(installed, OVERVIEW, "owner")).toBe("other")
  expect(sentTo(installed, COMMITS, "ref")).toBe("refs/heads/develop")
  expect(sentTo(installed, "is:issue", "q")).toBe("repo:other/thing is:issue state:open crash OR hang")
})

test("blank base and query count as not given", async () => {
  useFake([overviewRule(), openFromRule(), commitsRule([]), searchRule()])
  const { branch } = await read({ head: BRANCH, base: " ", query: "" })
  expect([branch!.base, branch!.candidates.words]).toEqual(["main", "topic"])
})

test.each([
  ["no head", {}, 'method "branch" needs `head`: the name of a pushed branch.'],
  ["a blank head", { head: " " }, 'method "branch" needs `head`: the name of a pushed branch.'],
  [
    "a fork's branch",
    { head: "alice:fix" },
    "head must be a branch of the repository, by its name alone; forks are not read.",
  ],
  [
    "another method's argument",
    { head: BRANCH, state: "all" },
    '"state" is an argument of method "list", not "branch"',
  ],
  ["a query for another repository", { head: BRANCH, query: "repo:other/thing" }, "repo:, org:, user:"],
  [
    "a query past the operators GitHub takes",
    { head: BRANCH, query: "a OR b OR c OR d OR e OR f OR g" },
    "more than 5 AND, OR",
  ],
])("refuses %s before any call", async (_, args, message) => {
  const installed = useFake([])
  const error = await failure(read(args))
  expect(error.code).toBe("invalid_argument")
  expect(error.message).toContain(message)
  expect(apiCalls(installed)).toHaveLength(0)
})
