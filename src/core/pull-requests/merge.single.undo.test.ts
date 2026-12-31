import { describe, expect, test } from "bun:test"
import { setTimeout as sleep } from "node:timers/promises"
import { failure } from "../../testing/issue-fixtures"
import {
  baseRule,
  headSha,
  mergePollFailureRule,
  mergePollRule,
  mergePutFailureRule,
  mergePutRule,
  mergeReply,
  mergeStateRule,
  openPullsRule,
  pendingReply,
  pullCommitsRule,
  rawOpenPull,
} from "../../testing/merge-fixtures"
import { headRef, stackFailureRule } from "../../testing/stack-fixtures"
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
  flat,
  landed,
  landing,
  landingReads,
  openReads,
  reads,
  stacked,
  stackedRules,
  undoneWrites,
  unstacked,
  writes,
  writtenBodies,
} from "./merge.single.fixtures"

const { use, run } = writeHarness(prMerge)

const PUT = "PUT pulls/3/merge-async"
const reason = "Merge conflict."
const failed = mergeReply("failed", { message: reason })
const refused = `GitHub could not merge octo/hello#3: ${reason}`
const PUT_FAILED = mergePutRule(3, failed)

describe("a merge that does not happen puts the stack back", () => {
  test("a layer that turned blocked on the trunk: the bases go back, then the stack", async () => {
    const blocked = { ...flat, mergeStateStatus: "BLOCKED" }
    const installed = use(stackedRules(...reads(2, stacked(2), blocked), ...openReads()))
    const error = await failure(run(ASKED))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toStartWith("octo/hello#2 (a layer below #3) is blocked by the rules of main")
    expect(error.message).toEndWith(`shows which. ${PUT_BACK}`)
    expect(writes(installed)).toEqual(undoneWrites())
    expect(writtenBodies(installed).slice(3)).toEqual([
      { base: headRef(1) },
      { base: headRef(2) },
      { pull_requests: LAYERS },
    ])
  })

  test("commits that arrived after the layers were read make it stale", async () => {
    const moved = { ...flat, headRefOid: "c".repeat(40) }
    const installed = use(stackedRules(...reads(2, stacked(2), moved), ...openReads()))
    const error = await failure(run(ASKED))
    expect(error.code).toBe("stale")
    expect(error.message).toContain("new commits arrived since it was read. " + PUT_BACK)
    expect(writes(installed)).toEqual(undoneWrites())
  })

  test.each([
    ["at once", [PUT_FAILED]],
    ["by the poll", [mergePutRule(3), mergePollRule(3, failed)]],
  ])("a merge GitHub failed %s is an upstream_error with its reason", async (_name, rules) => {
    const installed = use(stackedRules(...openReads(), ...rules))
    const error = await failure(run(ASKED))
    expect([error.code, error.message]).toEqual(["upstream_error", `${refused} ${PUT_BACK}`])
    expect(writes(installed)).toEqual(undoneWrites(PUT))
  })

  test.each([
    ["Not mergeable (HTTP 405)", "upstream_error"],
    ["Validation Failed (HTTP 422)", "upstream_error"],
    ["Forbidden (HTTP 403)", "forbidden"],
    ["Not Found (HTTP 404)", "not_found"],
    ["Too Many Requests (HTTP 429)", "rate_limited"],
    ["Bad credentials (HTTP 401)", "unauthenticated"],
  ])("a request GitHub rejects with %s keeps its code", async (status, code) => {
    const installed = use(stackedRules(...openReads(), mergePutFailureRule(3, status)))
    const error = await failure(run(ASKED))
    expect<string>(error.code).toBe(code)
    expect(error.message).toEndWith(`${status}. ${PUT_BACK}`)
    expect(writes(installed)).toEqual(undoneWrites(PUT))
  })

  test("a head that is not the one sent is stale, with GitHub's reason", async () => {
    const moved = "Pull request head branch was modified."
    const installed = use(stackedRules(...openReads(), mergePutFailureRule(3, "HTTP 400", moved)))
    const error = await failure(run(ASKED))
    expect(error.code).toBe("stale")
    expect(error.message).toEndWith(`gh: HTTP 400: ${moved} ${PUT_BACK}`)
    expect(writes(installed)).toEqual(undoneWrites(PUT))
  })

  test("a layer that cannot be moved: only what was moved goes back", async () => {
    const refusedMove = baseRule(2, "Validation Failed (HTTP 422)")
    const installed = use(stackedRules(refusedMove, ...reads(2, stacked(2), unstacked(2)), ...openReads()))
    const error = await failure(run(ASKED))
    expect(error.code).toBe("upstream_error")
    expect(error.message).toEndWith(PUT_BACK)
    expect(writes(installed)).toEqual([...LANDING_WRITES.slice(0, 3), "PATCH pulls/3", "POST stacks"])
  })

  test("a state still unknown on the trunk ends the call, which does not say nothing was changed", async () => {
    const installed = use(stackedRules(mergeStateRule(2, { mergeStateStatus: "UNKNOWN" }), ...openReads()))
    const merge = mergeAsOne(landing(), { cwd: process.cwd() }, { ...FAST, settleMs: 100 })
    const error = await failure(merge)
    expect(error.message).toBe(
      `GitHub has not worked out yet whether octo/hello#2 (a layer below #3) can merge; call again. ${PUT_BACK}`,
    )
    expect(writes(installed)).toEqual(undoneWrites())
  })
})

describe("what cannot be put back is said", () => {
  test.each([
    ["the stack", stackFailureRule("repos/octo/hello/stacks --input", "Server Error (HTTP 500)")],
    ["a base", baseRule(2, "Server Error (HTTP 500)")],
  ])("when %s cannot be restored, with what is left to do by hand", async (_name, rule) => {
    const once = { ...baseRule(2), times: 1 }
    use(stackedRules(once, rule, ...openReads(), PUT_FAILED))
    const error = await failure(run(ASKED))
    expect(error.code).toBe("upstream_error")
    expect(error.message).toStartWith(`${refused} Nothing was merged, but the stack could not be put back (`)
    expect(error.message).toContain("Server Error (HTTP 500)")
    expect(error.message).toEndWith(`): ${BY_HAND}.`)
  })

  test("a stack that was taken apart before has no stack to put back", async () => {
    const installed = use(
      stackedRules(
        openPullsRule([rawOpenPull(3), rawOpenPull(2, headRef(1)), rawOpenPull(1)]),
        pullCommitsRule(3, LAYERS.map(headSha)),
        ...reads(3, flat),
        ...reads(2, { baseRefName: headRef(1) }, flat),
        ...reads(1, flat),
        PUT_FAILED,
      ),
    )
    const error = await failure(run(ASKED))
    expect(error.message).toBe(`${refused} Nothing was merged. The layers are in no stack: ${BY_HAND} to put it back.`)
    expect(writes(installed)).toEqual(["PATCH pulls/2", PUT, "PATCH pulls/2"])
  })
})

describe("nothing is put back", () => {
  const afterwards = LAYERS.flatMap((number) => reads(number, stacked(number), flat, landed(number)))

  test.each([
    ["a request that failed", [mergePutFailureRule(3, "Bad Gateway (HTTP 502)")], afterwards],
    ["an outcome that failed", [PUT_FAILED], [...reads(3, stacked(3), flat, landed(3)), ...afterwards]],
  ])("when the top layer merged all the same, after %s", async (_name, rules, states) => {
    const installed = use(stackedRules(...states, ...rules))
    expect(await run(ASKED)).toMatchObject({ status: "merged", changed: true, errors: {} })
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })

  test("when the request cannot be read any more: GitHub may still be merging", async () => {
    const installed = use(
      stackedRules(...openReads(), mergePutRule(3), mergePollFailureRule(3, "Bad Gateway (HTTP 502)")),
    )
    const result = await run(ASKED)
    expect(result.status).toBe("pending")
    expect(result.errors.poll).toContain("502")
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })

  test("when the budget is spent the request is still followed, and stays pending", async () => {
    const installed = use(stackedRules(...openReads(), mergePutRule(3), mergePollRule(3, pendingReply())))
    const outcome = await mergeAsOne(landing(), { cwd: process.cwd() }, { ...FAST, totalMs: 0 })
    expect(outcome).toMatchObject({ status: "pending", uuid: "uuid-1", sent: true })
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })

  test("after a cancellation, which leaves the layers for the next call", async () => {
    const installed = use(stackedRules({ ...baseRule(3), delayMs: 1500 }, ...openReads()))
    const controller = new AbortController()
    const merge = mergeAsOne(landing(), { cwd: process.cwd(), signal: controller.signal }, FAST)
    // Not `expect(merge).rejects`, which waits for the promise before the lines after it run.
    const thrown = merge.then(
      () => undefined,
      (error: unknown) => error,
    )
    while (!writes(installed).includes("PATCH pulls/3")) await sleep(20)
    controller.abort()
    expect(await thrown).toMatchObject({ name: "AbortError" })
    expect(writes(installed)).toEqual(LANDING_WRITES.slice(0, 2))
  })
})
