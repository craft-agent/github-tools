import { describe, expect, test } from "bun:test"
import type { GhRule } from "../../testing/fake-gh"
import { failure } from "../../testing/issue-fixtures"
import {
  headSha,
  mergePutFailureRule,
  mergePutRule,
  mergeReply,
  mergeStateRule,
  openPullsRule,
  pullCommitsRule,
  rawOpenPull,
} from "../../testing/merge-fixtures"
import { headRef, stackFailureRule } from "../../testing/stack-fixtures"
import { writeHarness } from "../../testing/write-harness"
import { shortSha } from "../refs"
import { prMerge } from "./merge"
import {
  ASKED,
  LANDING_WRITES,
  LAYERS,
  flat,
  landed,
  landingReads,
  openReads,
  reads,
  stacked,
  stackedRules,
  writes,
} from "./merge.single.fixtures"

const { use, run } = writeHarness(prMerge)

const CONFLICT = mergePutFailureRule(3, "Conflict (HTTP 409)")
const BAD_GATEWAY = mergePutFailureRule(3, "Bad Gateway (HTTP 502)")
const LEFT_APART =
  "It may still be merging, so its layers stay on main without their stack: read #3 with github_pr_read view, and if it has not merged, call again with with_lower_layers."

/** The reads of the top layer of a call whose every read after the merge request fails with `status`. */
const unreadableTop = (status: string): GhRule[] => [
  mergeStateRule(3, stacked(3), 1),
  mergeStateRule(3, flat, 1),
  stackFailureRule("mergeCommit\\{oid\\}[\\s\\S]*-F n=3$", status),
]

describe("a merge that may still be running is not undone", () => {
  test.each<[string, GhRule, string, string]>([
    ["another merge of it running", CONFLICT, "stale", "Another merge of octo/hello#3 is already running"],
    ["a server error", BAD_GATEWAY, "upstream_error", "Bad Gateway (HTTP 502)"],
    ["a reply the tool does not know", mergePutRule(3, mergeReply("sideways")), "upstream_error", "sideways"],
    ["a request cut short", { ...mergePutRule(3), killSelf: "SIGTERM" }, "upstream_error", "gh was stopped"],
  ])("after %s", async (_name, put, code, text) => {
    const installed = use(stackedRules(...openReads(), put))
    const error = await failure(run(ASKED))
    expect<string>(error.code).toBe(code)
    expect(error.message).toContain(text)
    expect(error.message).toEndWith(` ${LEFT_APART}`)
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })

  test("after a conflict that reads a newer head: the pending merge may still land", async () => {
    const newer = { ...flat, headRefOid: "c".repeat(40) }
    const installed = use(stackedRules(...reads(3, stacked(3), flat, newer), ...openReads(), CONFLICT))
    const error = await failure(run(ASKED))
    expect([error.code, error.message]).toEqual([
      "stale",
      `octo/hello#3 is at ${shortSha(newer.headRefOid)}, not ${shortSha(headSha(3))}: new commits arrived since it was read. ${LEFT_APART}`,
    ])
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })

  test.each([
    ["a server error", BAD_GATEWAY, "Server Error (HTTP 500)", "upstream_error"],
    ["a conflict", CONFLICT, "Forbidden (HTTP 403)", "forbidden"],
  ])("after %s with a top layer that cannot be read", async (_name, put, status, code) => {
    const installed = use(stackedRules(...unreadableTop(status), ...openReads(), put))
    const error = await failure(run(ASKED))
    expect<string>(error.code).toBe(code)
    expect(error.message).toEndWith(` ${LEFT_APART}`)
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })
})

describe("a top layer another request merged", () => {
  /** The rules of a call that finds the stack taken apart, the middle layer reading as `middle` at first. */
  const takenApart = (middle: Record<string, unknown>): GhRule[] => [
    openPullsRule([rawOpenPull(3), rawOpenPull(2), rawOpenPull(1)]),
    pullCommitsRule(3, LAYERS.map(headSha)),
    ...reads(3, flat, flat, landed(3)),
    ...reads(2, middle, flat, landed(2)),
    ...reads(1, flat, flat, landed(1)),
  ]

  test.each([
    ["took the stack apart", landingReads(), LANDING_WRITES, true],
    ["moved a base", takenApart({ baseRefName: headRef(1) }), ["PATCH pulls/2", "PUT pulls/3/merge-async"], true],
    ["wrote nothing but the refused request", takenApart(flat), ["PUT pulls/3/merge-async"], false],
  ])("counts as changed only by a call that %s", async (_name, rules, written, changed) => {
    const installed = use(stackedRules(...rules, CONFLICT))
    expect(await run(ASKED)).toMatchObject({ status: "merged", changed })
    expect(writes(installed)).toEqual(written)
  })
})
