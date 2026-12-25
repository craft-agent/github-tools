import type { BranchPullRequest, ResolvedReference } from "../core/github/branch-work"
import type { FakeGh, GhRule } from "./fake-gh"
import { gqlReply } from "./gql"
import { apiCalls, variable } from "./issue-fixtures"

/** Replies of the branch reads and reference lookups for `octo/hello`, what the code makes of them, and the fake `gh` rules that serve them. */

type Extra = Record<string, unknown>

/** Tokens that each only one of the queries holds. */
export const OVERVIEW = "defaultBranchRef\\{name\\} ref\\("
export const OPEN_FROM = "associatedPullRequests\\("
export const COMMITS = "compare\\(headRef"
export const REFERENCES = "query=query\\{r0:repository"

export const BRANCH = "feat/topic"
export const BRANCH_SHA = "0123456789abcdef0123456789abcdef01234567"

export const rawBranchPull = (number: number, extra: Extra = {}) => ({
  number,
  title: `Pull request ${number}`,
  url: `https://github.com/octo/hello/pull/${number}`,
  isDraft: false,
  baseRefName: "main",
  headRefName: BRANCH,
  isCrossRepository: false,
  stack: null,
  stackEntry: null,
  ...extra,
})

export const branchPull = (number: number, extra: Partial<BranchPullRequest> = {}): BranchPullRequest => ({
  number,
  title: `Pull request ${number}`,
  url: `https://github.com/octo/hello/pull/${number}`,
  draft: false,
  base: "main",
  head: BRANCH,
  stack: null,
  ...extra,
})

/** The branch read of a pushed branch; `extra` replaces fields of the repository, and `null` stands for no repository. */
export const overviewRule = (extra: Extra | null = {}): GhRule => ({
  match: OVERVIEW,
  stdout: gqlReply({
    repository: extra && { defaultBranchRef: { name: "main" }, ref: { target: { oid: BRANCH_SHA } }, ...extra },
  }),
})

/**
 * One page of the open pull requests of a branch's ref. It answers for `branch`,
 * or for any branch when none is given; `next` and `times` are those of
 * `commitsRule`.
 */
export const openFromRule = (
  pulls: unknown[] = [],
  options: { branch?: string; next?: string; times?: number } = {},
): GhRule => ({
  match: options.branch === undefined ? OPEN_FROM : `${OPEN_FROM}.* ref=refs/heads/${options.branch} `,
  times: options.times,
  stdout: gqlReply({
    repository: {
      ref: {
        associatedPullRequests: {
          pageInfo: { hasNextPage: options.next !== undefined, endCursor: options.next ?? null },
          nodes: pulls,
        },
      },
    },
  }),
})

/**
 * One page of the comparison. `total` defaults to the page's length, `next` is
 * the cursor of a following page, and `times` lets a later rule serve it.
 */
export const commitsRule = (
  messages: readonly string[],
  options: { total?: number; next?: string; times?: number } = {},
): GhRule => ({
  match: COMMITS,
  times: options.times,
  stdout: gqlReply({
    repository: {
      ref: {
        compare: {
          commits: {
            totalCount: options.total ?? messages.length,
            pageInfo: { hasNextPage: options.next !== undefined, endCursor: options.next ?? null },
            nodes: messages.map((message) => ({ message })),
          },
        },
      },
    },
  }),
})

export const rawReference = (typename: "Issue" | "PullRequest", number: number, extra: Extra = {}) => ({
  __typename: typename,
  title: `Number ${number}`,
  state: "OPEN",
  url: `https://github.com/octo/hello/${typename === "Issue" ? "issues" : "pull"}/${number}`,
  ...extra,
})

export const reference = (
  kind: ResolvedReference["kind"],
  number: number,
  extra: Partial<ResolvedReference> = {},
): ResolvedReference => ({
  kind,
  title: `Number ${number}`,
  state: "open",
  url: `https://github.com/octo/hello/${kind === "issue" ? "issues" : "pull"}/${number}`,
  ...extra,
})

/** One lookup of references; `data` maps the aliases `r<i>` to their `n<number>` fields. */
export const referencesRule = (data: Extra, times?: number): GhRule => ({
  match: REFERENCES,
  times,
  stdout: gqlReply(data),
})

/** The variable `name` of the first call whose arguments match `token`. */
export const sentTo = (installed: FakeGh, token: string, name: string) =>
  variable(
    apiCalls(installed).find((args) => new RegExp(token).test(args.join(" ")))!,
    name,
  )

/** A reply with GraphQL errors, the way `gh` reports it: exit 1, with whatever `data` came with them. */
export const graphqlErrorRule = (
  match: string,
  errors: { type?: string; path?: (string | number)[] }[],
  data: unknown = null,
): GhRule => ({
  match,
  stdout: JSON.stringify({ data, errors: errors.map((error) => ({ message: "GitHub said no", ...error })) }),
  stderr: "gh: GitHub said no",
  code: 1,
})
