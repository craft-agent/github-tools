---
name: github-planning
description: "Use when turning a requirement into a plan on GitHub, or changing a plan that is already there: decide whether the work is one issue or a parent issue with sub-issues, size each sub-issue as one thing that can be used once it lands, make each step outside the repository (an approval, a contract, a vendor's answer, a manual setup) an issue of one action, order them with blocked-by, date them with a milestone or a board's Start and Target, write each body in its form, keep the parts not yet decided as board drafts, and file it all. Also when a plan changes before or during the work (a new direction, a decision made in a later issue, a unit added, dropped, split or merged): what to rewrite in a body, when a change takes a comment, what is a relation. Load it with github-issues, and with github-projects for a board: they say how each tool is called. Not for a single bug report, question or idea, starting or tracking the work (github-delivery), or branches and pull requests."
metadata:
  toolset: issues
---

# Planning work on GitHub

A plan on GitHub is a set of issues, the relations between them and, where a
team uses one, their items on a project board. This skill says how to shape a
plan, which form each part takes, how to file it and how to change it later,
so that a person or a later session can start the work from GitHub alone,
without the conversation that produced the plan.

It uses the `github_issue_…` tools and, for a board, the `github_project_…`
tools. How each tool is called, how an issue or a board is named and what a
failure means are in the skills `github-issues` and `github-projects`: read
them before the first call. Some hosts show a tool or a skill under a longer
name (a server or plugin prefix before it).

Planning stops where the work starts. Kicking a unit off, opening its pull
requests, moving its Status as it advances and closing it when it is done are
the `github-delivery` skill's.

## What carries what

GitHub's relations carry a plan's structure, and a body does not repeat them:
text goes stale, a relation does not. The one exception is the parent's
`## Plan`, which names its sub-issues to say what each one delivers.

| The plan must say                   | It lives in                                                                    | Not in                                  |
| ----------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------- |
| a unit of work                      | an issue                                                                       | a checklist line in another issue       |
| a step outside the repository       | an issue of its own                                                            | a line of another issue's checklist     |
| a requirement made of several units | a parent issue with sub-issues                                                 | a label, a `Parent: #n` line            |
| the order between units             | blocked by, on the later issue                                                 | a numbered list, a phase in a title     |
| which release                       | a milestone                                                                    | a date in a title                       |
| when                                | the board's Start and Target, or the organization's Start date and Target date | a date in an issue's body               |
| what sort of work                   | the kind, as the repository's issues use it                                    | a prefix in the title                   |
| how far along                       | Status on the board, the parent's sub-issue progress, the issue's state        | a percentage or a status line in a body |
| work nobody has decided to do yet   | a draft on the board                                                           | an issue nobody will pick up            |

## Choosing the shape

First find all of the work: a plan drawn from the request's own words covers
only what its author thought of. Walk the requirement once as each person who
meets the result: whoever uses it (how they arrive the first time, each
device they use, what they see when something fails), whoever runs it
(deploying it, watching it, undoing it) and whoever has to be told. What one
of them needs and no issue gives is a unit, a step outside the repository, or
a line under `Left out` when you show the plan: never a gap nobody chose.

Then start from the smallest shape that fits:

1. **One unit of work, or one step, is one issue with no parent.** Most work
   is this.
2. **Several units or steps are a parent issue with one sub-issue each.**
3. **Work that is not decided, or has no repository yet, is a draft** on the
   board (see "The board").

A unit is one thing that someone can use, or that another unit can build on,
once it lands: a command, a page, an endpoint, a pipeline. One pull request
implements it, or a few that land together. Delivered means complete and
checkable, not necessarily switched on: a feature that waits for a signature
before it is turned on is done when it works. Test each candidate:

- **It is too small** when its title names a file, a layer or a stage of the
  build instead of something usable ("Add the schema"), or when merging it
  alone would leave something half-built on the default branch. Such a piece
  is a pull request inside a unit: it becomes a line of that unit's
  implementation outline.
- **It is too big** when any of these holds. It is a parent, or several
  units.
  - A part of it can be used once it lands, before the rest: each command of
    a tool, each page of a site.
  - A part of it waits for something the rest does not (a service not yet
    deployed, an asset, an answer), or another issue waits for one part only.
  - Its parts need an order or dates of their own, or would reach the default
    branch weeks apart.
  - Its acceptance cannot be checked as one list in one sitting.

A title that names an area ("The export page") or needs "and", and an outline
of more than three pull requests, are signs to look for such a part, never
reasons to cut by themselves. A flag with its test and its documentation is
one unit, and so is a form with the action behind it: neither half does
anything alone.

These two tests size units, which pull requests divide further. A step
outside the repository is sized by a test of its own (next section).

Never file an issue for a slice of a unit. Its pull request holds the diff,
the checks and the review, so an issue beside it says the same thing twice.

A plan has two tiers by default: the parent, and the units and steps under
it. Add a tier between them only when a sub-issue itself splits into several
units that each deliver alone, or when one outcome outside the repository
takes three or more steps (next section). A parent tracks: it has no branch
and no outline. A requirement that must land in one piece is one unit, not a
parent.

Blocked by holds between whole issues: until its blockers close nothing of
the later issue can start, and once the last of them closes all of it can.
Name every issue it needs, and none that merely comes before it: a later day
is a date, not a blocker. When only a part waits, or only a part is waited
for, cut the issue there: the switch-on that waits for a signature is a step
of its own, and the unit goes ahead.

GitHub allows 100 sub-issues per parent, eight levels deep, and a parent and
its sub-issues must belong to the same owner. A milestone belongs to one
repository: a sub-issue in another repository takes a milestone of the same
title there.

## Steps outside the repository

While splitting a requirement, ask what has to happen outside the repository
before it is done: an approval, a signed contract, an answer from a vendor, a
key someone issues, a setting changed by hand, a deployment someone runs, a
check on real devices, an announcement. A plan that lists only code looks
finished while the release still waits on one of these.

A unit divides further into pull requests, and each shows who works on it,
how far it is and what proves it. A step has nothing below it: a part of a
step gets a person, a day, a blocker and a proof of its own only as an issue.
So a step is one action, or one request and its answer, and its title names
that action ("Ask the vendor to raise the storage limit"), not the outcome
several actions lead to ("Have storage ready for large exports").

- **A request stays whole**: the asking, the questions that come back and the
  answer are one step, however many days they take, as long as one party is
  asked for one thing.
- **Anything else that can be acted on by itself is a step of its own**: a
  part another person does, a part due on a day of its own, a part that waits
  on another party or another blocker, a part another issue waits for alone.
  An approval and its revocation weeks later are two steps, whoever gives
  both.
- **What one person does in one sitting is one step**, and its parts are the
  lines of its `## Steps`. A title that needs "and" is a sign to look for a
  second step, never a reason to cut by itself.
- **Questions share a step** only when one party answers them and the same
  issues wait for every answer. A question that something else waits for is
  a step of its own, so that its answer unblocks without the others.
- **Three or more steps toward one outcome get a parent of their own** under
  the requirement, which holds what they share and has no steps itself. Two
  stay side by side. What waits for the outcome is blocked by each step it
  needs, not by that parent, which closes only after its last step.
- **What a person does once a unit is merged is a step blocked by that
  unit**: a deployment run by hand, a check on real devices, a sign-off. As a
  line of the unit's outline it would hold the unit open after its code is
  done.

Every step then enters the plan the same way:

- **A step the requirement depends on is a sub-issue beside the code units**,
  with the kind the repository uses for a task. Only an issue can block
  another: a unit blocked by the step waits visibly, and starts as Waiting on
  a board that has that Status.
- **Only steps the parent's acceptance depends on belong in the plan.** The
  team's other errands do not.
- **It ends when a person closes it with evidence**, not when a pull request
  merges. You plan and file such a step; you neither carry it out nor decide
  that it happened.
- **The assignee is the person who does it or chases it.** Someone outside
  GitHub cannot be assigned, so the body names who is waited on. Assign only
  people the user named, since an assignment notifies them; with nobody
  named, file it unassigned and say so in the report.
- **Plan the slow ones first.** A step with a lead time is filed before the
  others, once its parent and its blockers exist, and where there is a board
  goes on it with a Target. Filing starts nothing: say in the report which
  steps someone has to start now.
- **Keep secrets and private terms out.** Never write a secret's value, where
  it is kept, a contract's terms or price, or what someone said in private
  into an issue or a board: a repository or a board can be made public later.
  Link to where the team keeps that detail.

## The board

A board is optional: a plan is complete as issues and relations. One board
shows many requirements side by side, so never make a board per requirement.
A board holds no specification and no acceptance; the parent issue does.

- **On the board**: parent issues and issues with no parent; a sub-issue when
  its own date or Status matters, as a step with a day of its own or a lead
  time does; drafts. Never pull-request-sized slices.
- **Which board**: `github_project_read` with `method: "view"` finds it and
  reports the `route`. A board found through the organization or the viewer
  for a repository the user does not own may be shared or personal: ask
  before filing there. When no board is found, ask whether the plan needs
  one; do not create one unasked.
- **Dates**: a release is a milestone. A schedule is the board's Start and
  Target, set with `fields`. Where the board's date columns mirror the
  organization's issue fields (`issue_field: true` in `view`), the dates are
  the issue's own and are set with `issue_fields` (`Start date`,
  `Target date`). Target is the day the work has to be done by; for an
  outside step, the day its answer is needed. Never work a date out from a
  lead time yourself: ask for it, and leave it unset until someone gives one.
- **Draft or issue**: keep an item a draft while it is undecided whether it
  will be done, or while it has no repository to live in. Turn it into an
  issue with `github_project_item_convert` (never a new issue beside it) once
  it needs a pull request, an assignee or a discussion, or has grown parts
  worth sub-issues. Then write its body in the issue form, make its `After`
  lines blocked-by relations and move its notes into comments.

## Forms

The four parts of a plan hold different things, so each has its own form.

### Titles

An action phrase that states the work, in the repository's language: "Retry
the upload once on a 5xx", not "Upload retries" and not a bare symptom. The
detail goes in the body.

### A draft

A draft has no relations and no comments, so its body carries the order and
the history that an issue keeps elsewhere.

```markdown
Two customers asked for a nightly copy of their notes, and support exports
them by hand today.

**Source**: [call notes with the support team, 2026-11-10](https://example.com/notes/1110)
**After**: Let people export every note in one file
**Together with**: Renew the storage contract

### Notes

- 2026-11-11: sales confirmed both requests
```

`Notes` comes last, so a dated line can be added with `append_body`. A
mention in a draft notifies nobody.

### A parent issue

- `## Overview`: the outcome and why, in one to three lines.
- `## Details`: constraints, principles, what the plan leaves out on purpose
  and the business decisions still open, each with where it will be settled.
  Long research goes in comments on the parent; this section keeps what the
  units must respect.
- `## Plan`: every sub-issue still in the plan as `- #n`, with one line on
  what it delivers, which the sub-issue panel does not say. A finished one
  stays in the list; a dropped one leaves it. No checkboxes: the panel shows
  progress. The list gives no order; blocked-by does.
- `## Acceptance`: the checks run after every sub-issue is done, as `- [ ]`.
  Never "all sub-issues closed", which says nothing the panel does not.

A parent under another parent takes the same form. It is one line of the
upper `## Plan`, and its own sub-issues are named in its own.

### A unit that code delivers

A sub-issue, or an issue with no parent.

- `## Purpose`: the single goal, in one or two lines.
- `## Requirements`: what must hold, as bullets. What you chose yourself and
  the user has not seen is no requirement yet: it is an open decision.
- `## Research` (when there is any): the facts the requirements rest on, each
  with its source. Copy in what the unit relies on from the parent's
  research, so the unit reads on its own after the parent closes.
- `## Implementation outline`: the pull requests expected, as prose bullets,
  each saying what it delivers. Every line is a pull request: what a person
  does once it is merged is a step of its own. This list, not a set of
  issues, is how a unit splits, so changing the split is a text edit.
- `## Open decisions`: what must be settled before the unit starts, each with
  the way you would go. They are left open at planning on purpose: a later
  unit's boundaries depend on how the earlier ones turn out. Leave the section
  out when nothing is open.
- `## Acceptance`: the checks that say it is done, as `- [ ]`.

### A step outside the repository

```markdown
## Purpose

Exports of large accounts fit in the vendor's storage.

## Steps

- [ ] Send the limit increase request through the vendor's form
- [ ] Answer the questions of the vendor's review

**Waiting on**: the vendor's account team, who answer within ten business days

## Acceptance

- [ ] The storage console shows the new limit on the production account
```

`## Steps` is the checklist of that one action or request, in the order its
assignee works through it. A line that could be acted on by itself is a step
of its own (see "Steps outside the repository"), not a line here. `Waiting
on` names one party. A step that asks for a decision gives the question as it
is asked and what is known so far and, when other work goes ahead meanwhile,
`**Until answered**:` with what the plan assumes and what that assumption
decides.

It has no outline and no open decisions: something not yet known about the
step is its first line ("Find out what the vendor's review asks for"), and a
decision the business still owes belongs in the parent's `## Details`. When
the step is closed, `## Evidence` says what shows that it happened: a link, a
date, who confirmed. Never the secret itself.

### Rules every body follows

- **A section is fixed by its meaning, not its wording.** Read a recent
  parent and one of its sub-issues first and reuse the words the repository
  already gives each meaning. Where it has none, translate the name once into
  the repository's language and keep that word in every later body.
- **Only the sections that apply.** No empty heading, no "N/A".
- **No relation in text**, the parent's `## Plan` aside. No `Parent: #n`, no
  step numbers, no percentage.
- **An issue's body is the specification as it stands now.** It has no dated
  sections and no struck-out text (see "Changing a plan").
- **Write references GitHub turns into links**: `#12`, `owner/repo#12`, a
  permalink with a commit and a line range for code, and a named link such as
  `[the vendor's reply, 2026-11-20](URL)` for anything else. Never a bare
  URL, and never a path on a machine. A source with no link is named in
  words: who said it, and when. Put a long log in `<details>`. Write `@name`
  only to notify.

## Filing a plan

### 1. Read before writing

- **A twin**: `github_issue_read` with `method: "list"`, `state: "all"` and
  the requirement's key words in `query`. Extend the issue that exists
  instead of filing a second one.
- **The repository's habits**: `view` a recent parent and one of its
  sub-issues. They show the section names, the kinds, the milestone titles,
  who is assigned, and whether the repository has issue fields
  (`issue_fields: null` means it has none).
- **The board**, when the board tools are there: `view` reports the route
  that found it, its Status options (is there a Waiting?) and its date
  fields.

Ask the user only what a read cannot tell: the release, the dates, who does
each outside step, and which board when several match.

### 2. Show the plan and wait

Filing notifies people and cannot be taken back: these tools close an issue,
they never delete one. So show the plan first and wait for a yes.

```text
Parent    Let people export every note in one file     v2.0 · Roadmap, Target 2026-12-15
├ unit    Export every note from the settings page
├ step    Ask the vendor to raise the storage limit    @mika · Target 2026-11-28
├ unit    Attach files to the export                   blocked by the vendor step
├ unit    Document the export in the help pages        blocked by the first unit
└ parent  Release the export to customers
  ├ step  Turn the export on for the support team      Target 2026-12-08 · blocked by both export units
  ├ step  Turn the export on for every account         Target 2026-12-14 · blocked by the step above
  └ step  Announce the export to customers             Target 2026-12-15 · blocked by the step above
Draft     Offer scheduled exports                      not decided
Left out  Exports of suspended accounts, a progress bar for large accounts
```

**A choice that lasts is a question of its own, above the tree**: one that
somebody has to live with after the work is done, such as a patch of software
that others maintain, a new dependency or service, stored data or an interface
that others rely on, a running cost, or anything that cannot be taken back.
Say what it takes to keep, what the way that does without it gives, and which
you would take. As a word in a unit's line or in what is left out, it is
agreed to unseen. What the user has already chosen, in the request or since,
is not asked again: say in a line what it takes to keep. A choice is written
down as theirs, with its reason, in the parent's `## Details` or in the body
of an issue that has no parent.

The tree is what the user agrees to. Show a body with it when the body holds
a choice the user should see, or when asked. Say which choices you made
without asking (a kind, a milestone, a split), so they can be changed before
anything is written. `Left out` names what the walk found and the plan does
not cover, so that leaving it out is the user's choice; leave the line out
when the walk found nothing. What the user pulls in becomes a unit or a step
before filing, and what stays out is said in the parent's `## Details`, or in
the body of an issue that has no parent.

Say under the tree what comes next: the plan is filed, and then its first unit
has its kickoff (`github-delivery`), where the user sees what it will change
before it is built. A plan whose only unit can start at once is shown together
with its kickoff, so that one answer covers both.

### 3. File in order

1. **The parent**: `github_issue_create` with its body, `kind`, `milestone`,
   and `project` with `fields` when it goes on a board. Its `## Plan` holds
   the sub-issues' titles for now.
2. **The sub-issues, blockers first**, so every `blocked_by` names an issue
   that exists: `github_issue_create` with `parent`, `blocked_by`,
   `milestone`, `assignees`, and `project` with `fields` for those that go on
   the board. A parent among them is filed before its own sub-issues.
3. **Each parent again**: `github_issue_edit` with the body whose `## Plan`
   names each sub-issue as `#n`.
4. **Drafts**: `github_project_item_create`.

A milestone that does not exist stops a call before anything is written.
Pass `create_milestone: true` only when the user agreed to a new milestone.

When a result lists `errors`, the issue or draft exists and one later step
failed. **Never create it again.** Fix that step on what exists, with
`github_issue_edit`, `github_issue_relate` or the board tools. When a result
has `foreign: true`, the repository is someone else's: stop and confirm
before filing the rest there.

### 4. Check what was written

- `view` each parent: it has as many sub-issues as the plan.
- `view` each issue that waits on another: its blocked-by lists the blockers.
  `dependencies_error` set means they could not be read, not that there are
  none.
- On a board, `item_list` with `content_repo` shows each item with its Status
  and dates.

Then report the plan as links, what failed and how it was fixed, the choices
made without asking, the outside steps someone has to start now, and anything
only the web UI can do. End with the kickoff of the first unit that can start,
or with what it waits for; one that came with the plan is not shown again.

### When tools are missing

- **No board tools**: the plan is issues and relations, and every rule above
  about a board is skipped. A release is still a milestone. A date goes in
  the organization's issue fields where it has them; where it has none, the
  day an outside step's answer is expected goes in its `Waiting on` line. An
  undecided idea that would have been a draft is not filed as an issue: tell
  the user about it.
- **No write tools**: do steps 1 and 2, then hand over every part as text in
  its form, ready to file. Say plainly that nothing was filed.
- **A personal account's repository** has no issue fields, so dates live only
  on a board.

## Changing a plan

A plan changes: a direction is dropped before the work starts, a later unit
settles something that reshapes an earlier one. Keep three things apart.

| Place                | Holds                                                      | Why                                                               |
| -------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------- |
| an issue's body      | the specification as it stands now                         | whoever opens the issue sees the truth without reading the thread |
| a comment            | what changed and why, for whoever works from the old words | an edit to a body notifies nobody and keeps no reason             |
| relations and fields | order, parentage, release and dates                        | written in a body, they go stale                                  |

A requirement, a decision or an acceptance check lives in a body, never in a
comment alone: a comment explains one, or holds the research behind it.

Read [Changing a plan](references/changing-a-plan.md) before the first write
to a plan that is already filed. It gives the order of a change, how a body
is rewritten, when a change takes a comment and how that comment is written,
what a decision that reaches other issues takes, what each kind of change
takes, how an issue that holds too much is cut smaller under its own number,
and how units are split, merged and moved between tiers.

## Before you finish

- The requirement was walked as the people who meet the result, and the user
  saw what the plan leaves out before the first write.
- The shape came from the tests: one unit is one issue, several are a parent
  with sub-issues, and no issue stands for a slice of a unit.
- Every blocked-by holds between whole issues, and every issue names each
  blocker it needs: when the last one closes, all of it can start.
- Every step outside the repository that the acceptance depends on is in the
  plan as one action or one request and its answer, blocks what cannot start
  without it, and names who does it or the one party waited on.
- No implementation outline holds a line that is not a pull request, and no
  `## Steps` holds a line that could be acted on by itself.
- Order, parentage, release and dates are relations and fields. No body
  repeats them, the parent's `## Plan` aside.
- Every body you wrote has its form, in the repository's own words, with no
  empty section and no secret.
- The user agreed before the first write, and a choice that lasts was put to
  them as a question of its own, with the way that does without it, unless
  they had made it already.
- After filing, the parent, the blocked units and the board, where there is
  one, were read back and match the plan.
- After a change, each open body says what is true now, and no decision sits
  in a comment alone. An issue in use has one comment that says what changed
  and why, with the replaced lines quoted; an issue not in use has none, that
  of its kickoff aside.
