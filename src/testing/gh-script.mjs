#!/usr/bin/env node
/**
 * The fake `gh`: answers from rules.json next to this file and logs every call.
 * A plain Node script, so it runs wherever the tests do.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const dir = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const joined = args.join(" ")
appendFileSync(join(dir, "calls.log"), `${JSON.stringify(args)}\n`)

// A call without stdin has it on /dev/null, so this reads an empty text rather than waiting.
let stdin = ""
try {
  stdin = readFileSync(0, "utf8")
} catch {}
appendFileSync(join(dir, "stdin.log"), `${JSON.stringify(stdin)}\n`)

// The files named by `--attach <file>[#<alt>]` are read now, while the caller still holds them.
for (const [index, arg] of args.entries()) {
  if (args[index - 1] !== "--attach") continue
  const [file, alt = null] = arg.split(/#(.*)/s)
  const content = existsSync(file) ? readFileSync(file).toString("base64") : null
  appendFileSync(join(dir, "attached.log"), `${JSON.stringify({ file, alt, content })}\n`)
}

const { rules, version } = JSON.parse(readFileSync(join(dir, "rules.json"), "utf8"))
// One line per answer, appended: calls running at the same time never lose each other's count.
const usedFile = join(dir, "used.log")
const used = []
for (const line of existsSync(usedFile) ? readFileSync(usedFile, "utf8").split("\n").filter(Boolean) : []) {
  used[line] = (used[line] ?? 0) + 1
}

function reply({ stdout = "", stderr = "", code = 0 }) {
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  process.exitCode = code
}

const index = rules.findIndex(
  (rule, i) => (rule.times === undefined || (used[i] ?? 0) < rule.times) && new RegExp(rule.match).test(joined),
)

if (index >= 0) {
  appendFileSync(usedFile, `${index}\n`)
  if (rules[index].delayMs) await new Promise((resolve) => setTimeout(resolve, rules[index].delayMs))
  if (rules[index].killSelf) process.kill(process.pid, rules[index].killSelf)
  reply(rules[index])
} else if (joined === "--version") {
  reply({ stdout: `gh version ${version} (2026-01-01)\n` })
} else if (joined === "__env") {
  const names = ["GH_PROMPT_DISABLED", "NO_COLOR", "GH_REPO", "GH_PAGER"]
  reply({ stdout: JSON.stringify(Object.fromEntries(names.map((name) => [name, process.env[name] ?? null]))) })
} else {
  reply({ stderr: `fake gh: no rule for ${joined}`, code: 1 })
}
