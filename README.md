# github-tools

GitHub tools for coding agents: issues, boards, pull requests, repositories, releases and Actions.

The tools cover issues, project boards, pull requests and native stacks,
repositories, releases and Actions, through the GitHub CLI. One implementation,
delivered to each agent harness in the form that suits it best.

0.3.0 moved the package from `craftsamo/agent-github` to `craft-agent/github-tools` and renamed it: npm `@craftsamo/github-tools` (was `@craftsamo/agent-github`, now removed from npm), plugin and MCP server `github-tools`, programs `github-tools` and `github-tools-cli`, settings `GITHUB_TOOLS_*`. Allow rules, plugin installs and MCP configurations written for 0.2.0 change; the tool IDs do not.

It runs in OpenCode, Claude Code, Codex, Grok Build, Antigravity, Hermes Agent
and any other MCP host. The tools need [Node.js](https://nodejs.org/) 24 or
later and the [GitHub CLI](https://cli.github.com/), authenticated as you.

## Install

Install from a release, never from the default branch: only a release tag
carries the built `dist/`. In the commands below, `<version>` is a release's
version (`1.2.3`).

OpenCode takes the package in `opencode.json`:

```json
{
  "plugins": [
    {
      "package": "@craftsamo/github-tools@<version>",
      "options": { "toolsets": ["issues", "pull_requests", "projects"] }
    }
  ],
  "permissions": [{ "action": "github_*", "resource": "*", "effect": "ask" }]
}
```

The other harnesses install it as a plugin:

```sh
# Claude Code
claude plugin marketplace add craft-agent/plugins
claude plugin install github-tools@craft-agent

# Codex
codex plugin marketplace add craft-agent/plugins
codex plugin add github-tools@craft-agent

# Grok Build
grok plugin install craft-agent/github-tools@v<version> --trust

# Antigravity
agy plugin install https://github.com/craft-agent/github-tools/tree/v<version>

# Hermes Agent installs a commit: <sha> is the one the release tag names
gh api repos/craft-agent/github-tools/commits/v<version> --jq .sha
hermes plugins install craft-agent/github-tools --ref <sha>
hermes plugins enable github-tools
```

[`docs/install.md`](docs/install.md) covers OpenCode V1, pinning Claude Code
and Codex to a release, any other MCP host, and what each harness needs to
know after installing.

## Tools and skills

Each toolset comes with a skill that tells an agent how to use its tools.

| Toolset         | Covers                                                                        |
| --------------- | ----------------------------------------------------------------------------- |
| `issues`        | reading, creating, editing, commenting on and closing issues                  |
| `pull_requests` | pull requests and native stacks                                               |
| `projects`      | project boards: fields, views and items                                       |
| `repos`         | repositories, with their labels, milestones and rulesets; off by default      |
| `releases`      | creating, editing, publishing and deleting releases; off by default           |
| `actions`       | workflows and their runs; off by default                                      |
| `grants`        | delegating bounded writes for jobs where no person can answer; off by default |

[`docs/tools.md`](docs/tools.md) lists every tool with what it does and its
write class, and the three skills that add no tool: one for planning work as
issues, one for carrying that plan to done and one for writing and stacking
pull requests.

## Documentation

| Document                           | What it covers                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| [Install](docs/install.md)         | every harness's install steps and what to know after installing               |
| [Tools](docs/tools.md)             | every tool, by toolset, with what it does and its write class                 |
| [Settings](docs/settings.md)       | the settings, their flags and variables, and where each harness reads them    |
| [Permissions](docs/permissions.md) | which calls each harness asks about, and grants for writes no one can approve |
| [Development](docs/development.md) | adding a tool, declaring its options, and the repository's layout             |
| [Conventions](docs/conventions.md) | how the tools are named and how they behave                                   |
| [Releasing](RELEASING.md)          | how a release is made                                                         |
| [Contributing](CONTRIBUTING.md)    | how to propose a change and get it merged                                     |

## License

[AGPL-3.0 with Commons Clause](LICENSE)
