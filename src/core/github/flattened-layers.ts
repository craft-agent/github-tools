import { ToolError } from "../errors"
import { paginate, type Page } from "../gh"
import type { RefContext, RepoName } from "../refs"
import type { MergeState } from "./pull-requests"

/** The layers below a pull request whose stack was taken apart, told from the commits it holds. */

const PAGE_SIZE = 100
/** The most commits GitHub lists of one pull request. */
const MAX_LISTED_COMMITS = 250
const OPEN_PULLS_QUERY = `query($owner:String!,$name:String!,$after:String){repository(owner:$owner,name:$name){pullRequests(states:OPEN,first:${PAGE_SIZE},after:$after){pageInfo{hasNextPage endCursor} nodes{number headRefName headRefOid baseRefName isCrossRepository}}}}`
const PULL_COMMITS_QUERY = `query($owner:String!,$name:String!,$n:Int!,$after:String){repository(owner:$owner,name:$name){pullRequest(number:$n){commits(first:${PAGE_SIZE},after:$after){pageInfo{hasNextPage endCursor} nodes{commit{oid}}}}}}`

type OpenPull = {
  number: number
  headRefName: string
  headRefOid: string
  baseRefName: string
  isCrossRepository: boolean
}
type RawOpenPulls = { repository?: { pullRequests?: Page<OpenPull | null> } | null } | null
type RawPullCommits = {
  repository?: { pullRequest?: { commits?: Page<{ commit: { oid: string } }> } | null } | null
} | null

async function readOpenPulls(repo: RepoName, ctx: RefContext): Promise<OpenPull[]> {
  const { items } = await paginate<OpenPull | null>(
    OPEN_PULLS_QUERY,
    { owner: repo.owner, name: repo.name },
    (data: RawOpenPulls) => data?.repository?.pullRequests,
    // A list cut short would silently lose layers, so every page is read.
    { cwd: ctx.cwd, signal: ctx.signal, limit: Number.POSITIVE_INFINITY },
  )
  return items.filter((pull): pull is OpenPull => pull !== null)
}

/** The commits of a pull request, oldest first. */
async function readPullCommits(repo: RepoName, number: number, ctx: RefContext): Promise<string[]> {
  const { items } = await paginate<{ commit: { oid: string } }>(
    PULL_COMMITS_QUERY,
    { owner: repo.owner, name: repo.name, n: number },
    (data: RawPullCommits) => data?.repository?.pullRequest?.commits,
    { cwd: ctx.cwd, signal: ctx.signal },
  )
  return items.map((node) => node.commit.oid)
}

/**
 * The pull requests among `pulls` whose head is one of `commits` and that lead
 * to the base of `top`, directly or through one another; a pull request into
 * any other branch is no layer. Bottom to top, by the age of their head commit.
 */
function heldBelow(top: MergeState, pulls: readonly OpenPull[], commits: readonly string[]): number[] {
  const positions = new Map(commits.map((oid, position) => [oid, position]))
  let rest = pulls.filter((pull) => pull.headRefOid !== top.head_sha && positions.has(pull.headRefOid))
  const bases = new Set([top.base])
  const layers: OpenPull[] = []
  for (;;) {
    const next = rest.filter((pull) => bases.has(pull.baseRefName))
    if (next.length === 0) break
    rest = rest.filter((pull) => !bases.has(pull.baseRefName))
    for (const pull of next) bases.add(pull.headRefName)
    layers.push(...next)
  }
  // The sort is stable: of two layers at one commit, the one found first, the lower one, stays first.
  return layers.sort((a, b) => positions.get(a.headRefOid)! - positions.get(b.headRefOid)!).map((pull) => pull.number)
}

/**
 * The open pull requests below `top`, which is in no native stack, bottom to
 * top; `[]` when there are none. It serves a call that was cut off after the top
 * layer was moved to the trunk, so the layers are those whose commits it holds.
 * While `top` is still based on the branch of an open pull request, and when it
 * holds more commits than GitHub lists, they cannot be told: `invalid_argument`.
 */
export async function flattenedLayersBelow(top: MergeState, repo: RepoName, ctx: RefContext): Promise<number[]> {
  const pulls = (await readOpenPulls(repo, ctx)).filter((pull) => !pull.isCrossRepository && pull.number !== top.number)
  const label = `${repo.full}#${top.number}`
  const under = pulls.find((pull) => pull.headRefName === top.base)
  if (under) {
    throw new ToolError(
      "invalid_argument",
      `${label} is in no stack, and its base ${top.base} is the head branch of #${under.number}; join them with github_stack_link first, or leave with_lower_layers out to merge it into ${top.base}.`,
    )
  }
  if (!pulls.some((pull) => pull.baseRefName === top.base)) return []
  const commits = await readPullCommits(repo, top.number, ctx)
  if (commits.length >= MAX_LISTED_COMMITS) {
    throw new ToolError(
      "invalid_argument",
      `${label} has too many commits for GitHub to list them all, so its layers cannot be told; set the bases with github_pr_edit and join them with github_stack_link first.`,
    )
  }
  return heldBelow(top, pulls, commits)
}
