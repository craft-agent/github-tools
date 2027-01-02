# Tools and skills

Every tool the package registers, by toolset. Each toolset comes with a skill
that tells an agent how to use its tools;
[`settings.md`](settings.md#skills-and-toolsets) says which skills each harness
registers.

## Issues (`issues`)

| Tool                   | What it does                                                                                                        | Class      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------- |
| `github_issue_read`    | `view` one issue in full, or `list` a repository's issues or a parent's sub-issues, with their issue fields         | read       |
| `github_issue_create`  | create an issue with its kind, labels, assignees, milestone, parent and blocked-by issues, issue fields and a board | add        |
| `github_issue_edit`    | change the title, body (or append to it), kind, labels, assignees, milestone or issue fields                        | overwrite  |
| `github_issue_comment` | comment on an issue                                                                                                 | add        |
| `github_issue_close`   | close with a reason (`completed`, `not_planned`, `duplicate`)                                                       | overwrite  |
| `github_issue_reopen`  | reopen a closed issue                                                                                               | overwrite  |
| `github_issue_relate`  | set the parent, sub-issues, blocked-by and blocking issues, sending only what differs                               | idempotent |
| `github_issue_develop` | create a branch on GitHub linked to the issue, or return the one already linked                                     | idempotent |

The skill is [`github-issues`](../skills/github-issues/SKILL.md), shown as
`github-tools:github-issues` in Claude Code and `github-tools:issues` in Hermes.
An issue's kind is the organization's Issue Type of that name when it defines
one, otherwise a `type:<kind>` label. Issue fields (Priority, Effort, Start
date, Target date and any others) are the organization's own, so only an
organization's repositories have them; `list` filters by one with
`field.<name>:<value>` in `query`.

## Pull requests and stacks (`pull_requests`)

| Tool                  | What it does                                                                                                                                                                                                                                                                                            | Class          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `github_pr_read`      | `view` one pull request in full, `list` a repository's pull requests, read its `checks` (waiting up to 45 seconds, with failed job logs) or its `diff`, find the pull requests of a `commit` with the issues they close, or gather what a pushed `branch` should link before its pull request is opened | read           |
| `github_pr_create`    | open a pull request from a pushed branch, with labels, assignees, reviewers, milestone, closing issues, a board and attachments                                                                                                                                                                         | add            |
| `github_pr_edit`      | change the title, body (or append to it), base, labels, assignees, reviewers, milestone or closing issues                                                                                                                                                                                               | overwrite      |
| `github_pr_comment`   | comment, with attachments                                                                                                                                                                                                                                                                               | add            |
| `github_pr_review`    | approve, request changes or comment, with line comments                                                                                                                                                                                                                                                 | add            |
| `github_pr_ready`     | mark ready for review, or turn back into a draft                                                                                                                                                                                                                                                        | idempotent     |
| `github_pr_close`     | close                                                                                                                                                                                                                                                                                                   | overwrite      |
| `github_pr_reopen`    | reopen a closed pull request                                                                                                                                                                                                                                                                            | overwrite      |
| `github_pr_merge`     | merge, with the open layers below it in a stack when asked; a stack lands as one merge commit, or as one for each layer                                                                                                                                                                                 | administrative |
| `github_stack_read`   | `view` a native stack by its number or a pull request in it, or `list` a repository's stacks                                                                                                                                                                                                            | read           |
| `github_stack_link`   | join pull requests into a stack, or add them on top of one                                                                                                                                                                                                                                              | idempotent     |
| `github_stack_unlink` | dissolve a stack, leaving its pull requests open                                                                                                                                                                                                                                                        | overwrite      |

The skill is
[`github-pull-requests`](../skills/github-pull-requests/SKILL.md), shown as
`github-tools:github-pull-requests` in Claude Code and
`github-tools:pull-requests` in Hermes. The tools do not push: push the branch
first and pass the commit it pushed as `head_sha`, so a pull request opens, is
reviewed or merges on exactly that commit. Closing issues are kept as `Closes
#N` lines in the body, since GitHub has no other way to link them. Stacks use
GitHub's REST stack endpoints, so the `gh stack` extension is not needed.
Attachments need gh 2.99 or newer.

## Project boards (`projects`)

| Tool                            | What it does                                                                            | Class      |
| ------------------------------- | --------------------------------------------------------------------------------------- | ---------- |
| `github_project_read`           | `view` a board with its fields and views, `list` boards, or `item_list` a board's items | read       |
| `github_project_create`         | create a board, or reuse the one of that title, with the standard fields and views      | idempotent |
| `github_project_field_ensure`   | add a field, or the missing options of a single select                                  | idempotent |
| `github_project_view_ensure`    | add a saved view with its fields, columns, grouping and sort                            | idempotent |
| `github_project_link`           | link a board to a repository of the same owner                                          | idempotent |
| `github_project_unlink`         | unlink a board from a repository                                                        | idempotent |
| `github_project_item_add`       | put an issue or pull request on a board, or return its item, with field values          | idempotent |
| `github_project_item_create`    | create a draft item with field values                                                   | add        |
| `github_project_item_edit`      | set or clear field values, and change a draft's title and body                          | overwrite  |
| `github_project_item_archive`   | archive an item                                                                         | overwrite  |
| `github_project_item_unarchive` | bring an archived item back                                                             | overwrite  |
| `github_project_item_convert`   | turn a draft into an issue, with its kind, labels and milestone                         | add        |

The skill is
[`github-projects`](../skills/github-projects/SKILL.md), shown as
`github-tools:github-projects` in Claude Code and `github-tools:projects` in
Hermes. A board is named by its number, `owner/N`, URL or title (`Roadmap` when
none is given), and found among the boards linked to the repository, then its
organization's, then the viewer's. The token needs the `project` scope
(`gh auth refresh -s project`). No API sets a roadmap view's date fields, so
after `github_project_create` set the Roadmap view's "Date fields" to Start and
Target in the web UI. A column that mirrors an organization's issue field is
read like any other, but its value is the issue's own: the board tools refuse
to set or clear it, and `github_issue_edit` does both.
`github_project_field_ensure` with `issue_field: true` adds such a column, and
`github_project_create` with `dates: "issue_fields"` uses the issue fields Start
date and Target date as an organization board's dates.

## Repositories (`repos`)

| Tool                      | What it does                                                                                                            | Class          |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------- |
| `github_repo_read`        | `view` a repository's settings, features, merge settings and the viewer's permission, or `list` an owner's repositories | read           |
| `github_repo_create`      | create a repository, empty or from a template                                                                           | administrative |
| `github_repo_edit`        | change the description, homepage, default branch, topics, features or merge settings                                    | overwrite      |
| `github_repo_visibility`  | make a repository public, private or internal                                                                           | administrative |
| `github_repo_archive`     | archive a repository                                                                                                    | administrative |
| `github_repo_unarchive`   | unarchive a repository                                                                                                  | overwrite      |
| `github_label_read`       | `list` a repository's labels                                                                                            | read           |
| `github_label_create`     | create a label                                                                                                          | add            |
| `github_label_edit`       | rename, recolor or redescribe a label                                                                                   | overwrite      |
| `github_label_delete`     | delete a label, removing it from every issue and pull request                                                           | administrative |
| `github_milestone_read`   | `list` a repository's milestones, with progress                                                                         | read           |
| `github_milestone_create` | create a milestone                                                                                                      | add            |
| `github_milestone_edit`   | change a milestone's title, due date or description, or close or reopen it                                              | overwrite      |
| `github_ruleset_read`     | `list` the rulesets and classic branch protection, or `view` one ruleset                                                | read           |
| `github_ruleset_create`   | create a ruleset with its refs, rules and bypass actors                                                                 | administrative |
| `github_ruleset_edit`     | replace parts of a ruleset, stopping as `stale` when it changed since it was read                                       | administrative |
| `github_ruleset_delete`   | delete a ruleset                                                                                                        | administrative |

The toolset is off by default: add `repos` to `toolsets`. The skill is
[`github-repos`](../skills/github-repos/SKILL.md), shown as
`github-tools:github-repos` in Claude Code and `github-tools:repos` in Hermes.
Most settings changes need admin permission on the repository, and rulesets on
a private repository need a paid plan. Deleting, renaming, transferring or
forking a repository is left to the user.

## Releases (`releases`)

| Tool                     | What it does                                                                                    | Class          |
| ------------------------ | ----------------------------------------------------------------------------------------------- | -------------- |
| `github_release_read`    | `list` a repository's releases, drafts included, or `view` one by tag with its notes and commit | read           |
| `github_release_create`  | create a draft release, optionally with generated notes                                         | add            |
| `github_release_edit`    | change the title, notes, prerelease flag, latest status or a draft's target                     | overwrite      |
| `github_release_publish` | publish a draft, stopping as `stale` when its commit differs from `head_sha`                    | administrative |
| `github_release_delete`  | delete a release and its assets, keeping its tag                                                | administrative |

The toolset is off by default: add `releases` to `toolsets`. The skill is
[`github-releases`](../skills/github-releases/SKILL.md), shown as
`github-tools:github-releases` in Claude Code and `github-tools:releases` in
Hermes. A new release is always a draft; assets are not covered yet.

## Actions (`actions`)

| Tool                   | What it does                                                                                                                          | Class          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `github_workflow_read` | `list` a repository's workflows, disabled ones included, or `view` one with its file at a branch or tag                               | read           |
| `github_run_read`      | `list` workflow runs by branch, workflow, status, event or commit, or `view` one with its jobs and failed logs, waiting while it runs | read           |
| `github_workflow_run`  | start a workflow by hand with its inputs, stopping as `stale` when the ref differs from `head_sha`                                    | administrative |
| `github_run_rerun`     | re-run a finished run's failed jobs, every job, or one job                                                                            | administrative |
| `github_run_cancel`    | cancel a queued or running run                                                                                                        | administrative |

The toolset is off by default: add `actions` to `toolsets`. The skill is
[`github-actions`](../skills/github-actions/SKILL.md), shown as
`github-tools:github-actions` in Claude Code and `github-tools:actions` in
Hermes. In an attended run, every Actions write asks each time, since a
workflow can deploy or publish whatever its name says. An unattended job can
instead use a person's
[grant](permissions.md#writes-no-one-is-there-to-approve). Enabling or
disabling a workflow, deleting a run and downloading artifacts are not covered
yet.

## Planning

[`github-planning`](../skills/github-planning/SKILL.md) adds no tool. It says
how to plan with the issue and board tools: when work is one issue or a parent
issue with sub-issues, how to size a sub-issue, how steps outside the
repository (an approval, a vendor's answer) enter the plan, each as an issue
of one action, the form of each body, how the plan is shown (a choice that
somebody has to live with afterwards, such as a patch of software that others
maintain, as a question of its own), the order to file in, what a later
change rewrites in a body, when it takes a comment and how an issue that
holds too much is cut smaller. It is shown as `github-tools:github-planning`
in Claude Code and `github-tools:planning` in Hermes. It is linked to the
`issues` toolset, which it cannot work without, and says what to skip when
the board tools are off.

## Delivery

[`github-delivery`](../skills/github-delivery/SKILL.md) adds no tool either.
It says how planned work is carried to done with the issue, board and pull
request tools, one unit at a time: how a unit is kicked off (one message shows
the user what it will change and what is theirs to choose, and it is built
only once they have answered), which of its pull requests closes it, what
is written once it has landed, how a step outside the repository is closed
with its evidence on a person's word, when a parent issue closes, and how a
later session finds where the work stands from GitHub alone. Branches,
commits and pushes stay with the host, and a pull request's text with
`github-pull-request-craft`: the skill names no tool outside this package and
merges nothing. It is shown as `github-tools:github-delivery` in Claude Code
and `github-tools:delivery` in Hermes. It is linked to the `issues` toolset,
which it cannot work without, and says what to skip when the board or the pull
request tools are off.

## Writing and stacking pull requests

[`github-pull-request-craft`](../skills/github-pull-request-craft/SKILL.md)
adds no tool either. It says how to write a pull request with the pull request
tools: how the repository's convention is found, what stays out of a published
text, which issues and pull requests are linked, how the body says what was
checked and what was not, how labels, reviewers and attachments are judged,
when work becomes a stack and where it is cut. It hands a finished stack over
with the title and message of its merge written out and how it lands said in
sentences, and merges nothing unasked. A repository's own rules, template and
merged pull requests come before its defaults. It is shown as
`github-tools:github-pull-request-craft` in Claude Code and
`github-tools:pull-request-craft` in Hermes. It is linked to the
`pull_requests` toolset, and says what to skip when other tools are off.

## Grants (`grants`)

Off by default. Delegates bounded writes for jobs where no person can answer;
see [Writes no one is there to approve](permissions.md#writes-no-one-is-there-to-approve).

| Tool                  | What it does                                             | Class          |
| --------------------- | -------------------------------------------------------- | -------------- |
| `github_grant_create` | ask a person to delegate one tool's writes within limits | administrative |
| `github_grant_read`   | list grants and their use, or read the usage log         | read           |
| `github_grant_revoke` | remove a grant so no more calls run under it             | overwrite      |
