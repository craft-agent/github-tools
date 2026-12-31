import type { FakeGh, GhRule } from "../../testing/fake-gh"
import {
  ALL_METHODS,
  baseRule,
  compareRule,
  headSha,
  mergePutRule,
  mergeReply,
  mergeStateOf,
  mergeStateRule,
  mergedState,
  methodsRule,
  stackedAt,
} from "../../testing/merge-fixtures"
import { STACK_BASE, createRule, headRef, rawFullStack, stackRule, unstackRule } from "../../testing/stack-fixtures"
import { repositoryRule, sent } from "../../testing/write-fixtures"
import type { SingleMerge, SingleTiming } from "./merge-single"

/** Stack #1 of pull requests 1, 2 and 3, bottom to top, merged with a merge commit; what GitHub answers and what was written. */

type Extra = Record<string, unknown>

export const LAYERS = [1, 2, 3]
export const TAKEN_APART = "Stack #1 was taken apart so that its layers merge as one commit."
export const LISTED = "- #1 Pull request 1\n- #2 Pull request 2\n- #3 Pull request 3"
export const PUT_BACK = "Nothing was merged, and the layers are back in a stack, now #9."
export const BY_HAND = "set the bases with github_pr_edit and join #1, #2, #3 with github_stack_link"

/** The arguments of the call that merges the stack by its top layer. */
export const ASKED = { pr: "3", method: "merge", with_lower_layers: true }

/** The merge of the top layer, answered as merged. */
export const PUT_MERGED = mergePutRule(3, mergeReply("merged"))

/** Waits short enough for a test. */
export const FAST: SingleTiming = { intervalMs: 20, settleMs: 1000, totalMs: 2000, followMs: 100, recheckMs: 1000 }

const baseOf = (number: number): string => (number === 1 ? STACK_BASE : headRef(number - 1))

/** The merge state of a layer while it is stacked: based on the branch of the layer below. */
export const stacked = (number: number): Extra => ({ ...stackedAt(1, number), baseRefName: baseOf(number) })

/** The merge state of a layer that is out of the stack and still on its old base. */
export const unstacked = (number: number): Extra => ({ baseRefName: baseOf(number) })

/** Reads that show every layer stacked, however often they are asked. */
export const stackedReads = (): GhRule[] => LAYERS.map((number) => mergeStateRule(number, stacked(number)))

/** The merge state of a layer that is out of the stack and on the trunk. */
export const flat: Extra = { baseRefName: STACK_BASE }

export const landed = (number: number): Extra => ({ ...flat, ...mergedState(number) })

/** The reads of one layer answered in turn, the last answer for every later one. */
export const reads = (number: number, ...states: Extra[]): GhRule[] =>
  states.map((state, index) => mergeStateRule(number, state, index === states.length - 1 ? undefined : 1))

/** The reads of a call that does not see the stack land: stacked at first, then open on the trunk. */
export const openReads = (): GhRule[] => LAYERS.flatMap((number) => reads(number, stacked(number), flat))

/** The reads of a call that lands the stack: stacked at first, then on the trunk, then merged. */
export const landingReads = (): GhRule[] =>
  LAYERS.flatMap((number) => reads(number, stacked(number), flat, landed(number)))

/** Every reply but the merge state reads and the merge itself; `rules` come first, to change one. */
export const stackedRules = (...rules: GhRule[]): GhRule[] => [
  ...rules,
  repositoryRule(),
  methodsRule(...ALL_METHODS),
  stackRule(1, rawFullStack(1, LAYERS)),
  unstackRule(1),
  baseRule(2),
  baseRule(3),
  createRule(rawFullStack(9, LAYERS)),
  compareRule(headSha(1), headSha(3), 0),
  compareRule(headSha(2), headSha(3), 0),
]

/** The call of `mergeAsOne` the tool would make for the stack. */
export const landing = (extra: Partial<SingleMerge> = {}): SingleMerge => ({
  repo: { owner: "octo", name: "hello", full: "octo/hello" },
  layers: LAYERS.map((number) => mergeStateOf(number, baseOf(number))),
  single: { trunk: STACK_BASE, stack: 1 },
  body: { merge_method: "merge", sha: headSha(3) },
  ...extra,
})

const writing = (args: string[]): boolean => args[1] === "-X"

/** The calls that wrote, each as its method and its path inside the repository. */
export const writes = (installed: FakeGh): string[] =>
  sent(installed)
    .filter(writing)
    .map((args) => `${args[2]} ${args.find((arg) => arg.startsWith("repos/"))!.replace("repos/octo/hello/", "")}`)

/** What each call that wrote sent; `null` for one that sent nothing. */
export function writtenBodies(installed: FakeGh): unknown[] {
  const stdins = installed.stdins()
  return installed.calls().flatMap((args, index) => {
    if (!writing(args)) return []
    return [stdins[index] ? JSON.parse(stdins[index]!) : null]
  })
}

/** The writes of a call that lands the stack. */
export const LANDING_WRITES = ["POST stacks/1/unstack", "PATCH pulls/3", "PATCH pulls/2", "PUT pulls/3/merge-async"]

/** The writes that take the stack apart and put it back, around the merge request when one was sent. */
export const undoneWrites = (...merge: string[]): string[] => [
  "POST stacks/1/unstack",
  "PATCH pulls/3",
  "PATCH pulls/2",
  ...merge,
  "PATCH pulls/2",
  "PATCH pulls/3",
  "POST stacks",
]
