import { z } from "zod"
import { ToolError } from "../errors"
import {
  branchPullRequestSchema,
  MAX_BRANCH_COMMITS,
  readBranchCommits,
  readBranchOverview,
  readOpenPullRequestsFrom,
  resolveReferences,
  type ResolvedReference,
} from "../github/branch-work"
import { searchIssues } from "../github/issues"
import { searchPullRequests } from "../github/pull-requests"
import type { RefContext, RepoName } from "../refs"
import { issueKey } from "./closes"
import { branchWords, findReferences, REFERENCE_SOURCES, type FoundReference } from "./references"

/** What a pushed branch refers to, for the moment before its pull request is opened. */

const MAX_REFERENCES = 100
const MAX_CANDIDATES = 10
const MAX_SEARCH_RESULTS = 100

const referenceSchema = z.object({
  repo: z.string().describe("owner/name."),
  number: z.number().int(),
  kind: z.enum(["issue", "pull_request"]).nullable().describe("null when GitHub does not show it: missing or hidden."),
  title: z.string().nullable(),
  state: z.string().nullable(),
  url: z.string().nullable(),
  sources: z.array(z.enum(REFERENCE_SOURCES)).describe("Where the branch names it."),
})

const candidateSchema = z.object({ number: z.number().int(), title: z.string(), url: z.string() })

export const branchSchema = z.object({
  head: z.string(),
  head_sha: z.string(),
  base: z.string(),
  commits: z.number().int().describe("How many commits the branch has and its base does not."),
  commits_truncated: z
    .boolean()
    .describe(`More than ${MAX_BRANCH_COMMITS} commits, so only the oldest were read for references.`),
  closes: z.array(referenceSchema).describe("References a commit message closes."),
  mentions: z.array(referenceSchema).describe("References that are only named."),
  references_truncated: z.boolean().describe(`More than ${MAX_REFERENCES} references, so some are left out.`),
  open: z.array(branchPullRequestSchema).describe("Open pull requests from this branch."),
  below: z
    .array(branchPullRequestSchema)
    .describe("Open pull requests whose head is the base: the layer a new pull request into this base is stacked on."),
  candidates: z
    .object({
      words: z
        .string()
        .nullable()
        .describe("The search words that ran; null when the branch name gave none, and then nothing was searched."),
      issues: z.array(candidateSchema),
      pull_requests: z.array(candidateSchema),
      truncated: z.boolean().describe("More matched than are listed, in either list."),
    })
    .describe("Search hits to confirm with a person, never links."),
})

export type BranchReferences = z.output<typeof branchSchema>
export type BranchOptions = { head: string; base?: string; words?: string }

type Candidate = z.output<typeof candidateSchema>

function described(found: FoundReference, resolved: ResolvedReference | null): z.output<typeof referenceSchema> {
  return {
    repo: found.repo.full,
    number: found.number,
    kind: resolved?.kind ?? null,
    title: resolved?.title ?? null,
    state: resolved?.state ?? null,
    url: resolved?.url ?? null,
    sources: found.sources,
  }
}

/** The first `MAX_CANDIDATES` hits that are not `excluded`, and whether more matched. */
function listed(hits: readonly Candidate[], truncated: boolean, excluded: ReadonlySet<number>) {
  const left = hits.filter((hit) => !excluded.has(hit.number))
  return {
    rows: left.slice(0, MAX_CANDIDATES).map(({ number, title, url }) => ({ number, title, url })),
    truncated: truncated || left.length > MAX_CANDIDATES,
  }
}

/** The open issues and pull requests that match `words`, without the numbers already known from elsewhere. */
async function searchCandidates(
  repo: RepoName,
  words: string | null,
  excluded: ReadonlySet<number>,
  ctx: RefContext,
): Promise<BranchReferences["candidates"]> {
  if (words === null) return { words, issues: [], pull_requests: [], truncated: false }
  const limit = Math.min(MAX_CANDIDATES + excluded.size, MAX_SEARCH_RESULTS)
  const query = (type: "issue" | "pr") => `repo:${repo.full} is:${type} state:open ${words}`
  const [issueHits, pullHits] = await Promise.all([
    searchIssues(query("issue"), limit, ctx),
    searchPullRequests(query("pr"), limit, ctx),
  ])
  const issues = listed(issueHits.issues, issueHits.truncated, excluded)
  const pulls = listed(pullHits.pull_requests, pullHits.truncated, excluded)
  return { words, issues: issues.rows, pull_requests: pulls.rows, truncated: issues.truncated || pulls.truncated }
}

/**
 * The references a pushed branch names, its open pull requests, the ones below
 * its base and the open issues and pull requests that may be about it. The base
 * is `options.base`, else that of the branch's only open pull request, else the
 * default branch.
 */
export async function branchReferences(
  repo: RepoName,
  options: BranchOptions,
  ctx: RefContext,
): Promise<BranchReferences> {
  const { head } = options
  const [{ head_sha, default_branch }, open] = await Promise.all([
    readBranchOverview(repo, head, ctx),
    readOpenPullRequestsFrom(repo, head, ctx),
  ])
  const base = options.base ?? (open.length === 1 ? open[0]!.base : default_branch)
  if (base === null) throw new ToolError("invalid_argument", `${repo.full} has no default branch; pass base.`)
  if (base === head) {
    throw new ToolError(
      "invalid_argument",
      `head and base are both ${head}; pass the branch the pull request goes into as base.`,
    )
  }

  const [commits, below] = await Promise.all([
    readBranchCommits(repo, base, head_sha, ctx),
    base === default_branch ? [] : readOpenPullRequestsFrom(repo, base, ctx),
  ])

  const found = findReferences(commits.messages, head, repo)
  const ownPulls = new Set(open.map((pull) => issueKey(repo.full, pull.number)))
  const mentions = found.mentions.filter((ref) => !ownPulls.has(issueKey(ref.repo.full, ref.number)))
  const all = [...found.closes, ...mentions]
  const kept = all.slice(0, MAX_REFERENCES)
  const closing = Math.min(found.closes.length, MAX_REFERENCES)

  const excluded = new Set([
    ...[...found.closes, ...found.mentions].filter((ref) => ref.repo.full === repo.full).map((ref) => ref.number),
    ...[...open, ...below].map((pull) => pull.number),
  ])
  const words = options.words ?? (branchWords(head).join(" OR ") || null)

  const [resolved, candidates] = await Promise.all([
    resolveReferences(repo, kept, ctx),
    searchCandidates(repo, words, excluded, ctx),
  ])
  const references = kept.map((ref, index) => described(ref, resolved[index]!))

  return {
    head,
    head_sha,
    base,
    commits: commits.total,
    commits_truncated: commits.truncated,
    closes: references.slice(0, closing),
    mentions: references.slice(closing),
    references_truncated: all.length > kept.length,
    open,
    below,
    candidates,
  }
}
