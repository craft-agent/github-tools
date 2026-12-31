import { describe, expect, test } from "bun:test"
import type { GhRule } from "../../testing/fake-gh"
import { failure } from "../../testing/issue-fixtures"
import {
  ALL_METHODS,
  basedOnRule,
  branchDeleteRule,
  branchRule,
  compareFailureRule,
  compareRule,
  defaultBranchRule,
  headSha,
  mergePutRule,
  mergePuts,
  mergeReply,
  mergeSha,
  mergeStateRule,
  mergedState,
  mergingRules,
  methodsRule,
  stackedAt,
} from "../../testing/merge-fixtures"
import { headRef, rawFullStack, stackFailureRule, stackRule } from "../../testing/stack-fixtures"
import { repositoryRule, sent } from "../../testing/write-fixtures"
import { writeHarness } from "../../testing/write-harness"
import { StepErrors } from "../tool"
import { prMerge } from "./merge"
import { waitForNext, type Landed, type RebaseTiming } from "./merge-layers"
import type { Above } from "./merge-stack"
import { reads, writes } from "./merge.single.fixtures"

const { use, run } = writeHarness(prMerge)

/** Stack #1 of pull requests 1, 2 and 3, bottom to top, merged one layer a call. */
const LAYERS = [1, 2, 3]
const PER_LAYER = { method: "merge", stack_commits: "per_layer" }
const REBASED = "c".repeat(40)
const NOT_YET = "GitHub has not rebased #2 onto main yet; read it with github_pr_read view before merging it."

const landedPull = { merged_at: "2026-11-02T00:00:00Z", state: "closed" }

/** The stack as GitHub lists it, the pull requests of `merged` merged. */
const listed = (...merged: number[]): GhRule =>
  stackRule(
    1,
    rawFullStack(
      1,
      LAYERS,
      Object.fromEntries(
        LAYERS.map((number) => [
          number,
          { head: { ref: headRef(number), sha: headSha(number) }, ...(merged.includes(number) ? landedPull : {}) },
        ]),
      ),
    ),
  )

const rules = (...first: GhRule[]): GhRule[] => [
  ...first,
  repositoryRule(),
  methodsRule(...ALL_METHODS),
  listed(),
  compareRule(mergeSha(1), REBASED, 0),
  compareRule(mergeSha(1), headSha(2), 1),
  mergePutRule(1, mergeReply("merged")),
]

/** The merge state of layer `number` while it is on the branch of the layer below. */
const onBelow = (number: number) => ({ ...stackedAt(1, number), baseRefName: headRef(number - 1) })
/** The same layer once GitHub moved it to the trunk, with its old head, and once it was rebased. */
const onTrunk = (number: number) => ({ ...stackedAt(1, number), baseRefName: "main" })
const rebased = (number: number) => ({ ...onTrunk(number), headRefOid: REBASED })

const bottom = (): GhRule[] => mergingRules(1, onTrunk(1), { ...onTrunk(1), ...mergedState(1) })

const layerReads = (installed: ReturnType<typeof use>, number: number) =>
  sent(installed).filter((args) => args.at(-1) === `n=${number}`)
const compares = (installed: ReturnType<typeof use>) =>
  sent(installed).filter((args) => args.some((arg) => arg.includes("/compare/")))

describe("a stack merged layer by layer", () => {
  test("merges the bottom alone and returns the next layer once it is rebased onto the merge", async () => {
    const installed = use(rules(...bottom(), ...reads(2, onTrunk(2), rebased(2))))
    expect(await run({ pr: "1", ...PER_LAYER })).toMatchObject({
      status: "merged",
      merged: [{ number: 1, state: "merged", merge_commit: mergeSha(1) }],
      next: { pr: 2, head_sha: REBASED, rebased: true },
      changed: true,
      notes: [],
      errors: {},
    })
    expect(writes(installed)).toEqual(["PUT pulls/1/merge-async"])
    expect(layerReads(installed, 2)).toHaveLength(2)
    expect(compares(installed)).toHaveLength(2)
  })

  test("makes no call to check a rebase for the bottom layer", async () => {
    const installed = use(rules(...bottom(), mergeStateRule(2, rebased(2))))
    await run({ pr: "1", ...PER_LAYER })
    const calls = sent(installed)
    const beforeMerge = calls.slice(
      0,
      calls.findIndex((args) => args.includes("PUT")),
    )
    expect(beforeMerge.filter((args) => args.some((arg) => arg.includes("/compare/")))).toEqual([])
    expect(beforeMerge.filter((args) => args.at(-1)!.startsWith("n="))).toHaveLength(1)
  })

  test.each([
    ["alone", "2", {}],
    ["with the layers below", "3", { with_lower_layers: true }],
  ])("the merge below has to be held without stack_commits too, merging a layer %s", async (_name, pr, args) => {
    const states = [mergeStateRule(1, mergedState(1)), mergeStateRule(2, onTrunk(2)), mergeStateRule(3, onBelow(3))]
    const installed = use(rules(listed(1), ...states, compareRule(mergeSha(1), headSha(3), 1)))
    const error = await failure(run({ pr, method: "merge", ...args }))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toStartWith(`octo/hello#${pr} is not rebased onto the merge of #1 yet`)
    expect(writes(installed)).toEqual([])
  })

  test("refuses a layer GitHub has not rebased onto the merge below it yet", async () => {
    const installed = use(rules(listed(1), mergeStateRule(1, mergedState(1)), mergeStateRule(2, onTrunk(2))))
    const error = await failure(run({ pr: "2", ...PER_LAYER }))
    expect([error.code, error.message]).toEqual([
      "invalid_argument",
      "octo/hello#2 is not rebased onto the merge of #1 yet; GitHub does that a few seconds after a merge. Read it with github_pr_read view, and rebase and push it if it stays so.",
    ])
    expect(writes(installed)).toEqual([])
  })

  test("is called again for the next layer at the head it was given", async () => {
    const installed = use(
      rules(
        listed(1),
        mergeStateRule(1, mergedState(1)),
        ...mergingRules(2, rebased(2), { ...rebased(2), ...mergedState(2) }),
        mergeStateRule(3, rebased(3)),
        compareRule(mergeSha(2), REBASED, 0),
        mergePutRule(2, mergeReply("merged")),
      ),
    )
    expect(await run({ pr: "2", ...PER_LAYER, head_sha: REBASED })).toMatchObject({
      status: "merged",
      next: { pr: 3, head_sha: REBASED, rebased: true },
    })
    expect(writes(installed)).toEqual(["PUT pulls/2/merge-async"])
    expect(mergePuts(installed).map((put) => put.body)).toEqual([{ merge_method: "merge", sha: REBASED }])
  })

  test("ends at the last layer with a plain merge and no next", async () => {
    const installed = use(
      rules(
        listed(1, 2),
        mergeStateRule(2, mergedState(2)),
        compareRule(mergeSha(2), headSha(3), 0),
        ...mergingRules(3, onTrunk(3), { ...onTrunk(3), ...mergedState(3) }),
        mergePutRule(3, mergeReply("merged")),
      ),
    )
    expect(await run({ pr: "3", ...PER_LAYER })).toMatchObject({ status: "merged", next: null, notes: [] })
    // The one compare is the check that this layer is rebased; there is no next to wait for.
    expect(compares(installed)).toHaveLength(1)
  })

  test("refuses a layer with open ones below it, naming the lowest", async () => {
    const installed = use(rules(mergeStateRule(3, onBelow(3))))
    const error = await failure(run({ pr: "3", ...PER_LAYER }))
    expect([error.code, error.message]).toEqual([
      "invalid_argument",
      "octo/hello#3 is layer 3 of stack #1; with stack_commits per_layer each call merges one layer, from the bottom: merge #1 first.",
    ])
    expect(writes(installed)).toEqual([])
  })

  test.each([
    ["per_layer with with_lower_layers", { ...PER_LAYER, with_lower_layers: true }, "leave with_lower_layers out"],
    ["per_layer with a squash", { method: "squash", stack_commits: "per_layer" }, "is for merge commits"],
    ["single with a rebase", { method: "rebase", stack_commits: "single" }, "is for merge commits"],
  ])("refuses %s before any call", async (_name, args, message) => {
    const installed = use(rules())
    const error = await failure(run({ pr: "1", ...args }))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain(message)
    expect(sent(installed)).toEqual([])
  })

  test("refuses it where the only method the repository allows is no merge commit", async () => {
    const installed = use(rules(methodsRule("squash"), ...bottom()))
    const error = await failure(run({ pr: "1", stack_commits: "per_layer" }))
    expect(error.message).toContain("is for merge commits")
    expect(writes(installed)).toEqual([])
  })

  test.each([
    ["enqueued", mergeReply("enqueued")],
    ["pending", mergeReply("pending")],
  ])("waits for nothing while the merge is %s", async (status, reply) => {
    const installed = use(rules(mergePutRule(1, reply), mergeStateRule(1, onTrunk(1))))
    expect(await run({ pr: "1", ...PER_LAYER })).toMatchObject({ status, next: null })
    expect(layerReads(installed, 2)).toEqual([])
  })

  test("still reports the merge when the next layer cannot be read", async () => {
    const unreadable = stackFailureRule("mergeCommit\\{oid\\}[\\s\\S]*-F n=2$", "Server Error (HTTP 500)")
    use(rules(...bottom(), unreadable))
    const result = await run({ pr: "1", ...PER_LAYER })
    expect(result).toMatchObject({
      status: "merged",
      next: { pr: 2, head_sha: headSha(2), rebased: false },
      notes: [NOT_YET],
    })
    expect(result.errors.next).toContain("Server Error (HTTP 500)")
  })

  test("deletes the merged branch only after the next layer has moved off it", async () => {
    const installed = use(
      rules(
        ...bottom(),
        ...reads(2, onTrunk(2), rebased(2)),
        defaultBranchRule(),
        basedOnRule(),
        branchRule(headRef(1), headSha(1)),
        branchDeleteRule(headRef(1)),
      ),
    )
    const result = await run({ pr: "1", ...PER_LAYER, delete_branch: true })
    expect(result.branches).toEqual([{ name: headRef(1), result: "deleted", reason: null }])
    const calls = sent(installed)
    const rebaseShown = calls.findIndex((args) => args.some((arg) => arg.endsWith(`...${REBASED}`)))
    expect(rebaseShown).toBeGreaterThan(-1)
    expect(calls.findIndex((args) => args[0] === "pr")).toBeGreaterThan(rebaseShown)
  })

  test("without the argument makes the calls it made before", async () => {
    const installed = use(rules(...bottom()))
    expect(await run({ pr: "1", method: "merge" })).toMatchObject({ status: "merged", next: null })
    // The repository, the merge state, the methods, the merge and the read back.
    expect(sent(installed)).toHaveLength(5)
  })
})

describe("a call that was cut off", () => {
  const done = (number: number) => mergeStateRule(number, { ...onTrunk(number), ...mergedState(number) })

  test("goes on from a layer that is merged already, by one look at the next", async () => {
    const installed = use(rules(listed(1), done(1), mergeStateRule(2, rebased(2))))
    expect(await run({ pr: "1", ...PER_LAYER })).toMatchObject({
      changed: false,
      next: { pr: 2, head_sha: REBASED, rebased: true },
      notes: [],
    })
    expect(writes(installed)).toEqual([])
  })

  test("is told when that next layer is not rebased", async () => {
    const installed = use(rules(listed(1), done(1), mergeStateRule(2, onBelow(2))))
    expect(await run({ pr: "1", ...PER_LAYER })).toMatchObject({
      next: { pr: 2, head_sha: headSha(2), rebased: false },
      notes: [NOT_YET],
    })
    expect(layerReads(installed, 2)).toHaveLength(1)
  })
})

describe("the wait for the next layer", () => {
  const ctx = { cwd: process.cwd() }
  const repo = { owner: "octo", name: "hello", full: "octo/hello" }
  const quick: RebaseTiming = { intervalMs: 20, waitMs: 300, floorMs: 300 }
  const above: Above = { trunk: "main", stack: 1, layers: [2, 3].map((n) => ({ number: n, head_sha: headSha(n) })) }
  const landed: Landed = { mergeCommit: mergeSha(1), deadline: 0 }
  const wait = (first: GhRule[], from: Landed = landed) => {
    const installed = use(first)
    return { installed, following: waitForNext(repo, above, from, ctx, new StepErrors(), quick) }
  }

  test("gives up at its end with rebased false and a note", async () => {
    const { installed, following } = wait([mergeStateRule(2, onBelow(2))])
    expect(await following).toEqual({ next: { pr: 2, head_sha: headSha(2), rebased: false }, notes: [NOT_YET] })
    expect(compares(installed)).toEqual([])
  })

  test("asks again about the same head, which GitHub may not have found yet", async () => {
    const installed = use([
      mergeStateRule(2, rebased(2)),
      { ...compareFailureRule(mergeSha(1), REBASED, "Not Found (HTTP 404)"), times: 1 },
      compareRule(mergeSha(1), REBASED, 0),
    ])
    // Long enough that the wait ends by the second answer, not by its time.
    const patient = { ...quick, waitMs: 10_000, floorMs: 10_000 }
    const following = await waitForNext(repo, above, landed, ctx, new StepErrors(), patient)
    expect(following).toEqual({ next: { pr: 2, head_sha: REBASED, rebased: true }, notes: [] })
    expect(compares(installed)).toHaveLength(2)
  })

  test("reads once and never says rebased when GitHub gave no merge commit", async () => {
    const { installed, following } = wait([mergeStateRule(2, rebased(2))], { mergeCommit: null, deadline: 0 })
    expect(await following).toEqual({ next: { pr: 2, head_sha: REBASED, rebased: false }, notes: [NOT_YET] })
    expect(layerReads(installed, 2)).toHaveLength(1)
    expect(compares(installed)).toEqual([])
  })

  test("turns to the next open layer when the lowest was merged meanwhile", async () => {
    const { following } = wait([
      mergeStateRule(2, mergedState(2)),
      mergeStateRule(3, rebased(3)),
      compareRule(mergeSha(1), REBASED, 0),
    ])
    expect((await following).next).toEqual({ pr: 3, head_sha: REBASED, rebased: true })
  })

  test("has no next when every layer above merged meanwhile", async () => {
    const { following } = wait([mergeStateRule(2, mergedState(2)), mergeStateRule(3, mergedState(3))])
    expect(await following).toEqual({ next: null, notes: [] })
  })
})
