import { flattenedLayersBelow } from "../github/flattened-layers"
import { readMergeState, type MergeMethod, type MergeState } from "../github/pull-requests"
import { readStack, type Stack } from "../github/stacks"
import type { RepoName } from "../refs"
import type { ToolContext } from "../tool"
import { invalid } from "../write-support"

/** What a merge takes along from below a pull request, and what GitHub could not merge. */

/** What a merge takes along from below the pull request, bottom to top, and how it lands. */
export type StackPlan = {
  lower: MergeState[]
  /** Set when the layers land as one merge commit: the branch they merge into, and the stack to take apart (`null` when it was taken apart before). */
  single: { trunk: string; stack: number | null } | null
}

type PlanOptions = { withLower: boolean; method: MergeMethod }

/** A merge of the named pull request and nothing below it. */
const ALONE: StackPlan = { lower: [], single: null }

export const numbersOf = (numbers: readonly number[]): string => numbers.map((number) => `#${number}`).join(", ")

export const layerNumbers = (layers: readonly MergeState[]): number[] => layers.map((layer) => layer.number)

/** How a message names a pull request of a merge whose named one is `top`. */
export const layerLabel = (repo: RepoName, number: number, top: number): string =>
  number === top ? `${repo.full}#${number}` : `${repo.full}#${number} (a layer below #${top})`

/** The merge state of each pull request, in the order given. */
export const readLayers = (numbers: readonly number[], repo: RepoName, ctx: ToolContext): Promise<MergeState[]> =>
  Promise.all(numbers.map((number) => readMergeState({ repo, number }, ctx)))

/** Refuses a pull request GitHub could not merge for a reason that is no rule of the repository: closed, a draft, conflicts. */
export function refuseUnmergeable(pull: MergeState, label: string): void {
  if (pull.state === "closed") throw invalid(`${label} is closed; reopen it with github_pr_reopen first.`)
  if (pull.draft) throw invalid(`${label} is a draft; mark it ready with github_pr_ready first.`)
  if (pull.mergeable === "conflicting" || pull.merge_state === "dirty") {
    throw invalid(`${label} has conflicts with ${pull.base}; resolve them first.`)
  }
}

/** The layers of `numbers` that have not merged, read for their merge state; one that could not merge is refused. */
async function takenLayers(
  numbers: readonly number[],
  pull: MergeState,
  repo: RepoName,
  ctx: ToolContext,
): Promise<MergeState[]> {
  const taken = (await readLayers(numbers, repo, ctx)).filter((state) => state.state !== "merged")
  for (const state of taken) refuseUnmergeable(state, layerLabel(repo, state.number, pull.number))
  return taken
}

/** Refuses a merge commit for part of a stack: taking the stack apart would take the layers above out of it too. */
function refuseLayersAbove(stack: Stack, position: number, label: string, lowest: number): void {
  const above = stack.layers
    .filter((layer) => layer.position > position && layer.state === "open")
    .map((layer) => layer.number)
  if (above.length === 0) return
  throw invalid(
    `${label} is layer ${position} of stack #${stack.number}, with open layers above it: ${numbersOf(above)}. A merge commit takes in a whole stack: merge #${above.at(-1)}, its top layer, or merge #${lowest} alone.`,
  )
}

async function stackedPlan(
  pull: MergeState,
  place: NonNullable<MergeState["stack"]>,
  repo: RepoName,
  { withLower, method }: PlanOptions,
  ctx: ToolContext,
): Promise<StackPlan> {
  if (place.position <= 1) return ALONE
  const stack = await readStack(repo, place.number, ctx)
  const below = stack.layers.filter((layer) => layer.position < place.position && layer.state !== "merged")
  const open = below.filter((layer) => layer.state === "open").map((layer) => layer.number)
  // A merge commit would carry in the commits of a closed layer, so that one is read too, and refused.
  const taken = method === "merge" ? below.map((layer) => layer.number) : open
  if (taken.length === 0) return ALONE
  const label = `${repo.full}#${pull.number}`
  if (!withLower && open.length > 0) {
    throw invalid(
      `${label} is layer ${place.position} of stack #${place.number}; merging it also merges the open layers below it: ${numbersOf(open)}. Pass with_lower_layers: true to merge them together, or merge #${open[0]} first.`,
    )
  }
  if (method === "merge" && open.length > 0) refuseLayersAbove(stack, place.position, label, open[0]!)
  const lower = await takenLayers(taken, pull, repo, ctx)
  const single = method === "merge" && lower.length > 0 ? { trunk: stack.base, stack: place.number } : null
  return { lower, single }
}

/**
 * The open layers below `pull`, which merging it takes along, read for their
 * merge state, and whether they land as one merge commit. A layer of a native
 * stack needs `withLower` when open layers are below it. A pull request in no
 * stack is searched for layers only with `withLower` and a merge commit, which
 * is how a call finishes a stack that was taken apart before.
 */
export async function planStack(
  pull: MergeState,
  repo: RepoName,
  options: PlanOptions,
  ctx: ToolContext,
): Promise<StackPlan> {
  if (pull.stack) return stackedPlan(pull, pull.stack, repo, options, ctx)
  if (!options.withLower || options.method !== "merge") return ALONE
  const lower = await takenLayers(await flattenedLayersBelow(pull, repo, ctx), pull, repo, ctx)
  return lower.length > 0 ? { lower, single: { trunk: pull.base, stack: null } } : ALONE
}
