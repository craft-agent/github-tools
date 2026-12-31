import { afterEach, describe, expect, test } from "bun:test"
import { installFakeGh, type FakeGh, type GhRule } from "../../testing/fake-gh"
import { apiCalls, failure } from "../../testing/issue-fixtures"
import { headSha, mergeStateOf, openPullsRule, pullCommitsRule, rawOpenPull } from "../../testing/merge-fixtures"
import { headRef } from "../../testing/stack-fixtures"
import { parseRepo } from "../refs"
import { flattenedLayersBelow } from "./flattened-layers"

const CTX = { cwd: process.cwd() }
const REPO = parseRepo("octo/hello")

let fake: FakeGh | undefined

afterEach(() => {
  fake?.restore()
  fake = undefined
})

function useFake(rules: GhRule[]): FakeGh {
  fake = installFakeGh(rules)
  return fake
}

const commits = (...numbers: number[]): string[] => numbers.map(headSha)

describe("a top moved to the trunk", () => {
  test("finds the flattened layers by its commits, oldest first", async () => {
    useFake([openPullsRule([rawOpenPull(2), rawOpenPull(3), rawOpenPull(1)]), pullCommitsRule(3, commits(1, 2, 3))])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([1, 2])
  })

  test("finds a layer that still has its old base, through the one it is on", async () => {
    useFake([
      openPullsRule([rawOpenPull(2, headRef(1)), rawOpenPull(3), rawOpenPull(1)]),
      pullCommitsRule(4, commits(1, 2, 3, 4)),
    ])
    expect(await flattenedLayersBelow(mergeStateOf(4), REPO, CTX)).toEqual([1, 2, 3])
  })

  test("reads every page of the open pull requests and of its commits", async () => {
    useFake([
      openPullsRule([rawOpenPull(2)], { next: "page-2" }),
      openPullsRule([rawOpenPull(1)], { after: "page-2" }),
      pullCommitsRule(3, commits(1), { next: "page-2" }),
      pullCommitsRule(3, commits(2, 3), { after: "page-2" }),
    ])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([1, 2])
  })

  test("keeps the lower of two layers at one commit first", async () => {
    useFake([
      openPullsRule([rawOpenPull(2, headRef(1), { headRefOid: headSha(1) }), rawOpenPull(1)]),
      pullCommitsRule(3, commits(1, 3)),
    ])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([1, 2])
  })

  test("leaves out an unrelated base, a fork, another history and a branch at the top's own head", async () => {
    useFake([
      openPullsRule([
        rawOpenPull(1),
        rawOpenPull(5, "release", { headRefOid: headSha(1) }),
        rawOpenPull(6, "main", { headRefOid: headSha(1), isCrossRepository: true }),
        rawOpenPull(7),
        rawOpenPull(8, "main", { headRefOid: headSha(3) }),
      ]),
      pullCommitsRule(3, commits(1, 3)),
    ])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([1])
  })
})

describe("layers that cannot be told", () => {
  test("a base that is still an open pull request's head is refused, naming it, before any commit is read", async () => {
    const installed = useFake([openPullsRule([rawOpenPull(2, headRef(1))])])
    const error = await failure(flattenedLayersBelow(mergeStateOf(3, headRef(2)), REPO, CTX))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toBe(
      "octo/hello#3 is in no stack, and its base feature-2 is the head branch of #2; join them with github_stack_link first, or leave with_lower_layers out to merge it into feature-2.",
    )
    expect(apiCalls(installed)).toHaveLength(1)
  })

  test("a fork's branch of the base's name does not count", async () => {
    useFake([openPullsRule([rawOpenPull(8, "main", { headRefName: "release", isCrossRepository: true })])])
    expect(await flattenedLayersBelow(mergeStateOf(3, "release"), REPO, CTX)).toEqual([])
  })

  const many = (count: number): string[] => Array.from({ length: count }, (_, index) => headSha(1000 + index))

  test("as many commits as GitHub lists are refused, since some may be missing", async () => {
    useFake([openPullsRule([rawOpenPull(1)]), pullCommitsRule(3, many(250))])
    const error = await failure(flattenedLayersBelow(mergeStateOf(3), REPO, CTX))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("too many commits")
  })

  test("one commit fewer is searched", async () => {
    useFake([openPullsRule([rawOpenPull(1)]), pullCommitsRule(3, many(249))])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([])
  })
})

describe("nothing below", () => {
  test("is no pull request at all but the top, without reading its commits", async () => {
    const installed = useFake([openPullsRule([rawOpenPull(3)])])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([])
    expect(apiCalls(installed)).toHaveLength(1)
  })

  test("is none into the top's base, without reading its commits", async () => {
    const installed = useFake([openPullsRule([rawOpenPull(7, "release")])])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([])
    expect(apiCalls(installed)).toHaveLength(1)
  })

  test("is also a pull request into the same base whose head the top does not hold", async () => {
    useFake([openPullsRule([rawOpenPull(7)]), pullCommitsRule(3, commits(3))])
    expect(await flattenedLayersBelow(mergeStateOf(3), REPO, CTX)).toEqual([])
  })
})
