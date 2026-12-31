import { holdsCommit } from "../github/branches"
import { flattenedLayersBelow } from "../github/flattened-layers"
import { readMergeState, type MergeMethod, type MergeState } from "../github/pull-requests"
import { readStack, type Stack } from "../github/stacks"
import type { RepoName } from "../refs"
import type { CallFact, ToolContext } from "../tool"
import { invalid } from "../write-support"

/** What a merge takes along from below a pull request, and what GitHub could not merge. */

/** The open layers above a pull request, bottom to top, with the heads the stack lists for them. */
export type Above = { trunk: string; stack: number; layers: { number: number; head_sha: string }[] }

/** What a merge takes along from below the pull request, bottom to top, and how it lands. */
export type StackPlan = {
  lower: MergeState[]
  /** Set when the layers land as one merge commit: the branch they merge into, and the stack to take apart (`null` when it was taken apart before). */
  single: { trunk: string; stack: number | null } | null
  /** Set when the stack lands layer by layer and open layers are left above this one. */
  above: Above | null
}

type PlanOptions = { withLower: boolean; method: MergeMethod; perLayer: boolean }

/** A merge of the named pull request and nothing below it. */
const ALONE: StackPlan = { lower: [], single: null, above: null }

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

/** The open layers of a stack above `position`; `null` when there is none. */
export function layersAbove(stack: Stack, position: number): Above | null {
  const layers = stack.layers
    .filter((layer) => layer.position > position && layer.state === "open")
    .map(({ number, head_sha }) => ({ number, head_sha }))
  return layers.length > 0 ? { trunk: stack.base, stack: stack.number, layers } : null
}

/** Refuses a layer GitHub has not rebased onto the merge below it: merging its old branch would cross the histories. */
async function refuseUnrebased(
  pull: MergeState,
  stack: Stack,
  position: number,
  repo: RepoName,
  ctx: ToolContext,
): Promise<void> {
  const landed = stack.layers.filter((layer) => layer.position < position && layer.state === "merged").at(-1)
  if (!landed) return
  const { merge_commit } = await readMergeState({ repo, number: landed.number }, ctx)
  if (!merge_commit || (await holdsCommit(repo, merge_commit, pull.head_sha, ctx))) return
  throw invalid(
    `${repo.full}#${pull.number} is not rebased onto the merge of #${landed.number} yet; GitHub does that a few seconds after a merge. Read it with github_pr_read view, and rebase and push it if it stays so.`,
  )
}

/** Refuses a merge commit for part of a stack: taking the stack apart would take the layers above out of it too. */
function refuseLayersAbove(stack: Stack, position: number, label: string, lowest: number): void {
  const above = layersAbove(stack, position)?.layers.map((layer) => layer.number)
  if (!above) return
  throw invalid(
    `${label} is layer ${position} of stack #${stack.number}, with open layers above it: ${numbersOf(above)}. A merge commit takes in a whole stack: merge #${above.at(-1)}, its top layer, or go layer by layer from #${lowest} with stack_commits: "per_layer".`,
  )
}

async function stackedPlan(
  pull: MergeState,
  place: NonNullable<MergeState["stack"]>,
  repo: RepoName,
  { withLower, method, perLayer }: PlanOptions,
  ctx: ToolContext,
): Promise<StackPlan> {
  if (place.position <= 1 && !perLayer) return ALONE
  const stack = await readStack(repo, place.number, ctx)
  const below = stack.layers.filter((layer) => layer.position < place.position && layer.state !== "merged")
  const open = below.filter((layer) => layer.state === "open").map((layer) => layer.number)
  // A merge commit would carry in the commits of a closed layer, so that one is read too, and refused.
  const taken = method === "merge" ? below.map((layer) => layer.number) : open
  if (taken.length === 0 && method !== "merge") return ALONE
  const label = `${repo.full}#${pull.number}`
  if (perLayer && open.length > 0) {
    throw invalid(
      `${label} is layer ${place.position} of stack #${place.number}; with stack_commits per_layer each call merges one layer, from the bottom: merge #${open[0]} first.`,
    )
  }
  if (!withLower && open.length > 0) {
    throw invalid(
      `${label} is layer ${place.position} of stack #${place.number}; merging it also merges the open layers below it: ${numbersOf(open)}. Pass with_lower_layers: true to merge them together, or merge #${open[0]} first.`,
    )
  }
  if (method === "merge" && open.length > 0) refuseLayersAbove(stack, place.position, label, open[0]!)
  const lower = await takenLayers(taken, pull, repo, ctx)
  if (method === "merge") await refuseUnrebased(pull, stack, place.position, repo, ctx)
  if (perLayer) return { lower, single: null, above: layersAbove(stack, place.position) }
  const single = method === "merge" && lower.length > 0 ? { trunk: stack.base, stack: place.number } : null
  return { lower, single, above: null }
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
  return lower.length > 0 ? { lower, single: { trunk: pull.base, stack: null }, above: null } : ALONE
}

/** The facts that say how a stack lands and, layer by layer, what stays. */
export function stackFacts({ single, above }: StackPlan): CallFact[] {
  if (single) {
    const text =
      single.stack === null ? "Merges into {base} as one commit" : "Taken apart to merge into {base} as one commit"
    return [{ label: "Stack", value: { text, values: { base: single.trunk } } }]
  }
  if (!above) return []
  const text = "One merge commit per layer; the rest are rebased onto {base}"
  return [
    { label: "Stack", value: { text, values: { base: above.trunk } } },
    { label: "Stays", value: above.layers.map((layer) => `#${layer.number}`).join(" ") },
  ]
}

/** What a prompt pins of the stack: its number and the branch it lands on; nothing for a merge of one pull request. */
export function stackPin({ single, above }: StackPlan): { stack?: string } {
  const landing = single ?? above
  if (!landing) return {}
  return { stack: `${landing.stack === null ? "none" : `#${landing.stack}`} onto ${landing.trunk}` }
}
