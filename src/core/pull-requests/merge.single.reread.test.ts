import { describe, expect, test } from "bun:test"
import { failure } from "../../testing/issue-fixtures"
import {
  baseRule,
  mergePutRule,
  mergeReply,
  mergeStateRule,
  mergedState,
  stackedAt,
} from "../../testing/merge-fixtures"
import { stackFailureRule } from "../../testing/stack-fixtures"
import { writeHarness } from "../../testing/write-harness"
import { prMerge } from "./merge"
import { mergeAsOne } from "./merge-single"
import {
  ASKED,
  BY_HAND,
  FAST,
  LANDING_WRITES,
  LAYERS,
  PUT_BACK,
  PUT_MERGED,
  flat,
  landing,
  openReads,
  reads,
  stacked,
  stackedReads,
  stackedRules,
  undoneWrites,
  unstacked,
  writes,
} from "./merge.single.fixtures"

/** What GitHub shows of the layers once they were written to, which may lag behind or be someone else's doing. */

const { use, run } = writeHarness(prMerge)

const ctx = { cwd: process.cwd() }
const PUT = "PUT pulls/3/merge-async"
const PUT_FAILED = mergePutRule(3, mergeReply("failed", { message: "Merge conflict." }))
const REFUSED = "GitHub could not merge octo/hello#3: Merge conflict."
const LEFT_ALONE =
  "The layers changed meanwhile, so they were left as they are; read them with github_pr_read view before going on."
const STACK_AS_IT_WAS = "Nothing was merged, and the stack is as it was."
const MOVES = LANDING_WRITES.slice(0, 3)
const layer = "octo/hello#2 (a layer below #3)"
const elsewhere = { baseRefName: "release" }
const restacked = { ...flat, ...stackedAt(7, 1) }
const flatReads = () => LAYERS.map((number) => mergeStateRule(number, flat))

describe("a layer that does not read as moved", () => {
  const quick = { ...FAST, settleMs: 100 }

  test("is waited for while the read lags behind the write", async () => {
    const installed = use(stackedRules(...reads(2, stacked(2), flat), ...flatReads(), PUT_MERGED))
    expect(await mergeAsOne(landing(), ctx, FAST)).toMatchObject({ status: "merged", sent: true })
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })

  test.each([
    ["another base", elsewhere, `${layer} is based on release, not main: it was changed since it was moved.`],
    ["another stack", restacked, `${layer} is in stack #7: it was changed since it was moved.`],
  ])("and still shows %s afterwards is stale, and what was changed is left alone", async (_name, state, message) => {
    const installed = use(stackedRules(mergeStateRule(2, state), ...flatReads()))
    const error = await failure(mergeAsOne(landing(), ctx, quick))
    expect([error.code, error.message]).toEqual(["stale", `${message} ${LEFT_ALONE}`])
    expect(writes(installed)).toEqual(MOVES)
  })

  test("is waited for no longer than the merge has time, and its base is restored however it reads", async () => {
    const installed = use(stackedRules(mergeStateRule(2, stacked(2)), ...flatReads()))
    const started = Date.now()
    const timing = { ...FAST, settleMs: 20_000, totalMs: 0, recheckMs: 100 }
    const error = await failure(mergeAsOne(landing(), ctx, timing))
    expect(Date.now() - started).toBeLessThan(5000)
    expect([error.code, error.message]).toEqual([
      "stale",
      `${layer} is based on feature-1, not main: it was changed since it was moved. ${PUT_BACK}`,
    ])
    expect(writes(installed)).toEqual(undoneWrites())
  })
})

describe("what someone else changed meanwhile is left alone", () => {
  const writtenUpTo = [...MOVES, PUT]

  test.each([
    ["merged a layer below", 1, mergedState(1), `${LEFT_ALONE} #1 merged.`],
    ["closed a layer", 2, { ...flat, state: "CLOSED" }, LEFT_ALONE],
    ["moved a layer elsewhere", 2, elsewhere, LEFT_ALONE],
    ["put a layer in another stack", 2, restacked, LEFT_ALONE],
  ])("when someone %s", async (_name, number, state, aftermath) => {
    const installed = use(stackedRules(...reads(number, stacked(number), flat, state), ...openReads(), PUT_FAILED))
    const error = await failure(run(ASKED))
    expect([error.code, error.message]).toEqual(["upstream_error", `${REFUSED} ${aftermath}`])
    expect(writes(installed)).toEqual(writtenUpTo)
  })
})

describe("an unstack that failed", () => {
  test("with the stack intact writes nothing more", async () => {
    const forbidden = stackFailureRule("stacks/1/unstack", "Forbidden (HTTP 403)")
    const installed = use(stackedRules(forbidden, ...stackedReads(), PUT_MERGED))
    const error = await failure(run(ASKED))
    expect(error.code).toBe("forbidden")
    expect(error.message).toEndWith(` ${STACK_AS_IT_WAS}`)
    expect(writes(installed)).toEqual(["POST stacks/1/unstack"])
  })

  test("with its answer lost and the stack gone puts the stack back", async () => {
    const lost = stackFailureRule("stacks/1/unstack", "Bad Gateway (HTTP 502)")
    const gone = LAYERS.flatMap((number) => reads(number, stacked(number), unstacked(number)))
    const installed = use(stackedRules(lost, ...gone))
    const error = await failure(run(ASKED))
    expect(error.code).toBe("upstream_error")
    expect(error.message).toEndWith(` ${PUT_BACK}`)
    expect(writes(installed)).toEqual(["POST stacks/1/unstack", "POST stacks"])
  })
})

describe("a read that lags behind what was written", () => {
  test("showing the stack still there does not count against an unstack that was answered", async () => {
    const refusedMove = baseRule(3, "Validation Failed (HTTP 422)")
    const installed = use(stackedRules(refusedMove, ...stackedReads()))
    const error = await failure(run(ASKED))
    expect(error.message).toEndWith(` ${PUT_BACK}`)
    expect(writes(installed)).toEqual(["POST stacks/1/unstack", "PATCH pulls/3", "POST stacks"])
  })

  test("showing an old base does not keep a moved layer from being restored", async () => {
    const lagging = reads(2, stacked(2), flat, unstacked(2))
    const installed = use(stackedRules(...lagging, ...openReads(), PUT_FAILED))
    expect((await failure(run(ASKED))).message).toBe(`${REFUSED} ${PUT_BACK}`)
    expect(writes(installed)).toEqual(undoneWrites(PUT))
  })

  test("that fails leaves the stack to be put back by hand", async () => {
    const unreadable = stackFailureRule("mergeCommit\\{oid\\}[\\s\\S]*-F n=2$", "Server Error (HTTP 500)")
    const forbidden = stackFailureRule("stacks/1/unstack", "Forbidden (HTTP 403)")
    const installed = use(stackedRules(forbidden, mergeStateRule(2, stacked(2), 1), unreadable, ...stackedReads()))
    const error = await failure(run(ASKED))
    expect(error.message).toContain("Nothing was merged, but the stack could not be put back (")
    expect(error.message).toEndWith(`): ${BY_HAND}.`)
    expect(writes(installed)).toEqual(["POST stacks/1/unstack"])
  })
})
