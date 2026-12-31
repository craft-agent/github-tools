import { z } from "zod"
import { ToolError, isAbortError, isToolError } from "../errors"
import {
  MERGE_METHODS,
  readClosingIssues,
  readMergeMethods,
  readMergeState,
  type ClosingIssue,
  type MergeMethod,
  type MergeState,
  type PullRequestRef,
} from "../github/pull-requests"
import { REPO_DESCRIPTION, given, invalid, writableContext } from "../write-support"
import { stepErrorsSchema } from "../projects/item-support"
import { parseNumberRef, SHA_PATTERN, shortSha, type RepoName } from "../refs"
import { githubTargets } from "../github/targets"
import { StepErrors, defineTool, type CallFact, type ToolContext } from "../tool"
import { digest } from "../write-facts"
import { branchOutcomeSchema, tidyBranches, type BranchTarget } from "./merge-branches"
import {
  NOTHING_FOLLOWS,
  STACK_COMMITS,
  nextAfter,
  nextLayerSchema,
  refuseStackCommits,
  waitForNext,
} from "./merge-layers"
import {
  MERGED_ELSEWHERE,
  MERGE_POLL_INTERVAL_MS,
  MERGE_POLL_TIMEOUT_MS,
  MERGE_STATUSES,
  followMerge,
  mergeFailure,
  mergeReason,
  requestMerge,
  type MergeRequestBody,
  type SentOutcome,
} from "./merge-request"
import { landingMessage, landingNotes, mergeAsOne, readLanded, refuseUnheld, refuseUnready } from "./merge-single"
import { planStack, readLayers, refuseUnmergeable, stackFacts, stackPin, type StackPlan } from "./merge-stack"
import { PR_DESCRIPTION, PR_TARGETS, describedPull } from "./write-support"

const PENDING_NOTE = "GitHub is still merging; github_pr_read view shows when it lands."
const ENQUEUED_NOTE = "In the merge queue; it merges when the queue reaches it."
const BRANCH_KEPT_NOTE =
  "The head branch of a pull request that has not merged yet was not deleted; delete it once it lands."
const MERGED = "merged"
const CLOSED = "closed"
const COMMIT_MESSAGE_SEPARATOR = "\n\n"
/** How the `State` fact words a pull request that is merged already. */
const ALREADY_MERGED = "Already merged; nothing is sent"

/** How the `Method` fact words each merge method. */
const METHOD_WORDS: Readonly<Record<MergeMethod, string>> = {
  merge: "Merge commit",
  squash: "Squash",
  rebase: "Rebase",
}

const input = z.object({
  pr: z.string().describe(PR_DESCRIPTION),
  repo: z.string().optional().describe(REPO_DESCRIPTION),
  method: z
    .enum(MERGE_METHODS)
    .optional()
    .describe(
      "How to merge: merge, squash or rebase. Optional when the repository allows only one; required when it allows several.",
    ),
  head_sha: z
    .string()
    .optional()
    .describe(
      "Optional 40-character commit SHA the pull request was reviewed at. Fails with stale, merging nothing, if new commits arrived.",
    ),
  subject: z
    .string()
    .optional()
    .describe(
      "The merge or squash commit's title. Not for rebase. For a stacked squash it applies to the named pull request only; a stack merged with merge as one commit has this as its title.",
    ),
  body: z
    .string()
    .optional()
    .describe(
      "The merge or squash commit's message. Not for rebase. For a stacked squash it applies to the named pull request only; for a stack merged with merge as one commit it is that commit's, which lists the layers when this is left out.",
    ),
  delete_branch: z
    .boolean()
    .optional()
    .describe("Delete the head branch of each pull request that merged, best effort (default false)."),
  with_lower_layers: z
    .boolean()
    .optional()
    .describe(
      "For a pull request in a stack: also merge the open layers below it, which merging it does anyway (default false: refuse and list them). With merge it also finds the layers of a stack that an earlier call took apart. Not with stack_commits per_layer.",
    ),
  stack_commits: z
    .enum(STACK_COMMITS)
    .optional()
    .describe(
      "How a stack merged with merge lands. single (default): one merge commit for the whole stack. per_layer: one for each pull request, one layer a call from the bottom. Not for squash or rebase.",
    ),
})

const layerSchema = z.object({
  number: z.number().int(),
  state: z.string().describe("open, closed or merged."),
  merge_commit: z.string().nullable().describe("The commit GitHub records for its merge; null until it is merged."),
})

const output = z.object({
  repo: z.string(),
  pr: z.number().int(),
  method: z
    .enum(MERGE_METHODS)
    .nullable()
    .describe("The method of the merge request; null when the pull request was merged already and none was asked."),
  status: z
    .enum(MERGE_STATUSES)
    .describe(
      "merged; enqueued: in the merge queue; pending: GitHub is still merging when the wait ended; failed: GitHub could not merge it.",
    ),
  merged: z
    .array(layerSchema)
    .describe("The pull request and the open layers below it that the merge took along, bottom to top, as read after."),
  request: z.string().nullable().describe("GitHub's ID of the merge request; null when none was made."),
  branches: z.array(branchOutcomeSchema).describe("What became of each head branch; [] without delete_branch."),
  changed: z.boolean().describe("False when the pull request was merged already and nothing was sent."),
  next: nextLayerSchema
    .nullable()
    .describe(
      "The layer to merge next once its checks have passed, with stack_commits per_layer; null when none is left, the merge has not landed, or it was not asked.",
    ),
  notes: z.array(z.string()).describe("What to know about the result; [] when nothing."),
  foreign: z.boolean(),
  errors: stepErrorsSchema,
})

const layerOf = (state: MergeState) => ({
  number: state.number,
  state: state.state,
  merge_commit: state.merge_commit,
})

function refuseCommitMessage(subject: string | undefined, body: string | undefined): void {
  if (subject !== undefined || body !== undefined) {
    throw invalid("subject and body are for a merge or squash commit; a rebase makes no merge commit.")
  }
}

async function chooseMethod(
  requested: MergeMethod | undefined,
  repo: RepoName,
  ctx: ToolContext,
): Promise<MergeMethod> {
  const allowed = await readMergeMethods(repo, ctx)
  const list = allowed.join(", ")
  if (allowed.length === 0) throw invalid(`${repo.full} allows no merge method; change its settings first.`)
  if (requested) {
    if (!allowed.includes(requested)) {
      throw invalid(`${repo.full} does not allow ${requested} merges; the allowed methods are: ${list}.`)
    }
    return requested
  }
  if (allowed.length === 1) return allowed[0]!
  throw invalid(`${repo.full} allows several merge methods; pass method: one of ${list}.`)
}

/** The `Closes` fact of a merge: the open issues it closes, or that they could not be read; `undefined` when it closes none. */
async function closesFact(ref: PullRequestRef, ctx: ToolContext): Promise<CallFact | undefined> {
  let issues: ClosingIssue[]
  try {
    issues = await readClosingIssues(ref, ctx)
  } catch (error) {
    // The merge itself never reads these, so it goes on; and no fact at all would say it closes nothing.
    if (isAbortError(error) || !isToolError(error)) throw error
    return { label: "Closes", value: { text: "Could not be read" } }
  }
  const open = issues.filter((issue) => issue.state !== CLOSED).map((issue) => `${issue.repo}#${issue.number}`)
  return open.length > 0 ? { label: "Closes", value: open.join(" ") } : undefined
}

/** The commit's message: the one given, else, for a stack that lands as one, the list of its layers. */
const commitBody = (
  message: string | undefined,
  single: StackPlan["single"],
  layers: readonly MergeState[],
): string | undefined => message ?? (single ? landingMessage(layers) : undefined)

/** Sends the one merge request that GitHub merges a pull request and the layers below it by, and follows it. */
async function mergeByRequest(
  ref: PullRequestRef,
  label: string,
  body: MergeRequestBody,
  ctx: ToolContext,
): Promise<SentOutcome> {
  const progress = await requestMerge(ref, label, body, ctx)
  if (!progress) return { ...MERGED_ELSEWHERE, sent: false }
  return { ...(await followMerge(ref.repo, ref.number, progress, ctx)), sent: true }
}

export const prMerge = defineTool({
  id: "github_pr_merge",
  title: "Merge a GitHub pull request",
  intent: "About to merge a GitHub pull request",
  description: [
    "Merge a pull request with merge, squash or rebase. Every pull request, stacked or not, merges through one GitHub request that this call follows until it ends.",
    "method may be left out when the repository allows only one; when it allows several, or the one asked is not allowed, the call fails saying which are.",
    "Pass head_sha, the commit that was reviewed, to merge only that: if new commits arrived the call fails with stale and merges nothing. The head merged is always the one read at the start.",
    "subject and body set the merge or squash commit's title and message; a rebase makes no merge commit, so they are refused with it.",
    "A closed pull request, a draft and one with conflicts are refused before anything is sent, and so is a merged one: it is left as it is, changed is false and nothing else merges.",
    "Whether the branch rules and required checks are met is GitHub's to enforce: a pull request they block, or one that is behind its base or unstable, is sent anyway and GitHub's refusal is returned. Nothing bypasses the rules, and a repository that requires a merge queue queues it (status enqueued). The one exception is the layers below in a stack merged with merge as one commit.",
    "In a native stack, merging a layer also merges every open layer below it. That is refused, listing the layers below, unless with_lower_layers is true; a lower layer that is a draft or in conflict is refused by name.",
    "With squash or rebase GitHub merges the stack, each layer as its own commit or commits; the layers above stay open and GitHub retargets them, and subject and body apply to the named layer only.",
    "With merge the stack lands as one merge commit: it is taken apart, each layer is moved onto the branch the stack merges into and the named one is merged alone, after which GitHub marks the others merged. If the merge is turned down, or a layer proves not ready once moved, the bases and the stack are put back, under a new stack number; when it may still be merging, or someone else changed the layers meanwhile, they are left as they are and the error says what to do. So it takes the whole stack, named by its top layer (the bottom layer can still merge alone), and since GitHub holds no lower layer to the rules here, the tool does: none may be closed, blocked, behind or set to auto-merge, and the top one must hold the commits of each. subject and body are that one commit's; without body it lists the layers.",
    "With stack_commits per_layer the stack is not taken apart: a call merges the one layer it names, which must be the lowest open one, as a merge commit of its own, held to the rules by GitHub alone. It then waits for GitHub to rebase the next layer onto it and returns that one as next: once its checks have passed, call again for it with next.head_sha as head_sha.",
    "With merge, a layer above one that merged before must be rebased onto that merge, which GitHub does a few seconds after it; until then it is refused, since its old branch would cross that merge in the history.",
    "A call cut off after the top layer was moved is finished by calling again with with_lower_layers; one cut off before that is refused with it, saying to link the layers again with github_stack_link.",
    `The call waits up to ${MERGE_POLL_TIMEOUT_MS / 1000} seconds, reading the request every ${MERGE_POLL_INTERVAL_MS / 1000}. If GitHub is still merging then, status is pending with a note: read the pull request later with github_pr_read view. The result lists the pull request and the layers taken along as read after the merge.`,
    "delete_branch deletes the head branch of each pull request that merged, bottom to top, best effort and never failing the call: the default branch, a branch another open pull request is based on, one in a fork and one with new commits since the merge are kept, and branches reports each result.",
    "Merging closes the issues the pull request names, in other repositories too.",
    "A pull request is 12, #12, owner/repo#12 or its URL; a bare number means the working tree's repository, or repo.",
  ].join(" "),
  toolset: "pull_requests",
  class: "administrative",
  targets: githubTargets(PR_TARGETS),
  async describe(args, ctx) {
    const subject = given(args.subject)
    const message = given(args.body)
    if (args.method === "rebase") refuseCommitMessage(subject, message)
    refuseStackCommits(args.stack_commits, args.method, args.with_lower_layers)
    const expectedSha = given(args.head_sha)
    if (args.head_sha !== undefined && (!expectedSha || !SHA_PATTERN.test(expectedSha))) {
      throw invalid("head_sha must be a full commit SHA of 40 hexadecimal characters.")
    }

    const { ref, heading } = await describedPull(args, ctx)
    const label = `${ref.repo.full}#${ref.number}`
    const pull = await readMergeState(ref, ctx)
    const headline = { text: "About to merge the pull request {title}", values: { title: heading.title } }
    if (pull.state === MERGED) return { headline, facts: [{ label: "State", value: { text: ALREADY_MERGED } }] }
    refuseUnmergeable(pull, label)

    const method = await chooseMethod(args.method, ref.repo, ctx)
    if (method === "rebase") refuseCommitMessage(subject, message)
    refuseStackCommits(args.stack_commits, method, args.with_lower_layers)
    if (expectedSha && pull.head_sha.toLowerCase() !== expectedSha.toLowerCase()) {
      throw new ToolError(
        "stale",
        `${label} is at ${shortSha(pull.head_sha)}, not ${shortSha(expectedSha)}: new commits arrived since it was read. Nothing was merged.`,
      )
    }
    const withLower = Boolean(args.with_lower_layers)
    const perLayer = args.stack_commits === "per_layer"
    const plan = await planStack(pull, ref.repo, { withLower, method, perLayer }, ctx)
    const { lower, single } = plan
    const layers = [...lower, pull]
    // No waiting for a state GitHub has not worked out: a description has little time, and the run waits.
    if (single) {
      refuseUnready(layers, single.trunk, ref.repo)
      await refuseUnheld(layers, ref.repo, ctx)
    }

    const facts: CallFact[] = [{ label: "Method", value: { text: METHOD_WORDS[method] } }]
    const closes = await closesFact(ref, ctx)
    if (closes) facts.push(closes)
    if (lower.length > 0) {
      facts.push({ label: "Also merges", value: lower.map((layer) => `#${layer.number}`).join(" ") })
    }
    facts.push(...stackFacts(plan))
    if (args.delete_branch) facts.push({ label: "Branch", value: { text: "Deleted after merge" } })

    const commitMessage = [subject, commitBody(message, single, layers)].filter(Boolean).join(COMMIT_MESSAGE_SEPARATOR)
    return {
      headline,
      facts,
      ...(commitMessage ? { text: { label: "Merge commit message", body: commitMessage } } : {}),
      pins: {
        head_sha: pull.head_sha,
        ...(lower.length > 0
          ? { lower_layers: digest(lower.map((layer) => `#${layer.number}@${layer.head_sha}`).join("\n")) }
          : {}),
        ...stackPin(plan),
      },
    }
  },
  needsDescription: true,
  input,
  output,
  async execute(args, ctx) {
    // 1. Argument checks (all before any call).
    const subject = given(args.subject)
    const message = given(args.body)
    if (args.method === "rebase") refuseCommitMessage(subject, message)
    refuseStackCommits(args.stack_commits, args.method, args.with_lower_layers)
    const expectedSha = given(args.head_sha)
    if (args.head_sha !== undefined && (!expectedSha || !SHA_PATTERN.test(expectedSha))) {
      throw invalid("head_sha must be a full commit SHA of 40 hexadecimal characters.")
    }
    const perLayer = args.stack_commits === "per_layer"

    // 2. The permission gate and the pull request.
    const ref = await parseNumberRef(args.pr, args.repo, ctx, { accept: "pull" })
    const context = await writableContext(ref.repo, ctx)
    const target = context.repo
    const pullRef = { repo: target, number: ref.number }
    const label = `${target.full}#${ref.number}`
    const pull = await readMergeState(pullRef, ctx)
    const result = { repo: target.full, pr: ref.number, foreign: context.foreign }

    // 3. Merged already: nothing to send. Closed, a draft and conflicts are refused.
    if (pull.state === "merged") {
      const steps = new StepErrors()
      const { next, notes } = perLayer ? await nextAfter(pull, target, ctx, steps) : NOTHING_FOLLOWS
      return {
        ...result,
        method: args.method ?? null,
        status: "merged" as const,
        merged: [layerOf(pull)],
        request: null,
        branches: [],
        changed: false,
        next,
        notes,
        errors: steps.errors,
      }
    }
    refuseUnmergeable(pull, label)

    // 4. The method.
    const method = await chooseMethod(args.method, target, ctx)
    if (method === "rebase") refuseCommitMessage(subject, message)
    refuseStackCommits(args.stack_commits, method, args.with_lower_layers)

    // 5. The head the caller saw.
    if (expectedSha && pull.head_sha.toLowerCase() !== expectedSha.toLowerCase()) {
      throw new ToolError(
        "stale",
        `${label} is at ${shortSha(pull.head_sha)}, not ${shortSha(expectedSha)}: new commits arrived since it was read. Nothing was merged.`,
      )
    }

    // 6. The layers below, which the merge takes along, and those above, which it leaves.
    const withLower = Boolean(args.with_lower_layers)
    const { lower, single, above } = await planStack(pull, target, { withLower, method, perLayer }, ctx)
    const layers = [...lower, pull]

    // 7. Merge, 8. wait for the answer.
    const deadline = Date.now() + MERGE_POLL_TIMEOUT_MS
    const commitMessage = commitBody(message, single, layers)
    const body: MergeRequestBody = {
      merge_method: method,
      sha: pull.head_sha,
      ...(subject ? { commit_title: subject } : {}),
      ...(commitMessage ? { commit_message: commitMessage } : {}),
    }
    const outcome = single
      ? await mergeAsOne({ repo: target, layers, single, body }, ctx)
      : await mergeByRequest(pullRef, label, body, ctx)

    // 9. Read back every pull request the merge touched.
    const steps = new StepErrors()
    const numbers = layers.map((layer) => layer.number)
    const read = await steps.record("read", () =>
      single && outcome.status === "merged" ? readLanded(layers, target, ctx) : readLayers(numbers, target, ctx),
    )
    const after = read ?? layers
    const named = after[after.length - 1]!
    const status = outcome.status === "pending" && named.state === "merged" ? "merged" : outcome.status
    const following =
      above && status === "merged"
        ? await waitForNext(target, above, { mergeCommit: named.merge_commit, deadline }, ctx, steps)
        : NOTHING_FOLLOWS

    // 10. A failed merge is an error only when it merged nothing.
    const errors = steps.errors
    if (outcome.poll_error) errors.poll = outcome.poll_error
    if (status === "failed") {
      if (!after.some((layer) => layer.state === "merged")) {
        throw new ToolError("upstream_error", mergeFailure(label, outcome.message))
      }
      errors.merge = mergeReason(outcome.message)
    }

    const unmergedBranches = args.delete_branch && after.some((layer) => layer.state !== "merged")
    const notes = [
      ...(single ? landingNotes(single, read ?? [], status) : []),
      ...(status === "pending" ? [PENDING_NOTE] : []),
      ...(status === "enqueued" ? [ENQUEUED_NOTE] : []),
      ...(unmergedBranches ? [BRANCH_KEPT_NOTE] : []),
      ...following.notes,
    ]
    const branchTargets: BranchTarget[] = layers.flatMap((layer, index) =>
      args.delete_branch && after[index]!.state === "merged"
        ? [{ name: layer.head, head_sha: layer.head_sha, cross_repository: layer.cross_repository }]
        : [],
    )

    return {
      ...result,
      method,
      status,
      merged: after.map(layerOf),
      request: outcome.uuid,
      branches: await tidyBranches(target, branchTargets, ctx),
      changed: outcome.sent,
      next: following.next,
      notes,
      errors,
    }
  },
})
