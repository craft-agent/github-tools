import type { OptionSpec } from "./core"

/** What makes this package itself; a project made from the starter sets these once (the setup script does). */
export const PROJECT = {
  /** The plugin, MCP server and program name. */
  name: "github-tools",
  /** The command line the Hermes plugin calls. */
  cli: "github-tools-cli",
  /** Every tool ID starts with `<toolPrefix>_`. */
  toolPrefix: "github",
  /** Every setting's environment variable is `<envPrefix>_<SETTING>`. */
  envPrefix: "GITHUB_TOOLS",
  /** The toolsets, in the order `all` lists them. */
  toolsets: ["issues", "pull_requests", "projects", "repos", "releases", "actions"] as readonly string[],
  /** The toolsets on when a setting names none. */
  defaultToolsets: ["issues", "pull_requests", "projects"] as readonly string[],
  /** The package's own settings, which the tools themselves read: each snake_case name and its type, with bounds when it needs them. */
  options: {} as Readonly<Record<string, OptionSpec>>,
  /** The environment variables the tools read or pass on to `gh` and `git` besides the settings, which Codex forwards to the server after them. One that holds a credential is also in the Hermes plugin's `SECRET_VARIABLES`. */
  toolVariables: [
    "LC_CTYPE",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_STATE_HOME",
    "XDG_CACHE_HOME",
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GH_ENTERPRISE_TOKEN",
    "GITHUB_ENTERPRISE_TOKEN",
    "GH_HOST",
    "GH_CONFIG_DIR",
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "NO_PROXY",
    "https_proxy",
    "http_proxy",
    "no_proxy",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "ALL_PROXY",
    "all_proxy",
    "DBUS_SESSION_BUS_ADDRESS",
    "XDG_RUNTIME_DIR",
    "SSH_AUTH_SOCK",
    "GIT_SSH_COMMAND",
    "GIT_CONFIG_GLOBAL",
    "GIT_CONFIG_SYSTEM",
    "GIT_CONFIG_NOSYSTEM",
  ] as readonly string[],
} as const
