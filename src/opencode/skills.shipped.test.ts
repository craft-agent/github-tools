import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { brokenLinks, proseOf } from "./skills.shipped.testing"

/** The folder of the skills the package ships. */
const SKILLS_DIR = fileURLToPath(new URL("../../skills/", import.meta.url))

/** How the name of a Markdown file ends. */
const MARKDOWN_ENDING = ".md"

/** A skill whose `SKILL.md` links to a reference of its own. */
const SKILL_WITH_REFERENCE = "github-planning"

/** That link's target, as the `SKILL.md` writes it. */
const ITS_REFERENCE = "references/changing-a-plan.md"

/** Every file of the skills, by its path. */
const files = readdirSync(SKILLS_DIR, { recursive: true, encoding: "utf8" })
  .map((name) => join(SKILLS_DIR, name))
  .filter((path) => statSync(path).isFile())

/** A path of the skills as a failed test names it: from their folder on. */
const inSkills = (path: string) => relative(SKILLS_DIR, path)

describe("every file of the skills", () => {
  test("keeps its links inside its skill, to files and headings that are there", () => {
    const markdown = files.filter((path) => path.endsWith(MARKDOWN_ENDING))
    expect(markdown.length).toBeGreaterThan(0)
    const broken = markdown.flatMap((path) => {
      const skillDir = join(SKILLS_DIR, inSkills(path).split(sep)[0]!)
      return brokenLinks(path, skillDir).map((problem) => `${inSkills(path)}: ${problem}`)
    })
    expect(broken).toEqual([])
  })

  test("reads a link that is there: a skill copied without its reference is found broken", () => {
    const dir = mkdtempSync(join(tmpdir(), "skill-links-"))
    try {
      const copy = join(dir, "SKILL.md")
      writeFileSync(copy, readFileSync(join(SKILLS_DIR, SKILL_WITH_REFERENCE, "SKILL.md")))
      expect(brokenLinks(copy, dir)).toContain(`${ITS_REFERENCE}: no such file`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("the link check", () => {
  /** The directory of the test, made for each and removed after it. */
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "skill-links-"))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  /** Writes a Markdown file of these lines into the directory of the test, and gives its path. */
  function markdown(name: string, ...lines: string[]): string {
    const path = join(dir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, lines.join("\n"))
    return path
  }

  test("reads links outside code only", () => {
    expect(proseOf("[a](b.md)\n```md\n[c](d.md)\n```\n`[e](f.md)` [g](h.md#i)")).toBe("[a](b.md)\n [g](h.md#i)")
  })

  test("finds a missing file", () => {
    const page = markdown("page.md", "[gone](missing.md)")
    expect(brokenLinks(page, dir)).toEqual(["missing.md: no such file"])
  })

  test("finds a missing heading, in another file and in the same one", () => {
    markdown("other.md", "# Other")
    const page = markdown("page.md", "# Page", "[wrong](other.md#nope) [same](#page) [self](#nowhere)")
    expect(brokenLinks(page, dir)).toEqual(["other.md#nope: no such heading", "#nowhere: no such heading"])
  })

  test("finds a link that leaves the folder, also to a file that is there", () => {
    markdown("b/x.md", "# X")
    const page = markdown("a/page.md", "[out](../b/x.md) [in](page.md)")
    expect(brokenLinks(page, join(dir, "a"))).toEqual(["../b/x.md: leaves the skill's folder"])
  })

  test("does not follow a link to the web", () => {
    const page = markdown("page.md", "[web](https://example.com/x.md#y) [mail](mailto:a@b.c) [proto](//example.com/x)")
    expect(brokenLinks(page, dir)).toEqual([])
  })

  test("numbers a repeated heading, and drops a heading's code marks and punctuation", () => {
    markdown("other.md", "## Same", "## Same", "### `rule_id`, twice?", "```", "# Fenced", "```")
    const page = markdown("page.md", "[a](other.md#same-1) [b](other.md#rule_id-twice) [c](other.md#fenced)")
    expect(brokenLinks(page, dir)).toEqual(["other.md#fenced: no such heading"])
  })
})
