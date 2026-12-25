import { afterEach, describe, expect, test } from "bun:test"
import { parseRepo } from "../refs"
import { branchWords, findReferences, type FoundReference } from "./references"

const OWN = parseRepo("octo/hello")

/** `owner/name#12`, so a table can name what was found. */
const labels = (found: FoundReference[]) => found.map((issue) => `${issue.repo.full}#${issue.number}`)

const inMessage = (message: string) => {
  const found = findReferences([message], "main", OWN)
  return { closes: labels(found.closes), mentions: labels(found.mentions) }
}

describe("the forms of a reference in a message", () => {
  test.each([
    ["#12", "octo/hello#12"],
    ["(#12).", "octo/hello#12"],
    ["#12を修正", "octo/hello#12"],
    ["対応#12", "octo/hello#12"],
    ["GH-12", "octo/hello#12"],
    ["gh-12-slug", "octo/hello#12"],
    ["#123456789", "octo/hello#123456789"],
    ["other/thing#12", "other/thing#12"],
    ["see other/thing.js#12.", "other/thing.js#12"],
    ["gh-5/repo#3", "gh-5/repo#3"],
    ["https://github.com/other/thing/issues/12", "other/thing#12"],
    ["http://GitHub.com/other/thing/pull/12", "other/thing#12"],
    ["<https://github.com/other/thing/issues/12#issuecomment-1>", "other/thing#12"],
    ["[it](https://github.com/other/thing/pull/12/files)", "other/thing#12"],
    ["https://github.com/other/thing/pull/12?x=#13", "other/thing#12"],
    ["https://github.com/other/thing/issues/12。", "other/thing#12"],
    ["see #12. Then", "octo/hello#12"],
    ["GH-12.", "octo/hello#12"],
    ["https://github.com/other/thing/issues/12.", "other/thing#12"],
  ])("reads %s", (message, expected) => {
    expect(inMessage(message)).toEqual({ closes: [], mentions: [expected] })
  })

  test.each([
    "foo#12",
    "&#39;",
    "a/b/c#12",
    "owner/..#1",
    "-owner/repo#1",
    "#12abc",
    "#12_",
    "#0",
    "#012",
    "#1234567890",
    "GH-012",
    "GH-12abc",
    "fix/gh-12",
    "https://example.com/o/r/issues/12",
    "https://example.com/page#12",
    "https://example.com/?#12",
    "https://github.com/o/r",
    "https://github.com/o/r#12",
    "https://github.com/o/../issues/12",
    "https://github.com/o/r/issues/012",
    "https://github.com/o/r/issues/12abc",
    "https://github.com/o/r/issues/1234567890",
    "#1.2",
    "GH-1.2",
    "o/r#1.2",
    "https://github.com/o/r/issues/12.34",
    "See https://example.com/wiki/Foo_(bar)#12",
    "https://example.com/ページ#12",
    "https://example.com/a[b]#12",
    "https://github.com/o/r/wiki/Foo_(bar)#12",
    "https://example.com/o/r/issues/12(x)#13",
    "https://example.com/?q='o/r#1',GH-2",
    "https://example.com/a(b#12",
    "https://example.com/a((b)c)#12",
  ])("finds nothing in %s", (message) => {
    expect(inMessage(message)).toEqual({ closes: [], mentions: [] })
  })

  test.each([
    ["#1,https://github.com/o/r/issues/2,#3;GH-4", ["octo/hello#1", "o/r#2", "octo/hello#3", "octo/hello#4"]],
    ["https://github.com/o/r/issues/3、#4", ["o/r#3", "octo/hello#4"]],
    ["(https://github.com/o/r/issues/3),#4", ["o/r#3", "octo/hello#4"]],
    ["（https://example.com/a）#4", ["octo/hello#4"]],
    ["<https://example.com/a>#4 `https://example.com/b`#5", ["octo/hello#4", "octo/hello#5"]],
    ["https://example.com/a_(b) #4", ["octo/hello#4"]],
    ["[docs](https://example.com/page),#4", ["octo/hello#4"]],
    ["(https://example.com/a_(b)#3) (#4)", ["octo/hello#4"]],
  ])("reads the references around a URL in %s", (message, expected) => {
    expect(inMessage(message).mentions).toEqual(expected)
  })

  describe("on a GitHub Enterprise host", () => {
    const before = process.env.GH_HOST
    afterEach(() => {
      if (before === undefined) delete process.env.GH_HOST
      else process.env.GH_HOST = before
    })

    test("accepts its URLs", () => {
      process.env.GH_HOST = "github.example.com"
      expect(inMessage("https://github.example.com/o/r/issues/2").mentions).toEqual(["o/r#2"])
    })
  })
})

describe("closing keywords", () => {
  test.each([
    ["Closes #1", "octo/hello#1"],
    ["close #1", "octo/hello#1"],
    ["CLOSED #1", "octo/hello#1"],
    ["fix\t#1", "octo/hello#1"],
    ["fixes: other/thing#2", "other/thing#2"],
    ["Fixed  GH-3", "octo/hello#3"],
    ["(resolve #1)", "octo/hello#1"],
    ["Resolves https://github.com/o/r/issues/3", "o/r#3"],
    ["resolved: #1", "octo/hello#1"],
  ])("closes in %j", (message, expected) => {
    expect(inMessage(message)).toEqual({ closes: [expected], mentions: [] })
  })

  test.each([
    "Closes\n#1",
    "Closes:\n#1",
    "Closes:#1",
    "Closes : #1",
    "Closes issue #1",
    "discloses #1",
    "prefix_fixes #1",
    "fixing #1",
  ])("only mentions in %j", (message) => {
    expect(inMessage(message)).toEqual({ closes: [], mentions: ["octo/hello#1"] })
  })

  test("one keyword closes one reference", () => {
    expect(inMessage("Closes #1, #2 and fixes #3")).toEqual({
      closes: ["octo/hello#1", "octo/hello#3"],
      mentions: ["octo/hello#2"],
    })
  })

  test("a keyword does not reach into the next message", () => {
    expect(labels(findReferences(["Closes ", "#1"], "main", OWN).mentions)).toEqual(["octo/hello#1"])
  })
})

describe("merging what was found", () => {
  test("lists a closed reference only as closed, in the order of first appearance", () => {
    const found = findReferences(["See #2 and #1", "Closes #3\nCloses #2", "#3 #1"], "main", OWN)
    expect(labels(found.closes)).toEqual(["octo/hello#2", "octo/hello#3"])
    expect(labels(found.mentions)).toEqual(["octo/hello#1"])
    expect(found.closes[0]!.sources).toEqual(["commit"])
  })

  test("takes every form and case of one reference as one, naming the own repository as given", () => {
    const message = "Octo/Hello#1 #1 GH-1 https://github.com/OCTO/hello/issues/1 Other/Thing#2 other/thing#2"
    expect(findReferences([message], "main", OWN)).toEqual({
      closes: [],
      mentions: [
        { repo: OWN, number: 1, sources: ["commit"] },
        { repo: parseRepo("Other/Thing"), number: 2, sources: ["commit"] },
      ],
    })
  })

  test("adds the branch as a source, in either list, and puts its own references last", () => {
    expect(findReferences(["Closes #1", "#2"], "issue-9/1-slug/gh-2", OWN)).toEqual({
      closes: [{ repo: OWN, number: 1, sources: ["commit", "branch_name"] }],
      mentions: [
        { repo: OWN, number: 2, sources: ["commit", "branch_name"] },
        { repo: OWN, number: 9, sources: ["branch_name"] },
      ],
    })
  })

  test("gives the same answer when called again", () => {
    expect(findReferences(["#1"], "main", OWN)).toEqual(findReferences(["#1"], "main", OWN))
  })
})

describe("numbers in a branch name", () => {
  test.each([
    ["12", [12]],
    ["fix/12", [12]],
    ["12-slug", [12]],
    ["fix/12_slug", [12]],
    ["12-slug/l1", [12]],
    ["issue-12", [12]],
    ["Issues_12_slug", [12]],
    ["fix/GH-12-slug", [12]],
    ["12-2fa-login", [12]],
    ["3-slug/4", [3, 4]],
    ["2026-12-25-notes", []],
    ["release/2026-12", []],
    ["issue-12-13", []],
    ["release-2026", []],
    ["v2", []],
    ["foo-5.1.2", []],
    ["1.2", []],
    ["12abc", []],
    ["012-slug", []],
    ["0", []],
    ["1234567890", []],
    ["my-issue-12", []],
  ])("%s", (branch, expected) => {
    const found = findReferences([], branch, OWN)
    expect(found.closes).toEqual([])
    expect(found.mentions.map((issue) => issue.number)).toEqual(expected)
  })
})

describe("long messages", () => {
  test.each([
    ["one word", "a".repeat(100_000)],
    ["one path", "a/".repeat(50_000) + "#1"],
    ["words and marks", "ab/c#d-e.f".repeat(10_000)],
    ["keywords and spaces", "closes " + " ".repeat(50_000) + "fixes:".repeat(8_000)],
    ["joined URLs", "https://github.com/".repeat(5_000)],
    ["URLs and brackets", "(https://github.com/o/r/issues/1)".repeat(3_000) + "https://example.com/[(".repeat(5_000)],
  ])(
    "of %s are scanned quickly",
    (_name, message) => {
      const start = performance.now()
      findReferences([message], "main", OWN)
      expect(performance.now() - start).toBeLessThan(1_000)
    },
    10_000,
  )
})

describe("branchWords", () => {
  test.each([
    ["feat/branch-references", ["branch", "references"]],
    ["fix/12", []],
    ["main", ["main"]],
    ["", []],
    ["12-slug/l12", ["slug"]],
    ["Feature/GH-7_Add_The_Login-Form", ["add", "login", "form"]],
    ["chore/a-not-or-and-x-of-api", ["api"]],
    ["fix/ログイン-画面.修正", ["ログイン", "画面", "修正"]],
    ["cache-Cache-CACHE", ["cache"]],
    ["one-two-three-four-five-six-seven", ["one", "two", "three", "four", "five", "six"]],
  ])("%s", (branch, expected) => {
    expect(branchWords(branch)).toEqual(expected)
  })
})
