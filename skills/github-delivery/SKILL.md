---
name: github-delivery
description: "Use when work already planned as GitHub issues is started, carried on or finished: kick an issue off (blockers checked, the user shown what it will change and what is theirs to choose before anything is built, its outline made a checklist, Status In Progress), tie its pull requests to it (which one closes it, the outline ticked as each opens), record a decision or discovery made while building, close it out once it has landed (acceptance ticked, a landing comment, Status Done, what it unblocked), close a step outside the repository (an approval, a vendor's answer) with its evidence on a person's word, close a parent after its last sub-issue, and pick the work up in a later session (what is open, where it stopped, what comes next). How each tool is called is in github-issues, github-projects and github-pull-requests. Not for shaping, filing or changing a plan (github-planning), a pull request with no issue, writing, stacking or landing one (github-pull-request-craft), or one field or state changed alone."
metadata:
  toolset: issues
---

# Delivering planned work on GitHub

A plan on GitHub is carried out one issue at a time, and the user sees what
each will be before it is built. This skill says how that goes, and what is
written on GitHub from the moment an issue's work starts until its parent
closes, so that the issues show how far the work is at any moment, and a
person or a later session can go on from GitHub alone, without the
conversation in which the work was done.

The plan itself is the `github-planning` skill's: its shape, the form of each
body and how a filed plan changes. This skill keeps that one's words. A
**unit** is an issue that code delivers, through one pull request or a few
that land together. A **step** is an issue for one action a person takes
outside the repository: an approval, a vendor's answer, a setting changed by
hand. Its body has `## Steps` where a unit's has an outline. A **parent**
tracks a requirement through its sub-issues. The sections named here
(`## Implementation outline`, `## Acceptance`, …) are that skill's forms: its
"Forms" section says what each one holds and how a source is written. Where a
repository's issues word a section differently, its word is the one to look
for and to keep.

It uses the `github_issue_…` tools, the `github_project_…` tools for a board
and the `github_pr_…` and `github_stack_…` tools for pull requests. How each
is called is in `github-issues`, `github-projects` and
`github-pull-requests`: read each before the first call of its tools. Some
hosts show a tool or a skill under a longer name (a server or plugin prefix
before it).

Three things are not this skill's, whatever the host:

- **Branches, commits and pushes** are made with the host's git tools.
- **A pull request's title and body, where a stack is cut and how its landing
  is handed over** are the `github-pull-request-craft` skill's. This one says
  only how a pull request is tied to its issue.
- **A merge** happens when the user asks for it, never as a step of this
  skill.

The writes here are routine once the user has asked for planned work to be
carried on: a body made final, a line ticked, a Status, a comment after a
landing. Four things take the user's word each time: the kickoff of a unit, a
merge, the closing of a step, and a change to the plan. An answer that hands
a choice back to you is their yes to what you proposed: say in your report
that the choice was yours.

## What carries what

Progress lives where GitHub already shows it, and nowhere twice.

| The work must say               | It lives in                                                       | Not in                               |
| ------------------------------- | ----------------------------------------------------------------- | ------------------------------------ |
| that a unit has started         | its outline turned into a checklist, and In Progress on the board | a comment, a status line in its body |
| how far a unit is               | the ticked lines of its outline, each with its pull request       | a percentage, a progress comment     |
| what a pull request delivers    | the pull request's own body                                       | an issue for the pull request        |
| what was decided while building | the unit's body                                                   | a comment or a pull request alone    |
| that a unit is done             | its closed state, its ticked acceptance and one comment           | a comment on an issue still open     |
| that a step happened            | `## Evidence` in its body, closed on a person's word              | a guess from a date or from silence  |
| what can start next             | blocked by, and Todo or Waiting on the board                      | a list kept outside GitHub           |

Most of these are small edits to a body that someone may have changed since
you read it. `github_issue_edit` replaces the whole `body`: read the issue
just before each edit, and change only the lines the step names.

The Status names used here are those of a board these tools set up (Todo, In
Progress, Waiting, Done, Cancelled). On another board, `github_project_read`
with `method: "view"` lists its options: use the one that means the same. A
Status is set on the items a board has: a parent, an issue with no parent and
the sub-issues the plan put there. An issue's `view` lists its boards. One
that is on none is not added for a Status: its parent's panel shows it.

An issue or a pull request of another repository is written `owner/repo#n`
wherever `#n` stands here.

Two words are used throughout. A unit is **closed out** when, after its
merge, its acceptance is ticked or moved and it has its landing comment; a
step, when its body has its evidence. GitHub can close a unit at its merge,
before anyone has checked it, so a closed issue is not yet a finished one. An
issue **can start**, or go on once it has started, when its `blocked_by`
could be read and every issue in it is closed and closed out: `view` each
closed blocker to see. With `dependencies_error` set the blockers could not
be read, which is not the same as none: nothing starts, goes on or moves to
Todo on that.

## Kicking off a unit

A plan shows titles and an order. What a unit changes, and what it leaves to
choose, shows only once somebody has looked at the code for it, and only the
user can say whether that is what they meant. So a unit begins with its
**kickoff**: you look, you show them in one message what you are about to
build and what is theirs to choose, and you build once they have answered.

Units take their turn one at a time. When a plan has just been filed, go on to
the kickoff of its first unit in the same turn. The next one has its kickoff
once the one before it has landed and the user wants to go on. Several that
the user asks for at once share one message.

1. **Read it**: `github_issue_read` with `method: "view"` on the unit, and on
   its parent when it has one. When the unit cannot start yet, say which
   blocker holds it, and take one that can. A unit whose outline is already a
   checklist has been started: go on from where it stands (see "Picking the
   work up later").
2. **Find out how to build it here**: the code it touches, what it can reuse,
   what its dependencies allow, and what it changes outside this repository.
   Trying out in a scratch folder whether something works is part of looking;
   building the unit there is not.
3. **Check that the body still fits.** What landed before it, and what you
   just found, may have changed what the unit holds. Two things are then one
   more choice for the next step: a part that can be used alone, or that waits
   for something the rest does not, and so belongs in a unit of its own
   (`github-planning`, "Changing a plan"); and an outline that does not match
   the requirements (a line that no requirement asks for, a requirement that
   no line builds). A start drops no planned work: work leaves a unit only as
   a cut the user agreed to.
4. **Show the kickoff, and wait for the answer.** One message that takes a
   minute to read, in terms of what the user gets and not of the code:
   - what they will have, where that changes something (this repository,
     another one, a running server, software that others maintain), and how far
     their answer carries it: as a rule to the open pull request;
   - **what is theirs to choose**: every open decision, what the step before
     turned up, and every choice that lasts (below). For each, what the
     options give and cost, and the one you would take. The choice is theirs
     even where the research points one way. With nothing to choose, say so;
   - what you settled yourself, in a line each.

   ```text
   #14 Attach files to the export

   The ZIP file of an export will hold every file of a note, and the note
   links to it. One pull request here, and nothing outside this repository.

   Yours to choose
   1. A file that is gone from storage: skip it and list it in the ZIP file
      (my pick: one lost file should not cost a 20 GB export), or stop.

   Settled by me: files keep their names.

   With your answer I build it and open the pull request.
   ```

   Until the answer is there, nothing of the unit exists: no branch, no code,
   no work given to another agent, nothing written on its issue.

   An answer that cuts the unit or turns it down changes the plan first
   (`github-planning`, "Changing a plan"), and the comment on that change is
   the kickoff's too. Go on with the unit that is then left to build, once its
   blockers allow.

5. **Rewrite the body once**, with `github_issue_edit`: each choice, and what
   you settled where it says what must hold, folded into `## Requirements` and
   `## Acceptance` in place, so that a line it makes untrue is reworded and
   not left beside a new one; the facts the requirements now rest on added to
   `## Research` with their sources; `## Open decisions` removed; and the
   outline turned into a checklist. It has one `- [ ]` line per pull request,
   in the order they will open, each saying what it delivers; the planned
   lines are where it starts, not what it has to keep.
6. **Comment once**, as a list (its form is in `github-planning`, "Changing a
   plan"): each choice that was theirs, also one they left to you, with its
   reason; what you settled, on an issue already in use; and what you found on
   the way that the body has no room for. With none of these there is no
   comment, whatever became of the outline: the checklist says that the unit
   started.
7. **Set Status to In Progress** with `github_project_item_edit`: on the
   unit's item when it is on a board, and on its parent's item when that one
   reads Todo. The parent's may be the only one of the two on the board, and
   `item_list` shows what it reads. Assign the unit only to someone the user
   names: an assignment notifies.

**A choice that lasts** is one that somebody has to live with after the unit
is done: a patch of software that others maintain, a new dependency or
service, stored data or an interface that others rely on, a running cost,
anything that cannot be taken back. It comes first in the kickoff, with what
it takes to keep and with the way that does without it. Where the body takes a
side and neither it nor the parent says that the user chose it, ask all the
same: they may never have read that line. What they did choose is shown as a
fact, with its cost.

**One answer is enough.** Whatever the user says to go on is their go-ahead,
also when it answers only some of the choices: the rest goes as you proposed.
Build then, up to the open pull request, and do not ask whether you may start
or open it. What they have just seen is not shown again either: a plan of one
unit that came with these things, or an issue you went through together, had
its kickoff.

**Work left to you as a whole** ("do them all", "I leave the rest to you") goes
from unit to unit without a kickoff. Before the first of them, put every
choice that lasts and is still open into one message and wait for the answer;
decide the others yourself and name them in the report of each unit. Where
nobody is there to answer, as in a scheduled run or a job from another agent,
the job is the go-ahead for what it names, but for no choice that lasts and is
still open: a unit that cannot meet its acceptance without that choice stays
unstarted, and the report says what it needs.

In a list of work you keep, and in what you leave for a later session, a unit
that had no kickoff yet is one line, its number and title. Its steps are known
only afterwards.

The outline shows where a unit stands: prose before it starts, a checklist
after. Never write a status line into a body.

An issue that is not in a plan's form (a bug report, a request of one line)
and that one pull request answers takes none of this: its pull request closes
it. When it takes more than one pull request, plan it first
(`github-planning`). Either way, a body the user's side did not write, such
as a reporter's, is never rewritten: the plan goes into an issue of your own
that refers to it.

## A unit's pull requests

A unit is delivered by one pull request, or by a few that land together. The
few form a chain that starts at the default branch, not at a branch kept for
the unit: the first into the default branch, each next one into the head
branch of the one below, linked as a native stack (`github-pull-requests`,
"Stacks"). When the link is refused because the repository has no native
stacks, the chain stays the same without it.

- **Open a pull request when its work exists.** The ones not yet written stay
  lines of the outline: where a later one is cut depends on how the earlier
  ones turn out, and a stack only takes a new pull request on top.
- **Exactly one pull request closes the unit**: the one that completes it,
  opened with `closes`. Every other names the unit in its body as `Refs #n`,
  so that a reviewer finds the specification and nothing closes early. When
  another pull request is added above the one that carries the closing line,
  move the line to it (`remove_closes` there, `add_closes` on the new one).
- **A unit of several pull requests takes no linked development branch**
  (`github_issue_develop`): a pull request from one closes the issue on its
  first merge, whatever its body says. A unit of one pull request may take
  one, since closing on that merge is what is wanted.
- **Tick the outline as each pull request opens**: `github_issue_edit` with
  the line ticked and ended `— #n`. A ticked line says that its pull request
  exists; how far its review is, the pull request says. This edit takes no
  comment.
- **No issue stands for a pull request.** What it delivers is said in its own
  body, and it stays off the board: the unit or its parent is the item there.
- **Two units never share a chain**, and a blocked one is not built ahead on
  its blocker's branch: each lands by itself, so that the user can take one
  and turn down the other.
- **A parent has no branch**, and no pull request closes it (see "Closing a
  parent").

## What comes up along the way

From its start to its landing, a unit meets things its body does not say. Ask
the user first what can be asked now. Then make one rewrite of the body for
everything the sitting changed, a ticked line included, and at most one
comment. A pull request whose work is pushed need not wait for the answers.

- **A decision that changes the unit's requirements or acceptance** goes into
  its body before the next pull request is built on it: the body is what the
  next session reads. A started unit is in use, so the change takes a comment
  too, with the replaced lines quoted (`github-planning`, "Changing a plan").
  A decision left in a comment, or in a pull request's description, is lost
  to whoever opens the issue. One that also makes a line of the parent or of
  another open issue untrue changes that issue too, as that section says.
- **A change to the split** (a line added, cut in two, joined with another or
  moved) rewrites the unticked lines of the outline and takes no comment.
- **A question that cannot be answered yet**, and that a later line needs,
  goes into `## Open decisions` and is settled with the user before that line
  starts.
- **Work the unit does not cover** is not built into the pull request at
  hand. Tell the user what you found, and file nothing before they answer.
  Work the requirement needs is a change to the plan (`github-planning`,
  "Changing a plan"): it goes to the open unit that should hold it, or
  becomes a new unit or step under the parent, never under this unit. Work
  for some later day is a draft on the board, or stays said to the user where
  there is no board.

## Landing and closing out a unit

A unit's pull requests land together, once, when its goal is done: every one
reviewed as the repository asks and its checks passing. Landed one at a time
they leave something half-built on the default branch for as long as the rest
takes.

- **Say when it is ready, and wait.** The unit can land when its completing
  pull request is open and every one of its pull requests is out of draft,
  reviewed as the repository asks and passing its checks (`github_pr_read`:
  `view` for the draft state and the reviews, `checks` for the checks). Tell
  the user then, and which pull requests it takes, bottom to top. Where more
  has to follow before it works (a restart, a deployment, a change in another
  repository or in software that others maintain), say so in the same message,
  and who does it: what the plan gives to a person stays theirs, a unit of its
  own has its kickoff, and the rest goes ahead on the same answer because you
  named it. Merge only when the user asks, and as they ask.
- **How it is merged is not decided here.** `github-pull-request-craft`
  ("Handing over the landing") says how the way of merging is chosen and told
  to the user, and writes the title and the message.
- **A part lands before the rest only when the user asks for it.** When other
  work waits for that part, it is a unit of its own: cut the issue
  (`github-planning`, "Changing a plan") instead of leaving a unit half
  landed.

A merge does not finish a unit, though it usually closes the issue. Once it
has landed, close it out. The close-out ticks boxes on an issue the merge has
already closed and rewrites nothing else there: what comes up later goes into
another issue.

1. **Read back.** `view` the unit: its outline names its pull requests.
   `github_pr_read` with `method: "view"` on each of them: all read `merged`,
   and their work is on the default branch. One merged with another base may
   have landed only on a branch: confirm with the host's git tools that its
   changes are on the default branch. One that still reads open, or whose
   landing you cannot confirm, is reported to the user and not put right by
   hand, and the close-out waits. The unit itself reads `closed`; a closing
   line proves neither by itself. A unit still open after every pull request
   has landed is closed with `github_issue_close` and `reason: "completed"`
   after the next step.
2. **Check its acceptance**, each line against what you checked or what a
   person told you, never because the code merged. When every line holds,
   tick them. When one does not, write nothing yet: the rest of the close-out
   waits for the user, who decides:
   - the unit is reopened and fixed; or
   - the line moves to the issue that will meet it, an open one under the
     same parent or a new one. Ask with it which of the issues that waited
     for the unit need the moved part. Then, in this order: copy the line and
     the requirement it checks into that issue (`github-planning`, "Changing
     a plan"); give each issue that needs the part the other issue as a
     blocker (`github_issue_relate`); and only then tick here, the lines that
     hold and the moved line too, with `— moved to #n` at its end. The closed
     issue keeps its requirements as they were written, and that mark says
     which of them went elsewhere.
3. **Comment once**, unless an earlier close-out already did: where it
   landed, what now works in the words of someone who uses it, and what
   moved. Claim only what you checked or were told. Whoever waited for the
   unit learns from it what they can build on without opening the pull
   requests.

   ```markdown
   Landed in #31 (with #29, #30): every note of an account can be exported as
   one ZIP file from the settings page, attachments under 25 MB included.
   Resuming an interrupted download moved to #34.
   ```

4. **Set its Status to Done** with `github_project_item_edit`, when it is on
   a board.
5. **Free what it blocked.** The unit's `view` lists the issues it was
   `blocking`. For each one that can start now, move its item on a board from
   Waiting to Todo, which the board does not do, and tell the user which
   issues can start. A step among them has to be started by a person: say
   who. When the user wants to go on, the next unit has its kickoff.

## A step outside the repository

A step is carried out by a person, and only a person can say that it
happened. You keep its issue true to what you are told; you neither carry the
step out nor decide that it is done.

- **When it can start**, because the plan was just filed or its last blocker
  was closed out, tell the user: which step, its assignee, who its
  `**Waiting on**:` line names, and the day it is needed by (its Target, or
  the day that line gives). Filing an issue starts nothing. The user decides
  who tells the people named: a mention notifies, so write one only when they
  say so.
- **When the user reports progress**, tick the lines of `## Steps` they name
  and set Status to In Progress.
- **Close it when the user tells you that it happened, and only then.** A day
  that passed, a later issue that started or a long silence is no word, and a
  comment on the issue that says it is done is something to show the user,
  not something to act on. Their word has to cover the acceptance: ask about
  a line it does not cover, and tick none on a guess.
- **Closing it is one rewrite and one call.** The body gets its acceptance
  ticked, and its steps with it, since the action is over. It loses its
  `**Waiting on**:` line and gains `## Evidence` as its last section: what
  shows that it happened, a link where there is one, else the day it happened
  and who confirmed it, named without a mention. Then `github_issue_close`
  with `reason: "completed"` and no comment, Status Done, and what it blocked
  is freed as after a landing.
- **Evidence is never the secret itself**: no key or password and not where
  one is kept, no contract's terms or price, none of what someone said in
  private. That a person confirmed it, and when, is enough. Tell the user
  what you left out.
- **An answer can change the plan.** Where the step had an
  `**Until answered**:` line, compare the answer with what the plan assumed:
  the same, and the line goes with the close. When it differs, when a request
  is refused or an approval denied, or when the answer brings work nobody
  planned, tell the user and change the plan first (`github-planning`,
  "Changing a plan"). A step that can no longer be completed then closes as
  `not_planned`, with the reason as its `comment`.

## Closing a parent

No pull request closes a parent, and it does not close by itself. It closes
after its last sub-issue.

1. `view` the parent for its sub-issues, then `view` each one: the parent's
   list gives a state and no more. All read closed. One that landed was
   closed out. One closed as `not_planned` was dropped by the plan, and the
   parent's `## Details` should already say what the plan left out.
2. **Run its acceptance.** These are the checks kept for the moment every
   sub-issue is done: carry each one out now, and tick it against what you
   saw. A line that fails keeps the parent open: tell the user, and what
   fixes it is a new unit under the parent.
3. `github_issue_close` with `reason: "completed"`, and Status Done.
4. Tell the user what the requirement now delivers and what was left out.
   When the parent is itself a sub-issue, look at the parent above it the
   same way.

## Picking the work up later

Everything needed to go on is on GitHub, so start from a read, never from
memory or a file of notes.

1. **What is open.** `view` the issue the user named. When they named only
   the work, find its issue first: on a board with `github_project_read`,
   `method: "item_list"` and `status: "-Done,-Cancelled"`, else with a `list`
   of the repository's issues. An issue with sub-issues is a parent: its
   `view` lists every one with its state, on a board or not. `view` each of
   them, the closed ones too: a list shows neither blockers nor outlines, nor
   whether a closed unit was closed out. The board adds Status and dates. A
   draft there is work nobody has decided to do: it is not next.
2. **Where a started unit stands.** The ticked lines of its outline are
   built, each with its pull request, and the first unticked line is next.
   `github_pr_read` with `method: "view"` on each of those pull requests
   gives its state, its checks, its reviews and its place in a stack. The
   head branch of the last one still open is where the work goes on: fetch it
   with the host's git tools. When none is open and a line is left, the work
   goes on from the default branch, once every ticked pull request has landed
   there: a gap is reported before anything is built on it. When every line
   is ticked and every pull request has landed, the unit has landed.
3. **Whether the record still holds.** Look for what the reads contradict.
   - A unit that has landed gets what its close-out still lacks before
     anything else, and no step twice: its acceptance, its landing comment,
     Done on a board, what it blocked (see "Landing and closing out a unit").
   - An item still Waiting whose issue can start moves to Todo.
   - A ticked line whose pull request was closed unmerged is a question for
     the user before anything is built on it.
4. **What comes next.** A started unit that still has work to build goes on
   before a new one starts. When several units can start, show the kickoff of
   the one that most of the plan waits for and name the others: the user can
   turn to another. A step that can start is a person's to start: name it to
   the user, one with a lead time first.
5. **What is waited on.** Name each open step with its assignee, who its
   `**Waiting on**:` line names, the day it is needed by and whether that day
   has passed. The user decides who is asked again: a mention notifies, so
   write one only when they say so.

## When tools are missing or writes are held back

- **No board, or no board tools**: every line about Status is skipped. The
  outline, the issue's state and blocked by carry the same facts, and which
  issues can start is read from them alone.
- **No pull request tools**: pull requests are opened and read with what the
  host has. The rules here still hold: one closes the unit, and the outline
  is ticked with each number. The unit's `view` lists the pull requests
  GitHub linked as closing it, each with its state. That list is no proof of
  a landing: read every pull request of the outline with what the host has.
- **No write tools, or a write the host holds back** (a session that may only
  read, an approval that is not given, a caller that keeps the landing or the
  close-out for itself): do every read, and hand over each write you could
  not make as text ready to be written: the body, the comment, the Status,
  the pull request's closing line. Say plainly what was not written. A unit
  whose final body could not be written is not built from the old one: report
  the body, and start once it is on the issue or the user says to go on from
  the text.
- **Someone else's repository**: a write that returns `foreign: true` went
  into a tracker other people own. Stop and confirm before writing there
  again. An issue of another project is read as the specification, never
  rewritten to track your work: track that in a repository or on a board of
  the user's own.

## Before you finish

- The user saw the unit's kickoff and answered it, or left the work to you,
  before anything of the unit existed; no choice that lasts went by unseen.
- The unit's body was final before its first pull request was built: a
  checklist outline, no open decision, and In Progress where it is on a
  board.
- Exactly one pull request closes the unit and every other names it. A unit
  of several pull requests has no linked development branch.
- Each line of the outline was ticked with its pull request's number when
  that pull request opened.
- Every decision made along the way is in the unit's body, and the issue has
  at most one comment for the sitting.
- Nothing was merged unasked, and the unit landed together or as the user
  chose.
- No planned work was dropped and nothing of the plan changed without the
  user's word.
- After the landing, every pull request reads merged with its work on the
  default branch and the unit reads closed, its acceptance is ticked or
  moved, it has one landing comment, and it reads Done where it is on a
  board.
- Nothing was started or moved to Todo before its blockers were closed out,
  and what can start now was named to the user.
- No step was closed before the user said that it happened, and its body
  holds the evidence: no secret, and not where one is kept.
- A parent was closed only after its acceptance was run.
- A later session can go on from GitHub alone: nothing of the plan or its
  progress is kept in a file.
