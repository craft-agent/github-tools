import { ToolError, isAbortError, isToolError } from "../errors"
import { ghJson } from "../gh"
import { readMergeState, type MergeMethod, type MergeState, type PullRequestRef } from "../github/pull-requests"
import { STACK_API_VERSION } from "../github/stacks"
import { pause } from "../poll"
import { shortSha, type RepoName } from "../refs"
import type { ToolContext } from "../tool"

/** GitHub's asynchronous merge endpoint: one request for every pull request, stacked or not, and the wait for its answer. */

const CONFLICT_FAILURE = /http 409/i
/** A status by which GitHub says it turned the request down. */
const CLIENT_ERROR = /http 4\d\d/i
const NO_REASON = "GitHub gave no reason"

/** How often a pending merge request is read again, and for how long. */
export const MERGE_POLL_INTERVAL_MS = 3000
export const MERGE_POLL_TIMEOUT_MS = 45_000

export const MERGE_STATUSES = ["pending", "merged", "enqueued", "failed"] as const
export type MergeStatus = (typeof MERGE_STATUSES)[number]

/** The merge endpoints exist only under the dated API version the stack calls use. */
const VERSION_HEADER = ["-H", `X-GitHub-Api-Version: ${STACK_API_VERSION}`]

/** What the body of a merge request holds; `bypass_rules` and `merge_action` are never sent. */
export type MergeRequestBody = {
  merge_method: MergeMethod
  /** The head commit the caller saw; GitHub refuses the merge when the head moved. */
  sha: string
  commit_title?: string
  commit_message?: string
}

type RawMergeReply = { status?: string; details?: { message?: string; uuid?: string } }

/** Where a merge request stands, as GitHub last said. */
export type MergeProgress = {
  status: MergeStatus
  /** GitHub's message: why the merge failed, or what it is doing. */
  message: string | null
  /** The request's ID, which `merge-async/<uuid>` answers for; `null` when GitHub gave none. */
  uuid: string | null
}

/** A merge request followed to where it ended or the wait did. */
export type MergeOutcome = MergeProgress & {
  /** Why polling stopped on a failure other than an expired request; `null` when it did not. */
  poll_error: string | null
}

export type MergeTiming = { intervalMs: number; timeoutMs: number }

/** How a merge ended, and whether this call sent anything toward it. */
export type SentOutcome = MergeOutcome & { sent: boolean }

/** The outcome of a pull request that merged without this call having anything to follow. */
export const MERGED_ELSEWHERE: MergeOutcome = { status: "merged", message: null, uuid: null, poll_error: null }

/** Why GitHub could not merge, as it said it. */
export const mergeReason = (message: string | null): string => message?.trim() || NO_REASON

/** The message of a merge GitHub could not make. */
export const mergeFailure = (label: string, message: string | null): string =>
  `GitHub could not merge ${label}: ${mergeReason(message).replace(/\.$/, "")}.`

/** A failed merge request after which GitHub may still merge the pull request. */
export class MergeUnsettledError extends ToolError {}

/** Only an answer that turns a merge request down rules the merge out; a server error, a time limit or an unknown reply does not. */
export function mayStillMerge(error: unknown): boolean {
  if (error instanceof MergeUnsettledError || !isToolError(error)) return true
  return error.code === "upstream_error" && !CLIENT_ERROR.test(error.message)
}

/** The pull request after a 409; while that merge may be running, a failed read of it leaves the question open. */
async function readAfterConflict(ref: PullRequestRef, ctx: ToolContext): Promise<MergeState> {
  try {
    return await readMergeState(ref, ctx)
  } catch (error) {
    if (!isToolError(error)) throw error
    throw new MergeUnsettledError(error.code, error.message, { cause: error })
  }
}

const DEFAULT_TIMING: MergeTiming = { intervalMs: MERGE_POLL_INTERVAL_MS, timeoutMs: MERGE_POLL_TIMEOUT_MS }

function progressOf(reply: RawMergeReply | null, fallbackUuid: string | null = null): MergeProgress {
  const status = MERGE_STATUSES.find((known) => known === reply?.status)
  if (!reply || !status) {
    throw new ToolError(
      "upstream_error",
      `GitHub answered the merge request with ${reply?.status ? `the status ${reply.status}` : "nothing"}, which this tool does not know.`,
    )
  }
  return { status, message: reply.details?.message ?? null, uuid: reply.details?.uuid ?? fallbackUuid }
}

/** Sends the merge request. A 409, another merge of the pull request running, is `stale` as the runner maps it. */
export async function startMerge(
  repo: RepoName,
  number: number,
  body: MergeRequestBody,
  ctx: ToolContext,
): Promise<MergeProgress> {
  const reply = await ghJson<RawMergeReply>(
    ["api", "-X", "PUT", ...VERSION_HEADER, `repos/${repo.full}/pulls/${number}/merge-async`, "--input", "-"],
    { cwd: ctx.cwd, signal: ctx.signal, stdin: JSON.stringify(body) },
  )
  return progressOf(reply)
}

/**
 * Sends the merge request; `null` when another request merged the pull request
 * first. GitHub answers 409 only while another merge of it is pending, with that
 * request's ID in the body, which the `gh` runner does not pass on (it keeps
 * only GitHub's `errors`), so the other request cannot be followed: the pull
 * request is read instead, and the call goes on if it has merged by now. If it
 * has not, the other merge may still land, whatever head the read shows, so
 * the failure is a `MergeUnsettledError`. A caller that goes on to say what
 * became of the merge passes `callerSaysOutcome`, so a refusal does not say it
 * too.
 */
export async function requestMerge(
  ref: PullRequestRef,
  label: string,
  body: MergeRequestBody,
  ctx: ToolContext,
  callerSaysOutcome = false,
): Promise<MergeProgress | null> {
  try {
    return await startMerge(ref.repo, ref.number, body, ctx)
  } catch (error) {
    if (!isToolError(error) || error.code !== "stale" || !CONFLICT_FAILURE.test(error.message)) throw error
    const now = await readAfterConflict(ref, ctx)
    if (now.state === "merged") return null
    if (now.head_sha.toLowerCase() !== body.sha.toLowerCase()) {
      const outcome = callerSaysOutcome ? "" : " Nothing was merged."
      throw new MergeUnsettledError(
        "stale",
        `${label} is at ${shortSha(now.head_sha)}, not ${shortSha(body.sha)}: new commits arrived since it was read.${outcome}`,
        { cause: error },
      )
    }
    throw new MergeUnsettledError(
      "stale",
      `Another merge of ${label} is already running; read it again with github_pr_read view.`,
      { cause: error },
    )
  }
}

/**
 * Follows a merge request from `first`, reading it at once and then every
 * `intervalMs`, until it is merged, enqueued or failed, or `timeoutMs` have
 * passed (the last read stays `pending`). An expired request (404) ends the
 * wait without an error: the caller reads the pull requests to see what
 * happened. Any other failure of a read ends it too, with `poll_error` set, so
 * a merge GitHub accepted is never lost to a failed read.
 */
export async function followMerge(
  repo: RepoName,
  number: number,
  first: MergeProgress,
  ctx: ToolContext,
  timing: MergeTiming = DEFAULT_TIMING,
): Promise<MergeOutcome> {
  const { uuid } = first
  let progress = first
  let pollError: string | null = null
  if (first.status === "pending" && uuid) {
    const deadline = Date.now() + timing.timeoutMs
    for (;;) {
      try {
        progress = progressOf(
          await ghJson<RawMergeReply>(
            ["api", ...VERSION_HEADER, `repos/${repo.full}/pulls/${number}/merge-async/${uuid}`],
            { cwd: ctx.cwd, signal: ctx.signal },
          ),
          uuid,
        )
      } catch (error) {
        if (isAbortError(error)) throw error
        if (!(isToolError(error) && error.code === "not_found")) {
          pollError = error instanceof Error ? error.message : String(error)
        }
        break
      }
      const remaining = deadline - Date.now()
      if (progress.status !== "pending" || remaining <= 0) break
      await pause(Math.min(timing.intervalMs, remaining), ctx.signal)
    }
  }
  return { ...progress, poll_error: pollError }
}
