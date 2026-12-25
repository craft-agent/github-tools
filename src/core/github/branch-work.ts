import { z } from "zod"
import { ToolError, isToolError } from "../errors"
import { GraphQLToolError, graphql, lit, paginate, type GraphQLErrorEntry, type Page, type Vars } from "../gh"
import { shortSha, type RefContext, type RepoName } from "../refs"
import type { IssueRef } from "./issue-refs"
import { stateWord } from "./issues"
import { pullRequestDetailSchema } from "./pull-requests"
import { repositoryNotFound } from "./repository"

/** What a pushed branch holds, the open pull requests around it, and what issue and pull request references name. */

const MAX_OPEN_PULL_REQUESTS_PAGE = 100
const MAX_COMMITS_PAGE = 100
const MAX_REFERENCES_PER_QUERY = 100
export const MAX_BRANCH_COMMITS = 250
/** The GraphQL error types that only say the viewer is not shown something of a repository other than the call's. */
const HIDDEN_REFERENCE_TYPES: readonly string[] = ["NOT_FOUND", "FORBIDDEN"]

export const branchPullRequestSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  url: z.string(),
  draft: z.boolean(),
  base: z.string(),
  head: z.string(),
  stack: pullRequestDetailSchema.shape.stack,
})

export type BranchPullRequest = z.output<typeof branchPullRequestSchema>
export type BranchOverview = { head_sha: string; default_branch: string | null }

export type BranchCommits = { total: number; messages: string[]; truncated: boolean }
export type ResolvedReference = { kind: "issue" | "pull_request"; title: string; state: string; url: string }

type RawBranchPull = {
  number: number
  title: string
  url: string
  isDraft: boolean
  baseRefName: string
  headRefName: string
  isCrossRepository: boolean
  stack?: { number: number; size: number } | null
  stackEntry?: { position: number } | null
}
type RawOpenPulls = {
  repository?: { ref?: { associatedPullRequests: Page<RawBranchPull | null> } | null } | null
} | null
type RawOverview = {
  defaultBranchRef?: { name: string } | null
  ref?: { target?: { oid: string } | null } | null
}
type RawCommits = { totalCount: number; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
type RawComparison = {
  repository?: {
    ref?: { compare?: { commits: RawCommits & { nodes: { message: string }[] } } | null } | null
  } | null
} | null
type RawReference = { __typename: string; title: string; state: string; url: string }
type RawReferences = Record<string, Record<string, RawReference | null> | null>

const OVERVIEW_QUERY = `query($owner:String!,$name:String!,$ref:String!){repository(owner:$owner,name:$name){defaultBranchRef{name} ref(qualifiedName:$ref){target{oid}}}}`
const OPEN_FROM_QUERY = `query($owner:String!,$name:String!,$ref:String!,$first:Int!,$after:String){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){associatedPullRequests(states:OPEN,first:$first,after:$after){pageInfo{hasNextPage endCursor} nodes{number title url isDraft baseRefName headRefName isCrossRepository stack{number size} stackEntry{position}}}}}}`
const COMMITS_QUERY = `query($owner:String!,$name:String!,$ref:String!,$head:String!,$first:Int!,$after:String){repository(owner:$owner,name:$name){ref(qualifiedName:$ref){compare(headRef:$head){commits(first:$first,after:$after){totalCount pageInfo{hasNextPage endCursor} nodes{message}}}}}}`

const qualifiedBranch = (branch: string): string => `refs/heads/${branch}`

/** The `repository` of a query that selects it with `$owner` and `$name`; one that is missing or hidden is `not_found`. */
async function readRepository<T>(query: string, repo: RepoName, vars: Vars, ctx: RefContext): Promise<T> {
  let data: { repository?: T | null } | null
  try {
    data = await graphql(query, { owner: repo.owner, name: repo.name, ...vars }, ctx)
  } catch (error) {
    if (isToolError(error) && error.code === "not_found") throw repositoryNotFound(repo.full, error)
    throw error
  }
  if (!data?.repository) throw repositoryNotFound(repo.full)
  return data.repository
}

/**
 * The pull requests of a ref that go into its own repository. A cross-repository
 * one goes into another (a fork that pulls the branch in), so its number belongs
 * to that repository.
 */
function ownPullRequests(pulls: readonly (RawBranchPull | null)[]): BranchPullRequest[] {
  return pulls.flatMap((pull) =>
    pull && !pull.isCrossRepository
      ? [
          {
            number: pull.number,
            title: pull.title,
            url: pull.url,
            draft: pull.isDraft,
            base: pull.baseRefName,
            head: pull.headRefName,
            stack:
              pull.stack && pull.stackEntry
                ? { number: pull.stack.number, position: pull.stackEntry.position, size: pull.stack.size }
                : null,
          },
        ]
      : [],
  )
}

/** The head commit of a pushed branch and the repository's default branch, in one read. */
export async function readBranchOverview(repo: RepoName, head: string, ctx: RefContext): Promise<BranchOverview> {
  const repository = await readRepository<RawOverview>(OVERVIEW_QUERY, repo, { ref: qualifiedBranch(head) }, ctx)
  const sha = repository.ref?.target?.oid
  if (!sha) throw new ToolError("not_found", `Branch "${head}" is not on ${repo.full}; push it first.`)
  return { head_sha: sha, default_branch: repository.defaultBranchRef?.name ?? null }
}

/** The open pull requests of the repository whose head is its branch `head`; none for a branch that is not there. */
export async function readOpenPullRequestsFrom(
  repo: RepoName,
  head: string,
  ctx: RefContext,
): Promise<BranchPullRequest[]> {
  let missing: ToolError | undefined
  const pick = (data: RawOpenPulls) => {
    if (!data?.repository) missing = repositoryNotFound(repo.full)
    return data?.repository?.ref?.associatedPullRequests
  }
  let page: { items: (RawBranchPull | null)[] }
  try {
    page = await paginate<RawBranchPull | null>(
      OPEN_FROM_QUERY,
      { owner: repo.owner, name: repo.name, ref: qualifiedBranch(head), first: MAX_OPEN_PULL_REQUESTS_PAGE },
      pick,
      { cwd: ctx.cwd, signal: ctx.signal },
    )
  } catch (error) {
    if (isToolError(error) && error.code === "not_found") throw repositoryNotFound(repo.full, error)
    throw error
  }
  if (missing) throw missing
  return ownPullRequests(page.items)
}

/** The messages of the commits `headSha` has and the branch `base` does not, oldest first, at most MAX_BRANCH_COMMITS. */
export async function readBranchCommits(
  repo: RepoName,
  base: string,
  headSha: string,
  ctx: RefContext,
): Promise<BranchCommits> {
  const commitNotFound = (cause?: unknown): ToolError =>
    new ToolError(
      "not_found",
      `Commit ${shortSha(headSha)} could not be compared with "${base}" in ${repo.full}: it was not found, or the viewer cannot see it.`,
      { cause },
    )
  let total = 0
  let missing: ToolError | undefined
  const pick = (data: RawComparison) => {
    const repository = data?.repository
    const comparison = repository?.ref?.compare
    if (comparison) {
      total = comparison.commits.totalCount
      return comparison.commits
    }
    if (!repository) missing = repositoryNotFound(repo.full)
    else if (!repository.ref) missing = new ToolError("not_found", `Base branch "${base}" is not on ${repo.full}.`)
    else missing = commitNotFound()
    return null
  }
  let page: { items: { message: string }[]; truncated: boolean }
  try {
    page = await paginate<{ message: string }>(
      COMMITS_QUERY,
      { owner: repo.owner, name: repo.name, ref: qualifiedBranch(base), head: headSha, first: MAX_COMMITS_PAGE },
      pick,
      { cwd: ctx.cwd, signal: ctx.signal, limit: MAX_BRANCH_COMMITS },
    )
  } catch (error) {
    if (!isToolError(error) || error.code !== "not_found") throw error
    // A reply that still holds the repository failed further down, at the head commit.
    const found = error instanceof GraphQLToolError && (error.data as RawComparison)?.repository
    throw found ? commitNotFound(error) : repositoryNotFound(repo.full, error)
  }
  if (missing) throw missing
  return { total, messages: page.items.map((commit) => commit.message), truncated: page.truncated }
}

const referenceKey = ({ repo, number }: IssueRef): string => `${repo.full.toLowerCase()}#${number}`

const repositoryAlias = (index: number): string => `r${index}`

const numberAlias = (number: number): string => `n${number}`

/**
 * Whether a lookup error only says the viewer is not shown what it names.
 * `repositories` holds the references of each repository alias. Of the call's
 * own repository only a number may be missing: anything else there means the
 * lookup could not look.
 */
function isHiddenReference(
  { type, path }: GraphQLErrorEntry,
  own: RepoName,
  repositories: readonly (readonly IssueRef[])[],
): boolean {
  if (type === undefined || !Array.isArray(path)) return false
  const [first, second] = path as unknown[]
  const group = repositories.find((_, index) => first === repositoryAlias(index))
  if (!group) return false
  if (group[0]!.repo.full.toLowerCase() !== own.full.toLowerCase()) return HIDDEN_REFERENCE_TYPES.includes(type)
  return type === "NOT_FOUND" && group.some(({ number }) => second === numberAlias(number))
}

/** One query over at most `MAX_REFERENCES_PER_QUERY` distinct references: what each names, by `referenceKey`. */
async function readReferences(
  own: RepoName,
  refs: readonly IssueRef[],
  ctx: RefContext,
): Promise<Map<string, ResolvedReference | null>> {
  const byRepository = new Map<string, IssueRef[]>()
  for (const ref of refs) {
    const key = ref.repo.full.toLowerCase()
    byRepository.set(key, [...(byRepository.get(key) ?? []), ref])
  }
  const repositories = [...byRepository.values()]
  const fields = repositories.map((group, index) => {
    const { owner, name } = group[0]!.repo
    const items = group.map(
      ({ number }) =>
        `${numberAlias(number)}:issueOrPullRequest(number:${number}){__typename ... on Issue{title state url} ... on PullRequest{title state url}}`,
    )
    return `${repositoryAlias(index)}:repository(owner:${lit(owner)},name:${lit(name)}){${items.join(" ")}}`
  })
  let data: RawReferences
  try {
    data = await graphql<RawReferences>(`query{${fields.join(" ")}}`, {}, ctx)
  } catch (error) {
    const hidden =
      error instanceof GraphQLToolError &&
      error.graphqlErrors.every((entry) => isHiddenReference(entry, own, repositories))
    if (!hidden || !error.data) throw error
    data = error.data as RawReferences
  }
  return new Map(
    repositories.flatMap((group, index) =>
      group.map((ref) => {
        const found = data[repositoryAlias(index)]?.[numberAlias(ref.number)]
        const resolved: ResolvedReference | null = found
          ? {
              kind: found.__typename === "PullRequest" ? "pull_request" : "issue",
              title: found.title,
              state: stateWord(found.state),
              url: found.url,
            }
          : null
        return [referenceKey(ref), resolved] as const
      }),
    ),
  )
}

/**
 * What each reference names, in the order given; null for one GitHub does not
 * show the viewer. `own` is the repository the call is about: a number missing
 * from it reads null, and any other refusal there is thrown.
 */
export async function resolveReferences(
  own: RepoName,
  refs: readonly IssueRef[],
  ctx: RefContext,
): Promise<(ResolvedReference | null)[]> {
  const distinct = [...new Map(refs.map((ref) => [referenceKey(ref), ref])).values()]
  const resolved = new Map<string, ResolvedReference | null>()
  for (let start = 0; start < distinct.length; start += MAX_REFERENCES_PER_QUERY) {
    const chunk = distinct.slice(start, start + MAX_REFERENCES_PER_QUERY)
    for (const [key, value] of await readReferences(own, chunk, ctx)) resolved.set(key, value)
  }
  return refs.map((ref) => resolved.get(referenceKey(ref)) ?? null)
}
