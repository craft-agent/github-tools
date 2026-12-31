import { isAbortError } from "../errors"
import { setPullRequestBase, type MergeState } from "../github/pull-requests"
import { createStack } from "../github/stacks"
import type { RepoName } from "../refs"
import type { ToolContext } from "../tool"
import { layerNumbers, numbersOf, readLayers, type StackPlan } from "./merge-stack"

/**
 * Putting back what a landing took apart when it did not merge. What GitHub
 * shows decides what is written, since an answer can be lost and someone else
 * can change the layers meanwhile.
 */

/** What a call that lands a stack as one sets out to change: its layers as they were, bottom to top, the stack and the trunk. */
export type Landing = { repo: RepoName; layers: readonly MergeState[]; single: NonNullable<StackPlan["single"]> }

/** The writes of the call that GitHub answered as done; a read right after one may still show what was before. */
export type Written = { unstacked: boolean; moved: Set<number> }

const LEFT_ALONE =
  "The layers changed meanwhile, so they were left as they are; read them with github_pr_read view before going on."

/** Whether a layer reads as only someone else could have left it: the call itself leaves it open, on its old base or the trunk. */
function changedByOthers(now: MergeState, was: MergeState, { trunk, stack }: Landing["single"]): boolean {
  if (now.state !== "open") return true
  if (now.base !== was.base && now.base !== trunk) return true
  return now.stack !== null && now.stack.number !== stack
}

function leftAlone(now: readonly MergeState[]): string {
  const merged = layerNumbers(now.filter((layer) => layer.state === "merged"))
  return merged.length > 0 ? `${LEFT_ALONE} ${numbersOf(merged)} merged.` : LEFT_ALONE
}

/** Puts back the bases and then the stack, which GitHub numbers anew, and says how that went. */
export async function putBack({ repo, layers, single }: Landing, written: Written, ctx: ToolContext): Promise<string> {
  const numbers = layerNumbers(layers)
  const byHand = `set the bases with github_pr_edit and join ${numbersOf(numbers)} with github_stack_link`
  const unstacked = `Nothing was merged. The layers are in no stack: ${byHand} to put it back.`
  try {
    const now = await readLayers(numbers, repo, ctx)
    if (now.some((layer, index) => changedByOthers(layer, layers[index]!, single))) return leftAlone(now)
    const stillStacked = single.stack !== null && now.every((layer) => layer.stack?.number === single.stack)
    if (stillStacked && !written.unstacked) return "Nothing was merged, and the stack is as it was."
    for (const [index, was] of layers.entries()) {
      const moved = now[index]!.base === single.trunk || written.moved.has(was.number)
      if (was.base !== single.trunk && moved) await setPullRequestBase({ repo, number: was.number }, was.base, ctx)
    }
    if (single.stack === null) return unstacked
    const stack = await createStack(repo, numbers, ctx)
    return `Nothing was merged, and the layers are back in a stack, now #${stack.number}.`
  } catch (error) {
    if (isAbortError(error)) throw error
    if (single.stack === null) return unstacked
    const reason = (error instanceof Error ? error.message : String(error)).replace(/\.$/, "")
    return `Nothing was merged, but the stack could not be put back (${reason}): ${byHand}.`
  }
}
