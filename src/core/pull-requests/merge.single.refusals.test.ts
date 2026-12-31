import { describe, expect, test } from "bun:test"
import { failure } from "../../testing/issue-fixtures"
import { compareRule, headSha, mergeStateRule } from "../../testing/merge-fixtures"
import { rawFullStack, stackRule } from "../../testing/stack-fixtures"
import { writeHarness } from "../../testing/write-harness"
import { prMerge } from "./merge"
import { mergeAsOne } from "./merge-single"
import {
  ASKED,
  FAST,
  LANDING_WRITES,
  LAYERS,
  PUT_MERGED,
  flat,
  landed,
  landing,
  reads,
  stacked,
  stackedReads,
  stackedRules,
  writes,
} from "./merge.single.fixtures"

const { use, run } = writeHarness(prMerge)

const layer = "octo/hello#2 (a layer below #3)"

describe("a layer that may not merge", () => {
  test.each([
    [
      "blocked",
      { mergeStateStatus: "BLOCKED" },
      `${layer} is blocked by the rules of main: a required check, a review or an unresolved conversation; github_pr_read view shows which.`,
    ],
    ["behind", { mergeStateStatus: "BEHIND" }, `${layer} is behind main; rebase the stack onto it and push it first.`],
    [
      "set to merge by itself",
      { autoMergeRequest: { mergeMethod: "MERGE" } },
      `${layer} is set to merge by itself once it can; turn auto-merge off on GitHub first.`,
    ],
  ])("one that is %s is refused by name before anything is written", async (_name, extra, message) => {
    const installed = use(stackedRules(mergeStateRule(2, { ...stacked(2), ...extra }), ...stackedReads(), PUT_MERGED))
    const error = await failure(run(ASKED))
    expect([error.code, error.message]).toEqual(["invalid_argument", message])
    expect(writes(installed)).toEqual([])
  })

  test("the top one is held to the same, and named plainly", async () => {
    use(stackedRules(mergeStateRule(3, { ...stacked(3), mergeStateStatus: "BLOCKED" }), ...stackedReads()))
    expect((await failure(run(ASKED))).message).toStartWith("octo/hello#3 is blocked by the rules of main")
  })

  test("one with commits the top layer does not hold is refused", async () => {
    const installed = use(stackedRules(compareRule(headSha(2), headSha(3), 2), ...stackedReads()))
    const error = await failure(run(ASKED))
    expect(error.message).toBe(
      `${layer} has commits that #3 does not hold; rebase the layers onto one another and push them first.`,
    )
    expect(writes(installed)).toEqual([])
  })
})

describe("a closed layer below", () => {
  const closedIn = (numbers: number[], closed: number) =>
    stackRule(1, rawFullStack(1, numbers, { [closed]: { state: "closed" } }))
  const closedState = (number: number) => mergeStateRule(number, { ...stacked(number), state: "CLOSED" })

  test("is refused by name, since a merge commit would carry its commits in", async () => {
    const installed = use(stackedRules(closedIn(LAYERS, 2), closedState(2), ...stackedReads()))
    const error = await failure(run(ASKED))
    expect([error.code, error.message]).toEqual([
      "invalid_argument",
      `${layer} is closed; reopen it with github_pr_reopen first.`,
    ])
    expect(writes(installed)).toEqual([])
  })

  test("is refused without with_lower_layers too, when no open layer is below", async () => {
    const installed = use(stackedRules(closedIn([1, 2], 1), closedState(1), ...stackedReads()))
    const error = await failure(run({ pr: "2", method: "merge" }))
    expect(error.message).toBe("octo/hello#1 (a layer below #2) is closed; reopen it with github_pr_reopen first.")
    expect(writes(installed)).toEqual([])
  })

  test("is left out of a squash, as before", async () => {
    const installed = use(
      stackedRules(
        closedIn(LAYERS, 2),
        ...[1, 3].flatMap((number) => reads(number, stacked(number), landed(number))),
        PUT_MERGED,
      ),
    )
    const result = await run({ ...ASKED, method: "squash" })
    expect(result.merged.map((merged) => merged.number)).toEqual([1, 3])
    expect(writes(installed)).toEqual(["PUT pulls/3/merge-async"])
  })
})

describe("part of a stack", () => {
  test("is no merge commit: with an open layer above, the call says which to merge", async () => {
    const installed = use(stackedRules(...stackedReads()))
    const error = await failure(run({ ...ASKED, pr: "2" }))
    expect([error.code, error.message]).toEqual([
      "invalid_argument",
      'octo/hello#2 is layer 2 of stack #1, with open layers above it: #3. A merge commit takes in a whole stack: merge #3, its top layer, or go layer by layer from #1 with stack_commits: "per_layer".',
    ])
    expect(writes(installed)).toEqual([])
  })
})

describe("a state GitHub has not worked out", () => {
  const ctx = { cwd: process.cwd() }
  const unknown = { mergeStateStatus: "UNKNOWN" }
  const layers = landing().layers.map((state) => (state.number === 2 ? { ...state, merge_state: "unknown" } : state))

  test("that stays so ends the call with nothing changed", async () => {
    const installed = use(stackedRules(mergeStateRule(2, unknown)))
    const error = await failure(mergeAsOne(landing({ layers }), ctx, { ...FAST, settleMs: 100 }))
    expect([error.code, error.message]).toEqual([
      "upstream_error",
      `GitHub has not worked out yet whether ${layer} can merge; nothing was changed; call again.`,
    ])
    expect(writes(installed)).toEqual([])
  })

  test("is waited for, and the merge goes on once it is known", async () => {
    const installed = use(
      stackedRules(mergeStateRule(2, unknown, 1), ...[1, 2, 3].flatMap((number) => reads(number, flat)), PUT_MERGED),
    )
    expect(await mergeAsOne(landing({ layers }), ctx, FAST)).toMatchObject({ status: "merged", sent: true })
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })
})
