import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { z } from "zod"
import { PIN_PATTERN, defineTool, githubTargets, type ToolSpec } from "../core"
import { resetGhCheck } from "../core/gh"
import { issueComment } from "../core/issues/comment"
import { projectItemConvert } from "../core/projects/item-convert"
import { prMerge } from "../core/pull-requests/merge"
import { releaseDelete } from "../core/releases/release-delete"
import { releasePublish } from "../core/releases/release-publish"
import { rulesetDelete } from "../core/repos/ruleset-delete"
import { runCancel } from "../core/runs/run-cancel"
import { runRerun } from "../core/runs/run-rerun"
import { installFakeGh, type FakeGh, type GhRule } from "../testing/fake-gh"
import { tempRepo } from "../testing/git-repo"
import { ORIGIN, commands, issueHeadingRule, noIssueHeadingRule, sent } from "../testing/write-fixtures"
import { ALL_TOOLS } from "../tools"
import { approvalOf, checkPin } from "./pin"

test("approval resolves a lowercased GitHub repository and its pin rejects a different repository", async () => {
  const spec = defineTool({
    id: "github_issue_comment",
    title: "Comment",
    description: "A test tool.",
    toolset: "issues",
    class: "add",
    input: z.object({ repo: z.string() }),
    output: z.object({}),
    targets: githubTargets({ repo: "repo" }),
    describe: () => ({ facts: [{ label: "Issue", value: "7" }] }),
    execute: async () => ({}),
  })
  const ctx = { cwd: "/work" }
  const approval = await approvalOf(spec, { repo: "Octo/Todo" }, ctx)
  expect(approval.resources).toEqual(["octo/todo"])
  expect(approval.pin).toMatch(PIN_PATTERN)
  await expect(checkPin(spec, { repo: "Octo/Other" }, ctx, approval.pin)).rejects.toMatchObject({ code: "stale" })
})

describe("a comment on an issue", () => {
  const args = { issue: "octo/hello#12", body: "Hi" }
  const cleanups: (() => void)[] = []
  let ctx: { cwd: string }

  beforeEach(() => {
    const cwd = mkdtempSync(join(tmpdir(), "pin-github-"))
    cleanups.push(() => rmSync(cwd, { recursive: true, force: true }))
    ctx = { cwd }
  })

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup()
  })

  function use(...rules: GhRule[]): FakeGh {
    const installed = installFakeGh(rules)
    cleanups.push(installed.restore)
    return installed
  }

  test("that does not exist is refused, and no one is asked", async () => {
    const installed = use(noIssueHeadingRule())
    const approval = await approvalOf(issueComment, args, ctx)
    expect(approval.refused?.code).toBe("not_found")
    expect(approval.resources).toBeUndefined()
    expect(commands(installed)).toEqual([])
  })

  test("that went after the prompt is refused the same way, not as stale", async () => {
    const before = use(issueHeadingRule())
    const { pin } = await approvalOf(issueComment, args, ctx)
    expect(pin).toBeDefined()
    before.restore()
    use(noIssueHeadingRule())
    await expect(checkPin(issueComment, args, ctx, pin)).rejects.toMatchObject({ code: "not_found" })
  })

  test("without gh is refused, and no one is asked", async () => {
    const path = process.env.PATH
    cleanups.push(() => {
      process.env.PATH = path
      resetGhCheck()
    })
    process.env.PATH = ctx.cwd
    resetGhCheck()
    expect((await approvalOf(issueComment, args, ctx)).refused?.code).toBe("gh_missing")
  })
})

describe("a tool whose arguments do not say what it does", () => {
  /** One call of each tool that needs its description. */
  const CALLS: [string, ToolSpec, object][] = [
    ["a merge", prMerge, { pr: "7" }],
    ["a release's publication", releasePublish, { tag: "v1.0.0" }],
    ["a release's deletion", releaseDelete, { tag: "v1.0.0" }],
    ["a ruleset's deletion", rulesetDelete, { ruleset: 7 }],
    ["a re-run", runRerun, { run: "777" }],
    ["a run's cancellation", runCancel, { run: "777" }],
    ["a draft's conversion", projectItemConvert, { item: "PVTI_1" }],
  ]

  const isRead = (args: string[]) =>
    (args[0] === "run" && args[1] === "view") ||
    (args[0] === "api" && !args.some((arg) => /^(POST|PATCH|PUT|DELETE)$|\bmutation\b/.test(arg)))

  test("is one of these", () => {
    const needing = ALL_TOOLS.filter((spec) => spec.needsDescription).map(({ id }) => id)
    expect(CALLS.map(([, { id }]) => id).sort()).toEqual(needing.sort())
  })

  test.each(CALLS)("is refused while GitHub cannot be read, and no one is asked: %s", async (_what, spec, args) => {
    const repo = tempRepo(ORIGIN)
    const installed = installFakeGh([])
    try {
      const approval = await approvalOf(spec, args, { cwd: repo.dir })
      expect(approval.refused?.code).toBe("upstream_error")
      expect(approval.resources).toBeUndefined()
      expect(sent(installed)).not.toEqual([])
      expect(sent(installed).filter((call) => !isRead(call))).toEqual([])
    } finally {
      installed.restore()
      repo.cleanup()
    }
  })
})
