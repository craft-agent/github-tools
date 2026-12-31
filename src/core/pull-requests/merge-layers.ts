import { z } from "zod"
import { holdsCommit } from "../github/branches"
import { readMergeState, type MergeMethod, type MergeState } from "../github/pull-requests"
import { readStack } from "../github/stacks"
import { pause } from "../poll"
import type { RepoName } from "../refs"
import type { StepErrors, ToolContext } from "../tool"
import { invalid } from "../write-support"
import { layersAbove, readLayers, type Above } from "./merge-stack"

/**
 * Landing a stack layer by layer: a call merges one pull request with a merge
 * commit of its own, then waits for GitHub to rebase the next layer onto it,
 * whose checks start anew and are the caller's to wait for.
 */

export const STACK_COMMITS = ["single", "per_layer"] as const
export type StackCommits = (typeof STACK_COMMITS)[number]

export const nextLayerSchema = z.object({
  pr: z.number().int(),
  head_sha: z.string(),
  rebased: z
    .boolean()
    .describe("Whether GitHub has rebased it onto this merge; when false, read it again before merging."),
})

export type NextLayer = z.output<typeof nextLayerSchema>

/** The layer to merge next, if there is one, and what to tell of it. */
export type Following = { next: NextLayer | null; notes: string[] }

export const NOTHING_FOLLOWS: Following = { next: null, notes: [] }

export type RebaseTiming = {
  /** How often the next layer is read while GitHub has not rebased it. */
  intervalMs: number
  /** The longest the wait lasts. */
  waitMs: number
  /** The least it lasts, however little is left of the merge's time. */
  floorMs: number
}

const DEFAULT_TIMING: RebaseTiming = { intervalMs: 1000, waitMs: 20_000, floorMs: 5000 }

const ONE_LOOK: RebaseTiming = { intervalMs: 0, waitMs: 0, floorMs: 0 }

/** What a wait for the next layer goes by. */
export type Landed = {
  /** The commit the merge made; `null` when GitHub has not said, and then nothing can show a rebase. */
  mergeCommit: string | null
  /** When the call's time for the merge is over. */
  deadline: number
}

/** Refuses `stack_commits` where it contradicts another argument. */
export function refuseStackCommits(
  choice: StackCommits | undefined,
  method: MergeMethod | undefined,
  withLower: boolean | undefined,
): void {
  if (choice !== undefined && method !== undefined && method !== "merge") {
    throw invalid("stack_commits is for merge commits; squash and rebase make commits for each layer already.")
  }
  if (choice === "per_layer" && withLower) {
    throw invalid("stack_commits per_layer merges one layer a call, so leave with_lower_layers out.")
  }
}

/**
 * The layer to merge next, once GitHub has rebased it onto the merge: it is
 * based on the trunk and its head holds the merge commit. `rebased` is false
 * when nothing showed that in time. A read that fails is listed under
 * `errors.next`, with what was known by then.
 */
export async function waitForNext(
  repo: RepoName,
  above: Above,
  { mergeCommit, deadline }: Landed,
  ctx: ToolContext,
  steps: StepErrors,
  timing: RebaseTiming = DEFAULT_TIMING,
): Promise<Following> {
  // Without the merge commit nothing can show a rebase, so one read is all there is to do.
  const wait = mergeCommit ? Math.min(timing.waitMs, Math.max(timing.floorMs, deadline - Date.now())) : 0
  const end = Date.now() + wait
  const lowest = above.layers[0]!
  let known: NextLayer = { pr: lowest.number, head_sha: lowest.head_sha, rebased: false }
  const found = await steps.record("next", async () => {
    for (;;) {
      let state = await readMergeState({ repo, number: known.pr }, ctx)
      if (state.state !== "open") {
        // Merged or closed meanwhile: one fresh read of the layers above says which is next.
        const numbers = above.layers.map(({ number }) => number)
        const open = (await readLayers(numbers, repo, ctx)).find((layer) => layer.state === "open")
        if (!open) return null
        state = open
      }
      known = { pr: state.number, head_sha: state.head_sha, rebased: false }
      // Asked anew each time: GitHub can answer "not found" for a commit it has only just made.
      if (mergeCommit && state.base === above.trunk && (await holdsCommit(repo, mergeCommit, state.head_sha, ctx))) {
        return { ...known, rebased: true }
      }
      const remaining = end - Date.now()
      if (remaining <= 0) return known
      await pause(Math.min(timing.intervalMs, remaining), ctx.signal)
    }
  })
  const next = found === undefined ? known : found
  if (!next || next.rebased) return { next, notes: [] }
  return {
    next,
    notes: [
      `GitHub has not rebased #${next.pr} onto ${above.trunk} yet; read it with github_pr_read view before merging it.`,
    ],
  }
}

/** The layer to merge next above a pull request that merged before this call, from one look, so a cut-off caller goes on. */
export async function nextAfter(
  pull: MergeState,
  repo: RepoName,
  ctx: ToolContext,
  steps: StepErrors,
): Promise<Following> {
  const place = pull.stack
  if (!place) return NOTHING_FOLLOWS
  const above = await steps.record("next", async () =>
    layersAbove(await readStack(repo, place.number, ctx), place.position),
  )
  if (!above) return NOTHING_FOLLOWS
  const landed = { mergeCommit: pull.merge_commit, deadline: 0 }
  return waitForNext(repo, above, landed, ctx, steps, ONE_LOOK)
}
