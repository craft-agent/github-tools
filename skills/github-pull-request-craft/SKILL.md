---
name: github-pull-request-craft
description: "Use when a pull request is to be opened, updated, improved or handed over for merging, for how it is done well: find the repository's convention, write or rewrite its title and body for a reader who has only the repository, say what was checked and what was not, keep private and working context out, choose the issues and pull requests to link, decide between one pull request and a stack and where to cut it, judge labels, assignees, reviewers, a milestone and screenshots, follow its checks and reviews, and say how a finished stack should land, with its merge title and message written out. Load it with github-pull-requests, which says how each tool is called. Not for making commits, for rebasing or pushing as such, for reviewing someone else's pull request, or for what is written on a planned issue as its pull requests open and land (github-delivery). It never merges unasked."
metadata:
  toolset: pull_requests
---

# Writing and stacking pull requests

A pull request is read by people who were not there when the work was done: a
reviewer today, whoever applies the change next week, a maintainer who reaches
it from the history in a year. This skill says how to write one for them, when
to split it into a stack and how to hand over its landing.

It uses the `github_pr_…` and `github_stack_…` tools. How each is called, what
it returns and what a failure means are in `github-pull-requests`: read it
before the first call. Some hosts show a tool or a skill under a longer name
(a server or plugin prefix before it).

Three things are not this skill's:

- **Commits, rebases and pushes** are made with the host's git tools, by their
  own rules. This skill says only what state the branch has to be in.
- **The issue behind the work.** When a pull request delivers a planned issue,
  `github-delivery` says which pull request closes it and what is written on
  the issue as they open and land. The text, the stack and the handover stay
  here.
- **The decision to merge.** Writing, opening or handing over a pull request
  never leads to a merge by itself. Only when the user says to merge is it
  done, as "Handing over the landing" says.

Open or update a pull request when the user asks for it, or when a plan the
user agreed to says that it is time. When the plan does not say, ask. A
narrower instruction, such as no push, wins.

## What decides

Where two sources disagree, the higher one wins:

1. **The request**: what the user asked for, for this pull request.
2. **The repository's written rules**: its contributing guide, its
   instructions for agents, its pull request template.
3. **Its merged pull requests**: what they have in common, not what one of
   them does.
4. **The defaults of this skill**: the sections of a body, the lengths, the
   branch names of a stack, one merge commit for each stack.

Merged pull requests decide style, structure and language. They do not decide
what may be published (see "The reader"), and long ones do not license a long
one.

## Finding the convention

Look it up; do not assume it, English included.

- **The template and the guides**: `.github/PULL_REQUEST_TEMPLATE.md`, a
  `PULL_REQUEST_TEMPLATE` folder with several, the same names at the root or
  in `docs/`, and `CONTRIBUTING.md`. With several templates, take the one made
  for this sort of change.
- **Merged pull requests**: `github_pr_read` with `method: "list"` and
  `state: "merged"` shows their titles: the casing, a `type:` prefix, the
  language. `view` two or three that resemble this change for the structure of
  their bodies. Leave out those a bot wrote.
- **Nothing to go by**: the style of the commit subjects, else a capitalized
  title that says what the change does, and the body of "The body".

A title does not always become the landed commit's subject. That depends on the
repository's settings and, for a squash, on how many commits there are. Do not
promise it.

## The reader

The reader has the repository and GitHub, and nothing else: not this
conversation, not the plan, not the brief, not the machine the work ran on.
What the work was planned and built with stays out of titles, bodies and
branch names, unless a tracked file or an issue of the repository defines it:
a step of the repository's own migration guide may be named, a step of your
plan may not.

| Keep out                 | Such as                                                             | Write instead                                                  |
| ------------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| labels of the plan       | "Phase 2", "step 2.4", "layer 3 of 4"                               | what the change does; `#n` for a neighbour                     |
| working records          | the number of a decision, a brief, a job or a session, a notes file | the decision in its own words, or the issue that holds it      |
| the tools                | the agent, the model, a skill, the tool that ran a check            | what was checked: "each commit passes lint and the type check" |
| the machine              | local paths, a user name, what is not installed there               | "the emulator suite did not run on this branch"                |
| the organization's state | billing, accounts, who is away, internal deadlines                  | the fact alone: "CI did not run on this branch"                |
| the request's own words  | the brief, pasted or paraphrased                                    | the purpose as a reader of the repository would put it         |
| secrets and private data | keys, tokens, customer names, addresses of internal systems         | nothing, and tell the user when the branch itself holds one    |

Commit subjects show in the pull request too, so read them with the same eye.
When merged pull requests carry one of these, it is a habit to leave, not to
follow: write the clean form, and say so in your reply, never in the pull
request.

No tool checks this. Before every push and every call that writes, read the
branch name, the commit subjects, the title and the body once as that reader,
and take out what only this conversation explains.

## Before writing

1. **Look at the branch.** Work on the default branch moves to a branch of its
   own first. Uncommitted changes will not be in the pull request: say so.
2. **Look for a pull request that is already there**: `github_pr_read` with
   `method: "list"`, the branch as `head` and `state: "open"`. Update the one
   into the base this work is meant for; never open a second for the same
   branch and base. When the only one goes into another base, or several are
   open and the request does not say which, ask.
3. **Settle the base.** For a layer of a stack it is the branch of the layer
   below. Otherwise it is the base the user named, else the one the open pull
   request has, else the default branch.
4. **Bring in the base's latest state** with the host's git tools, by
   rebasing unless the repository works otherwise, and run the project's quick
   check on the result. Both come before every push. A failure is fixed in a
   commit before anything is pushed. When the branch may not be rewritten, stop
   and say so.
5. **Decide between one pull request and a stack** (next section). Once the
   branch is cut or gets a layer below it, every layer has a base and perhaps
   a pull request of its own: do steps 2 and 3 again for each.
6. **Read every commit and the whole diff against the base**, not only the
   latest commit. The text describes that diff.

A change to the title, the body or the labels alone needs none of the git
steps, and does not authorize pushing commits that are only local. Describe
what is published, read with `method: "diff"`, and not your local branch.

## One pull request or a stack

A stack is a chain of pull requests, each based on the branch of the one below
and each reviewed alone. Use one whenever the work splits into parts that can
each be reviewed and pass the checks alone; one pull request is for work that
does not.

- **Stack** when the branch builds on a pull request of the same repository
  that has not been merged: the work is a new layer on top of it.
- **Propose a stack** when the branch's own commits fall into two or more such
  parts: an extraction before its use, a schema before its callers, a refactor
  before the change in behavior it prepares.
- **Keep one pull request** when one reviewable change remains, or when the
  pull request comes from a fork, since a stack cannot span a fork and its
  upstream.
- **Work planned as an issue is already cut**: each line of its outline is one
  pull request. That comes before the rules above.

A split the user has not agreed to yet is proposed once, before any branch is
made: the commits of each layer, its branch name, and why it stands alone.

When it is a stack, read [references/stacking.md](references/stacking.md)
before cutting it, adding to it or writing its texts: where to cut, how the
branches are named, and what each layer says.

## Linking issues and pull requests

Link what the work really touches, and nothing else. A link is never made up.

1. **Before the push**, read the commit messages for closing keywords. A wrong
   one is corrected now: GitHub closes the issue when the commit reaches the
   default branch, whatever the body says.
2. **After the push**, `github_pr_read` with `method: "branch"` gathers what
   the branch names and what might be related. `github-pull-requests`
   ("Before opening one") says how to read each list. What a commit names is
   linked without asking when GitHub shows it and it concerns this change. A
   number that only the branch's name gives is checked by its title first. A
   search hit is proposed to the user, never linked on a guess.
3. **Choose the word by what is true**: `Closes #n` only where this pull
   request finishes the issue, and `Refs #n`, `Follow-up to #n` or
   `Supersedes #n` for a relation. In another repository, `owner/repo#n`.
   When there is nothing to link, leave the line out.

## The title

It says what the change does, as the repository's titles do. Within 65 columns
(a wide character counts as two), the ` (#123)` that GitHub appends on a squash
still fits in 72. A title that needs "and" is a sign to look for a second pull
request.

## The body

The body is what a reader needs to judge the change, apply it and trace it
later. It is not the commit log: the commits stay one click away, so do not
paste them in, and do not list the files.

**With a template**, fill its sections, and put what the list below asks for
where it fits best. Keep its headings and its checklist, and remove its hints.
A section of that list that fits under none of its headings, and that a reader
needs, may follow them. Tick only what is wholly true: a line that names
several checks stays open until all of them passed, and says beside it which
did.

**Without one**, in the language of the repository's pull requests:

- `## Summary`: why the change is made and what it achieves, in two to four
  sentences.
- `## Changes`: the changes as ideas, `**Label**: …` bullets one level deep,
  one or two sentences each.
- `## Verification`: what was checked and what was not (see below).
- `## Impact and migration`: what breaks, which settings or defaults change,
  and what applying it takes, such as a restart or a data migration.
- `## Review focus`: where to look hardest, decisions the code cannot show,
  and the alternatives rejected, each with its reason.
- `## Risk and rollback`: what could fail, how it would show, and how to undo
  it where a revert alone does not.
- `## Out of scope`: what was left out on purpose, with its `#n` where an
  issue tracks it.
- The links, as the last lines.

Only the first three are always there. Leave out any other that does not
apply, heading and all; never write "None" under one.

**A small change gets a short body.** Where one sentence says why and what (a
typo, a version, a one-line fix), write that sentence, the check and the link,
with no headings. A template still holds, each section in a line.

**What was not checked is said as plainly as what was**, in the same place and
the same form:

```markdown
- [x] Unit tests: 239 pass
- [x] Exported an account with 300 notes and opened the ZIP file
- [ ] The export on Windows was not tried
- [ ] The end-to-end suite did not run on this branch
```

Claim only what ran on the commits that are pushed. A check that failed, was
skipped or ran on an older state is not ticked. A reason is given when the
repository's reader can use it, and left out when it lies outside the
repository. Add what a reviewer should try by hand.

A check you were only told about is written as what it covered. When that is
not clear, or when nobody said whether an obvious check ran, ask, or list it
as not checked: never guess.

GitHub renders the body, so use its forms:

| To show                                   | Write                                                            |
| ----------------------------------------- | ---------------------------------------------------------------- |
| an issue, a pull request, a commit        | `#n`, `owner/repo#n`, a short SHA; several as a list, one a line |
| code outside the diff                     | a permalink to a commit with its lines, alone on its line        |
| a long log or measurement                 | `<details>` with a summary; never what a reviewer must read      |
| before and after                          | a table                                                          |
| what nobody may miss, such as a migration | one `> [!WARNING]`; a second one weakens both                    |
| another source                            | `[what it is](URL)`                                              |

## Labels, people and a milestone

Each of these can start a workflow or notify someone, so each is judged from
the repository and not added for completeness.

- **Labels**: those that merged pull requests of the same sort carry, and
  those the user names. When a maintainer sets them, as some guides say, leave
  them out. Never create a label so that a call goes through.
- **Assignees**: as merged pull requests do, which is usually the author or
  nobody, and whom the user names.
- **Reviewers**: only whom the user names. A `CODEOWNERS` file is a reason to
  suggest someone, not to ask them.
- **A milestone**: when the user asks, or when the habit is clear and the user
  agrees.

On a pull request that is already open, propose the change and make it once
the user agrees.

## Screenshots and recordings

They show a reviewer what the diff cannot. An upload cannot be deleted, so
attach only files the user agreed to, one by one.

- **Propose them when the change is visible on a screen** and pictures of it
  exist: name each file and what it shows. Otherwise attach what the user asks
  for.
- **Look at each one first**: on a public repository anyone can open it. It
  must show no token, no private page and no personal data.
- **Place each where the body speaks of it**, with an alt text that says what
  it shows ("After, 375 px wide"). Keep the files out of the commits, and do
  not change one between the agreement and the call.
- **Attach each file once.** A failed upload is reported and added later; the
  pull request is not opened again for it.

## Opening and updating

1. **Push** with the host's git tools, after showing the user what will be
   sent: each branch, its commits, and whether it replaces commits on the
   remote. A rebased branch is pushed with a lease, never with a bare force.
   When the remote has moved, look again before sending.
2. **Gather the links** of the pushed branch (see "Linking issues and pull
   requests") and finish the body.
3. **Write**: `github_pr_create` with the commit you pushed as `head_sha`, or
   `github_pr_edit` for one that is there. Leave every field you were not asked
   to change as it is, the draft state too; `github_pr_ready` changes that one
   when the user asks.
4. **Read it back** with `method: "view"`: the base, the title, the body, the
   draft state and the issues it closes. Compare the text with the diff once
   more.
5. **Report** its URL, its base, whether it is a draft, whether the branch was
   rebased, and what was set or failed, from the results and not from the
   request.

What these tools do not support, such as a pull request from a fork, is done
with the GitHub CLI and the same text, the body from a file. That is no way
around a refusal: a call that was denied, or that the account may not make, is
handed over instead (see "When tools are missing or writes are held back").

## Following the checks and the reviews

When the user wants to know how it stands, wait with `method: "checks"`
(`github-pull-requests`, "Waiting for checks") and read `view` for reviews and
open conversations.

- **A failed check**: read its log before changing code. The fix is a commit,
  and the steps before a push apply again. When it changes what the body says,
  the body changes with it.
- **No check at all** is not a pass: say that none ran, and why when the
  result gives a reason.
- **A review comment** is answered by a change or by a reason. Ask the user
  before replying in their name.

## Handing over the landing

When the pull request that completes a stack's goal is open, or when the user
asks how something should land, hand over a landing: how it lands, what it
takes, and its title and message written out in full. Read
[references/landing.md](references/landing.md) first, and again when the user
says to merge.

Say how it lands **in sentences about the result**, such as "I will merge the
three pull requests together, as one merge commit on `main`", or "I will merge
them one at a time, and rebase the next onto `main` after each". Never show
the name or the value of a tool's argument: the user decides about a result.

## When tools are missing or writes are held back

- **No stack tools, or a repository without native stacks**: the chain of pull
  requests stays the same without the link, but can only land one at a time,
  which the user agrees to before the first merge. Work that no issue planned
  as several pull requests is offered to the user as one instead.
- **No label tools**: the labels of merged pull requests are the ones to
  choose from.
- **No write tools, or a write the host holds back**: hand over the title and
  the body ready to paste, each in a block of its own, with the base and the
  links. Say plainly what was not written.

## Before you finish

- The title and the body follow the repository's rules, and describe the diff
  against this pull request's own base.
- A reader who has only the repository understands every line, and nothing
  private is in it.
- What was not checked is there, as plain as what was.
- Every link is true, and only a pull request that finishes an issue closes
  it.
- No label, person, milestone or file was added on a guess.
- A finished stack was handed over with its title and message written out, and
  with how it lands said in sentences.
- Nothing was merged unasked.
