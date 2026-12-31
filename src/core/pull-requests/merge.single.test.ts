import { describe, expect, test } from "bun:test"
import {
  basedOnRule,
  branchDeleteRule,
  branchDeletes,
  branchRule,
  defaultBranchRule,
  headSha,
  mergePutRule,
  mergeReply,
  mergeSha,
  mergeStateOf,
  mergeStateRule,
  mergingRules,
  openPullsRule,
  pullCommitsRule,
  rawOpenPull,
} from "../../testing/merge-fixtures"
import { headRef } from "../../testing/stack-fixtures"
import { sent } from "../../testing/write-fixtures"
import { writeHarness } from "../../testing/write-harness"
import { prMerge } from "./merge"
import { landingMessage, landingNotes, readLanded } from "./merge-single"
import {
  ASKED,
  FAST,
  LANDING_WRITES,
  LAYERS,
  LISTED,
  PUT_MERGED,
  TAKEN_APART,
  flat,
  landed,
  landing,
  landingReads,
  reads,
  stacked,
  stackedRules,
  writes,
  writtenBodies,
} from "./merge.single.fixtures"

const { use, run } = writeHarness(prMerge)

const merged = LAYERS.map((number) => ({ number, state: "merged", merge_commit: mergeSha(number) }))
const commit = { merge_method: "merge", sha: headSha(3) }

describe("a stack merged with a merge commit", () => {
  test("is taken apart, moved onto the trunk from the top down and merged by its top layer alone", async () => {
    const installed = use(stackedRules(...landingReads(), PUT_MERGED))
    expect(await run(ASKED)).toEqual({
      repo: "octo/hello",
      pr: 3,
      method: "merge",
      status: "merged",
      merged,
      request: null,
      branches: [],
      changed: true,
      next: null,
      notes: [TAKEN_APART],
      foreign: false,
      errors: {},
    })
    expect(writes(installed)).toEqual(LANDING_WRITES)
    expect(writtenBodies(installed)).toEqual([
      null,
      { base: "main" },
      { base: "main" },
      { ...commit, commit_message: LISTED },
    ])
  })

  test("takes the subject and the body given for its one commit", async () => {
    const installed = use(stackedRules(...landingReads(), PUT_MERGED))
    await run({ ...ASKED, subject: "All three", body: "In one." })
    expect(writtenBodies(installed).at(-1)).toEqual({
      ...commit,
      commit_title: "All three",
      commit_message: "In one.",
    })
  })

  test("that was taken apart before is finished: only the layer still elsewhere is moved", async () => {
    const installed = use(
      stackedRules(
        openPullsRule([rawOpenPull(3), rawOpenPull(2, headRef(1)), rawOpenPull(1)]),
        pullCommitsRule(3, LAYERS.map(headSha)),
        ...reads(3, flat, flat, landed(3)),
        ...reads(2, { baseRefName: headRef(1) }, flat, landed(2)),
        ...reads(1, flat, flat, landed(1)),
        PUT_MERGED,
      ),
    )
    expect(await run(ASKED)).toMatchObject({ status: "merged", merged, notes: [] })
    expect(writes(installed)).toEqual(["PATCH pulls/2", "PUT pulls/3/merge-async"])
    expect(writtenBodies(installed).at(-1)).toEqual({ ...commit, commit_message: LISTED })
  })

  test("deletes the head branch of every layer with delete_branch", async () => {
    const installed = use(
      stackedRules(
        ...landingReads(),
        PUT_MERGED,
        defaultBranchRule(),
        basedOnRule(),
        ...LAYERS.map((number) => branchRule(headRef(number), headSha(number))),
        ...LAYERS.map((number) => branchDeleteRule(headRef(number))),
      ),
    )
    const result = await run({ ...ASKED, delete_branch: true })
    expect(result.branches.map((branch) => branch.result)).toEqual(["deleted", "deleted", "deleted"])
    expect(branchDeletes(installed)).toEqual(
      LAYERS.map((number) => `repos/octo/hello/git/refs/heads/${headRef(number)}`),
    )
  })

  test("stays taken apart while GitHub is still merging", async () => {
    const installed = use(
      stackedRules(
        ...LAYERS.flatMap((number) => reads(number, stacked(number), flat)),
        mergePutRule(3, mergeReply("pending")),
      ),
    )
    expect(await run(ASKED)).toMatchObject({
      status: "pending",
      changed: true,
      notes: [TAKEN_APART, "GitHub is still merging; github_pr_read view shows when it lands."],
    })
    expect(writes(installed)).toEqual(LANDING_WRITES)
  })
})

describe("what GitHub merges itself", () => {
  test("a squash of the same stack is one request, and the stack is left as it is", async () => {
    const installed = use(
      stackedRules(...LAYERS.flatMap((number) => reads(number, stacked(number), landed(number))), PUT_MERGED),
    )
    expect(await run({ ...ASKED, method: "squash" })).toMatchObject({ status: "merged", notes: [] })
    expect(writes(installed)).toEqual(["PUT pulls/3/merge-async"])
    expect(sent(installed).some((args) => args.some((arg) => arg.includes("/compare/")))).toBe(false)
  })

  test.each([
    ["a merge commit without with_lower_layers", { pr: "7", method: "merge" }],
    ["a squash with with_lower_layers", { pr: "7", method: "squash", with_lower_layers: true }],
  ])("a pull request in no stack, %s, makes no call to look for layers", async (_name, args) => {
    const installed = use(stackedRules(...mergingRules(7), mergePutRule(7, mergeReply("merged"))))
    expect(await run(args)).toMatchObject({ status: "merged", notes: [] })
    // The repository, the merge state, the methods, the merge and the read back.
    expect(sent(installed)).toHaveLength(5)
  })
})

describe("the read back", () => {
  const ctx = { cwd: process.cwd() }
  const single = { trunk: "main", stack: null }

  test("waits for GitHub to mark the layers below merged", async () => {
    use([...reads(1, landed(1)), ...reads(2, flat, landed(2)), ...reads(3, landed(3))])
    const after = await readLanded(landing().layers, landing().repo, ctx, FAST)
    expect(after.map((layer) => layer.state)).toEqual(["merged", "merged", "merged"])
    expect(landingNotes(single, after, "merged")).toEqual([])
  })

  test("that GitHub does not catch up with names the layers it has not marked", async () => {
    use([mergeStateRule(1, flat), mergeStateRule(2, flat), mergeStateRule(3, landed(3))])
    const after = await readLanded(landing().layers, landing().repo, ctx, { ...FAST, settleMs: 100 })
    expect(after.map((layer) => layer.state)).toEqual(["open", "open", "merged"])
    expect(landingNotes(single, after, "merged")).toEqual([
      "GitHub has not marked #1, #2 merged yet; their commits are on main.",
    ])
    expect(landingNotes(single, after, "pending")).toEqual([])
  })
})

describe("landingMessage", () => {
  test("lists the layers bottom to top, each title on one line", () => {
    const layers = [mergeStateOf(1, "main", { title: "  First\r\n  part " }), mergeStateOf(2)]
    expect(landingMessage(layers)).toBe("- #1 First part\n- #2 Pull request 2")
  })
})
