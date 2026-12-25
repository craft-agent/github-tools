import type { IssueRef } from "../github/issue-refs"
import { isGitHubHost, parseRepo, type RepoName } from "../refs"
import { MAX_SEARCH_OPERATORS } from "../search"
import { CLOSING_KEYWORD, issueKey } from "./closes"

/** Issue and pull request references in commit messages and a branch name, and the search words a branch name gives. */

/** Where a reference was found. */
export const REFERENCE_SOURCES = ["commit", "branch_name"] as const
export type ReferenceSource = (typeof REFERENCE_SOURCES)[number]
/** A referenced issue or pull request, with every place that names it. */
export type FoundReference = IssueRef & { sources: ReferenceSource[] }
/** The references a merge would close, and the ones that are only named. */
export type FoundReferences = { closes: FoundReference[]; mentions: FoundReference[] }

/** At most 9 digits, so a number fits the GraphQL `Int` of the request that resolves it. */
const NUMBER = String.raw`[1-9]\d{0,8}`

/** What may not follow a number: a word character, or the decimals of `1.2`. */
const NUMBER_END = String.raw`(?!\w|\.\d)`

/**
 * One scan for every form of a reference in a message, so that a URL or a
 * qualified reference is consumed whole and never read again as a bare number.
 * The lookbehind lets a match start only at the head of a word or path, which
 * also keeps the scan of a long message linear. A URL matches up to where an
 * issue URL ends; any other URL goes on to its `urlEnd`.
 */
const MESSAGE_REFERENCE = new RegExp(
  String.raw`(?<closing>\b${CLOSING_KEYWORD}:?[ \t]+)?(?:(?<url>https?://[\w.~:/?#@!$&*+=%-]*)|(?<![\w./&-])(?:(?<prefix>[\w./-]*)#(?<number>${NUMBER})|GH-(?<gh>${NUMBER}))${NUMBER_END})`,
  "gi",
)

/** What ends a URL that is no GitHub issue or pull request URL. */
const URL_STOP = /[\s<>"`、。「」（）]/

const ISSUE_URL = new RegExp(
  String.raw`^https?://([^/?#]+)/([^/?#]+)/([^/?#]+)/(?:issues|pull)/(${NUMBER})${NUMBER_END}`,
  "i",
)

/**
 * The number a branch name segment is about: at its start, or after `issue`,
 * `issues` or `gh`. A whole number after it means a date or a version.
 */
const BRANCH_NUMBER = new RegExp(String.raw`^(?:(?:issues?|gh)[-_])?(${NUMBER})(?![^-_])(?![-_]\d+(?![^-_]))`, "i")

/** The words of one search: an `OR` stands between each two, so one more than the operators it takes. */
const MAX_BRANCH_WORDS = MAX_SEARCH_OPERATORS + 1

/** Branch type prefixes and housekeeping words, which say nothing about what a branch changes. */
const HOUSEKEEPING_WORDS = [
  "feat",
  "feature",
  "fix",
  "bugfix",
  "hotfix",
  "chore",
  "docs",
  "doc",
  "refactor",
  "test",
  "tests",
  "ci",
  "build",
  "perf",
  "style",
  "release",
  "task",
  "issue",
  "issues",
  "gh",
  "wip",
]

/** English words too common to search for, the search operators among them. */
const STOP_WORDS = [
  "a",
  "an",
  "the",
  "and",
  "or",
  "not",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "from",
  "by",
  "at",
  "as",
  "is",
  "it",
]

const IGNORED_WORDS = new Set([...HOUSEKEEPING_WORDS, ...STOP_WORDS])

const WORD_SEPARATOR = /[^\p{L}\p{N}]+/u
const WHOLE_NUMBER = /^\p{N}+$/u
/** The name of a stack's layer, as in `12-slug/l1`. */
const LAYER_NAME = /^l\d+$/

function readRepo(text: string): RepoName | undefined {
  try {
    return parseRepo(text)
  } catch {
    return undefined
  }
}

function urlReference(url: string): IssueRef | undefined {
  const [, host, owner, name, number] = ISSUE_URL.exec(url) ?? []
  if (host === undefined || !isGitHubHost(host)) return undefined
  const repo = readRepo(`${owner}/${name}`)
  return repo && { repo, number: Number(number) }
}

/**
 * Where a URL that goes on at `from` ends, so that nothing in it, such as a
 * `(bar)#12` or a non-ASCII path, is read as a reference. A `)` the URL did not
 * open ends it too: that one closes a Markdown link or a remark around it.
 */
function urlEnd(message: string, from: number): number {
  let open = 0
  let at = from
  for (; at < message.length && !URL_STOP.test(message[at]!); at++) {
    if (message[at] === "(") open++
    else if (message[at] === ")" && --open < 0) break
  }
  return at
}

/** What a match of `MESSAGE_REFERENCE` names; a bare form means `ownRepo`. */
function messageReference(groups: Record<string, string | undefined>, ownRepo: RepoName): IssueRef | undefined {
  if (groups.url !== undefined) return urlReference(groups.url)
  const repo = groups.prefix ? readRepo(groups.prefix) : ownRepo
  return repo && { repo, number: Number(groups.number ?? groups.gh) }
}

/**
 * The references in `messages` and in `branch`, each listed once, in the order
 * of first appearance. One that any message closes is in `closes` only. `repo`
 * is the repository a bare number means.
 */
export function findReferences(messages: readonly string[], branch: string, repo: RepoName): FoundReferences {
  const found = new Map<string, { reference: FoundReference; closing: boolean }>()
  const add = (issue: IssueRef, source: ReferenceSource, closing: boolean) => {
    const key = issueKey(issue.repo.full, issue.number)
    let entry = found.get(key)
    if (!entry) {
      const isOwn = issue.repo.full.toLowerCase() === repo.full.toLowerCase()
      entry = { reference: { repo: isOwn ? repo : issue.repo, number: issue.number, sources: [] }, closing: false }
      found.set(key, entry)
    }
    entry.closing ||= closing
    if (!entry.reference.sources.includes(source)) entry.reference.sources.push(source)
  }

  for (const message of messages) {
    const scan = new RegExp(MESSAGE_REFERENCE)
    for (let match = scan.exec(message); match; match = scan.exec(message)) {
      const groups = match.groups!
      const issue = messageReference(groups, repo)
      if (issue) add(issue, "commit", groups.closing !== undefined)
      else if (groups.url !== undefined) {
        scan.lastIndex = urlEnd(message, scan.lastIndex)
      }
    }
  }
  for (const segment of branch.split("/")) {
    const number = BRANCH_NUMBER.exec(segment)?.[1]
    if (number !== undefined) add({ repo, number: Number(number) }, "branch_name", false)
  }

  const entries = [...found.values()]
  return {
    closes: entries.filter((entry) => entry.closing).map((entry) => entry.reference),
    mentions: entries.filter((entry) => !entry.closing).map((entry) => entry.reference),
  }
}

/** The words of a branch name worth searching issues for. */
export function branchWords(branch: string): string[] {
  const words = branch
    .split(WORD_SEPARATOR)
    .map((word) => word.toLowerCase())
    .filter(
      (word) => [...word].length > 1 && !WHOLE_NUMBER.test(word) && !LAYER_NAME.test(word) && !IGNORED_WORDS.has(word),
    )
  return [...new Set(words)].slice(0, MAX_BRANCH_WORDS)
}
