import { readMergeState, type MergeState } from "../github/pull-requests"
import { readStack } from "../github/stacks"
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

/**
 * The open layers below `pull` in its stack, which merging it takes along, read
 * for their merge state. None when it is in no stack or is the bottom one.
 * Merging them needs `withLower`; one that is a draft or in conflict is refused.
 */
export async function lowerLayers(
  pull: MergeState,
  repo: RepoName,
  withLower: boolean,
  ctx: ToolContext,
): Promise<MergeState[]> {
  const place = pull.stack
  if (!place || place.position <= 1) return []
  const stack = await readStack(repo, place.number, ctx)
  const open = stack.layers
    .filter((layer) => layer.position < place.position && layer.state === "open")
    .map((layer) => layer.number)
  if (open.length === 0) return []
  const label = `${repo.full}#${pull.number}`
  if (!withLower) {
    throw invalid(
      `${label} is layer ${place.position} of stack #${place.number}; merging it also merges the open layers below it: ${numbersOf(open)}. Pass with_lower_layers: true to merge them together, or merge #${open[0]} first.`,
    )
  }
  return takenLayers(open, pull, repo, ctx)
}
