import { ToolError, isAbortError, isToolError } from "../errors"
import { holdsCommit } from "../github/branches"
import { readMergeState, setPullRequestBase, type MergeState } from "../github/pull-requests"
import { unstack } from "../github/stacks"
import { pause } from "../poll"
import { shortSha, type RepoName } from "../refs"
import type { ToolContext } from "../tool"
import { invalid } from "../write-support"
import {
  MERGED_ELSEWHERE,
  MERGE_POLL_INTERVAL_MS,
  MERGE_POLL_TIMEOUT_MS,
  MergeUnsettledError,
  followMerge,
  mayStillMerge,
  mergeFailure,
  requestMerge,
  type MergeProgress,
  type MergeRequestBody,
  type MergeStatus,
  type SentOutcome,
} from "./merge-request"
import { layerLabel, layerNumbers, numbersOf, readLayers, refuseUnmergeable } from "./merge-stack"
import { putBack, type Landing, type Written } from "./merge-undo"

/**
 * Landing a stack as one merge commit. GitHub's own merge of several layers
 * makes a merge commit for each, so the stack is taken apart, every layer is
 * moved onto the branch the stack merges into, and the top one is merged alone:
 * GitHub marks the others merged, since their commits arrived with it. GitHub
 * holds only the pull request it merges to the rules, so the layers below are
 * held to them here, and what was taken apart is put back when nothing merged
 * and nothing is still merging.
 *
 * Layers are given bottom to top, the one that is merged last.
 */

export type SingleTiming = {
  /** How often a state GitHub has not worked out, or a layer it has not marked merged, is read again. */
  intervalMs: number
  /** The longest one such wait lasts. */
  settleMs: number
  /** The budget of the whole merge, counted from its start. */
  totalMs: number
  /** The least the merge request is followed, however much of the budget went before it. */
  followMs: number
  /** The least the wait after the layers are moved lasts, the same way. */
  recheckMs: number
}

const DEFAULT_TIMING: SingleTiming = {
  intervalMs: 1000,
  settleMs: 8000,
  totalMs: MERGE_POLL_TIMEOUT_MS,
  followMs: 5000,
  recheckMs: 2000,
}

export type SingleMerge = Landing & { body: MergeRequestBody }

const topOf = (layers: readonly MergeState[]): MergeState => layers.at(-1)!

const isOpen = (layer: MergeState): boolean => layer.state === "open"

/** Whether GitHub is still working out if an open pull request can merge, as it does right after a base changes. */
const isUnsettled = (layer: MergeState): boolean =>
  isOpen(layer) && (layer.merge_state === "unknown" || layer.mergeable === "unknown")

/** Refuses the lowest layer that may not merge into `trunk`: GitHub checks none of the layers below the one it merges. */
export function refuseUnready(layers: readonly MergeState[], trunk: string, repo: RepoName): void {
  const top = topOf(layers).number
  for (const layer of layers) {
    if (layer.state === "merged") continue
    const label = layerLabel(repo, layer.number, top)
    refuseUnmergeable(layer, label)
    if (layer.auto_merge) {
      throw invalid(`${label} is set to merge by itself once it can; turn auto-merge off on GitHub first.`)
    }
    if (layer.merge_state === "blocked") {
      throw invalid(
        `${label} is blocked by the rules of ${trunk}: a required check, a review or an unresolved conversation; github_pr_read view shows which.`,
      )
    }
    if (layer.merge_state === "behind") {
      throw invalid(`${label} is behind ${trunk}; rebase the stack onto it and push it first.`)
    }
  }
}

/** Refuses a layer with commits the top one does not hold, which merging the top alone would leave behind. */
export async function refuseUnheld(layers: readonly MergeState[], repo: RepoName, ctx: ToolContext): Promise<void> {
  const top = topOf(layers)
  const lower = layers.slice(0, -1)
  const held = await Promise.all(lower.map((layer) => holdsCommit(repo, layer.head_sha, top.head_sha, ctx)))
  const loose = lower.find((_, index) => !held[index])
  if (!loose) return
  throw invalid(
    `${layerLabel(repo, loose.number, top.number)} has commits that #${top.number} does not hold; rebase the layers onto one another and push them first.`,
  )
}

/** The message of the one merge commit when the caller gives none: every layer, bottom to top. */
export const landingMessage = (layers: readonly MergeState[]): string =>
  layers.map((layer) => `- #${layer.number} ${layer.title.replace(/\s+/g, " ").trim()}`).join("\n")

/** Reads the layers `waiting` holds for again until it holds for none or the wait is over; the last read of each. */
async function readWhile(
  layers: readonly MergeState[],
  waiting: (layer: MergeState) => boolean,
  repo: RepoName,
  ctx: ToolContext,
  timing: SingleTiming,
): Promise<MergeState[]> {
  const deadline = Date.now() + timing.settleMs
  let current = [...layers]
  while (current.some(waiting)) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    await pause(Math.min(timing.intervalMs, remaining), ctx.signal)
    current = await Promise.all(
      current.map((layer) => (waiting(layer) ? readMergeState({ repo, number: layer.number }, ctx) : layer)),
    )
  }
  return current
}

/** Refuses to go on while GitHub has not worked out a layer; `changed` says whether the call has written anything. */
function refuseUnknown(layers: readonly MergeState[], repo: RepoName, changed: boolean): void {
  const unknown = layers.find(isUnsettled)
  if (!unknown) return
  const label = layerLabel(repo, unknown.number, topOf(layers).number)
  const untouched = changed ? "" : " nothing was changed;"
  throw new ToolError(
    "upstream_error",
    `GitHub has not worked out yet whether ${label} can merge;${untouched} call again.`,
  )
}

/** Whether a layer reads as out of any stack and on the trunk. */
const isOnTrunk = (layer: MergeState, trunk: string): boolean => layer.base === trunk && layer.stack === null

/** Refuses a layer that is not where the call put it, which someone else must have changed. */
function refuseElsewhere(layers: readonly MergeState[], trunk: string, repo: RepoName): void {
  const top = topOf(layers).number
  for (const layer of layers) {
    if (layer.state === "merged" || isOnTrunk(layer, trunk)) continue
    const where = layer.base === trunk ? `in stack #${layer.stack!.number}` : `based on ${layer.base}, not ${trunk}`
    throw new ToolError(
      "stale",
      `${layerLabel(repo, layer.number, top)} is ${where}: it was changed since it was moved.`,
    )
  }
}

/**
 * Moves each layer that is elsewhere onto the trunk, the top one first, so a
 * call cut off here leaves a top layer that holds every commit. `moved` gets
 * the number of each layer GitHub answered for.
 */
async function moveToTrunk({ repo, layers, single }: SingleMerge, moved: Set<number>, ctx: ToolContext): Promise<void> {
  for (const layer of [...layers].reverse()) {
    if (layer.base === single.trunk) continue
    await setPullRequestBase({ repo, number: layer.number }, single.trunk, ctx)
    moved.add(layer.number)
  }
}

/**
 * Holds the layers to the rules again, now that each points at the branch it
 * merges into. A read can lag behind a write, so the wait is also for each
 * layer to read as moved, for what is left of the merge's time.
 */
async function refuseOnTrunk(
  { repo, layers, single }: SingleMerge,
  deadline: number,
  ctx: ToolContext,
  timing: SingleTiming,
): Promise<void> {
  const waiting = (layer: MergeState) => isUnsettled(layer) || (isOpen(layer) && !isOnTrunk(layer, single.trunk))
  const settleMs = Math.min(timing.settleMs, Math.max(timing.recheckMs, deadline - Date.now()))
  const first = await readLayers(layerNumbers(layers), repo, ctx)
  const now = await readWhile(first, waiting, repo, ctx, { ...timing, settleMs })
  refuseElsewhere(now, single.trunk, repo)
  refuseUnknown(now, repo, true)
  for (const [index, layer] of now.entries()) {
    const planned = layers[index]!.head_sha
    if (layer.head_sha === planned) continue
    throw new ToolError(
      "stale",
      `${layerLabel(repo, layer.number, topOf(now).number)} is at ${shortSha(layer.head_sha)}, not ${shortSha(planned)}: new commits arrived since it was read.`,
    )
  }
  refuseUnready(now, single.trunk, repo)
}

/** Whether the pull request reads as merged; one that cannot be read is taken as not, so the failure at hand stands. */
async function hasMerged(repo: RepoName, number: number, ctx: ToolContext): Promise<boolean> {
  try {
    return (await readMergeState({ repo, number }, ctx)).state === "merged"
  } catch (error) {
    if (isAbortError(error)) throw error
    return false
  }
}

/**
 * Sends the merge of the top layer and follows it; a refusal or a failure
 * stands unless it merged all the same. A request that may still be merging
 * throws `MergeUnsettledError`: moving a base under it could land the top layer
 * on the branch of the one below.
 */
async function mergeTop(
  { repo, layers, single, body }: SingleMerge,
  deadline: number,
  ctx: ToolContext,
  timing: SingleTiming,
): Promise<SentOutcome> {
  const { number } = topOf(layers)
  const label = `${repo.full}#${number}`
  let progress: MergeProgress | null
  try {
    progress = await requestMerge({ repo, number }, label, body, ctx, true)
  } catch (error) {
    if (isAbortError(error)) throw error
    if (await hasMerged(repo, number, ctx)) return { ...MERGED_ELSEWHERE, sent: true }
    if (!mayStillMerge(error)) throw error
    const leftApart = `It may still be merging, so its layers stay on ${single.trunk} without their stack: read #${number} with github_pr_read view, and if it has not merged, call again with with_lower_layers.`
    throw withAftermath(error, leftApart, MergeUnsettledError)
  }
  if (!progress) return { ...MERGED_ELSEWHERE, sent: false }
  const outcome = await followMerge(repo, number, progress, ctx, {
    intervalMs: MERGE_POLL_INTERVAL_MS,
    timeoutMs: Math.max(timing.followMs, deadline - Date.now()),
  })
  if (outcome.status !== "failed") return { ...outcome, sent: true }
  if (await hasMerged(repo, number, ctx)) return { ...MERGED_ELSEWHERE, uuid: outcome.uuid, sent: true }
  throw new ToolError("upstream_error", mergeFailure(label, outcome.message))
}

/** The failure with what became of the layers after it. */
function withAftermath(error: unknown, aftermath: string, Failure: typeof ToolError = ToolError): ToolError {
  const known = isToolError(error) ? error : undefined
  const message = (error instanceof Error ? error.message : String(error)).replace(/[^.]$/, "$&.")
  return new Failure(known?.code ?? "internal_error", `${message} ${aftermath}`, {
    cause: error,
    details: known?.details,
  })
}

/**
 * Lands the layers as one merge commit. Nothing is written before the layers
 * pass; from then on, a failure that rules the merge out puts back what GitHub
 * shows was changed and says so. A cancellation, and a merge that may still be
 * running, leave the layers as they are, for the next call to finish.
 */
export async function mergeAsOne(
  merge: SingleMerge,
  ctx: ToolContext,
  timing: SingleTiming = DEFAULT_TIMING,
): Promise<SentOutcome> {
  const deadline = Date.now() + timing.totalMs
  const { repo, layers, single } = merge
  const ready = await readWhile(layers, isUnsettled, repo, ctx, timing)
  refuseUnknown(ready, repo, false)
  refuseUnready(ready, single.trunk, repo)
  await refuseUnheld(layers, repo, ctx)
  const written: Written = { unstacked: false, moved: new Set() }
  try {
    if (single.stack !== null) {
      await unstack(repo, single.stack, ctx)
      written.unstacked = true
    }
    await moveToTrunk(merge, written.moved, ctx)
    await refuseOnTrunk(merge, deadline, ctx, timing)
    const outcome = await mergeTop(merge, deadline, ctx, timing)
    // Taking the stack apart and moving a base are changes too, whoever's request merged the top.
    return { ...outcome, sent: outcome.sent || written.unstacked || written.moved.size > 0 }
  } catch (error) {
    if (isAbortError(error) || error instanceof MergeUnsettledError) throw error
    throw withAftermath(error, await putBack(merge, written, ctx))
  }
}

/** The layers as they read after the merge, waiting a little for GitHub to mark those below merged. */
export async function readLanded(
  layers: readonly MergeState[],
  repo: RepoName,
  ctx: ToolContext,
  timing: SingleTiming = DEFAULT_TIMING,
): Promise<MergeState[]> {
  return readWhile(await readLayers(layerNumbers(layers), repo, ctx), isOpen, repo, ctx, timing)
}

/** What to tell of layers that land as one: that their stack was taken apart, and which below are not marked merged yet. */
export function landingNotes(single: Landing["single"], after: readonly MergeState[], status: MergeStatus): string[] {
  const notes: string[] = []
  if (single.stack !== null) {
    notes.push(`Stack #${single.stack} was taken apart so that its layers merge as one commit.`)
  }
  const unmarked = status === "merged" ? layerNumbers(after.slice(0, -1).filter(isOpen)) : []
  if (unmarked.length > 0) {
    const whose = unmarked.length === 1 ? "its" : "their"
    notes.push(`GitHub has not marked ${numbersOf(unmarked)} merged yet; ${whose} commits are on ${single.trunk}.`)
  }
  return notes
}
