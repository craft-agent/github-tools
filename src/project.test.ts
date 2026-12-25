import { describe, expect, test } from "bun:test"
import { PASSED_ENV } from "./core/gh"
import { GIT_CONFIG_ENV } from "./core/refs"
import { PROJECT } from "./project"

/** The variables Codex gives every MCP server by itself, of those the tools pass on: its Unix list, then its Windows one. */
const CODEX_BASIC_VARIABLES: readonly string[] = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "LANG",
  "LC_ALL",
  "TMPDIR",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "SystemRoot",
  "PATHEXT",
  "ComSpec",
  "TEMP",
  "TMP",
]

describe("toolVariables", () => {
  test("names every variable passed on that Codex does not give a server by itself", () => {
    const passedOn = [...PASSED_ENV, ...GIT_CONFIG_ENV]
    expect(PROJECT.toolVariables).toEqual(passedOn.filter((name) => !CODEX_BASIC_VARIABLES.includes(name)))
  })

  test("excludes only variables that are still passed on", () => {
    const passedOn: readonly string[] = PASSED_ENV
    for (const name of CODEX_BASIC_VARIABLES) expect(passedOn).toContain(name)
  })
})
