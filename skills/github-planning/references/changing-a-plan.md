# Changing a plan

Read this before the first write to a plan that is already filed. It follows
the skill's main file, which says what a body, a comment and a relation each
hold, and gives the form of every body named here.

## The order of a change

1. **Find what it touches.** `view` the parent and each open sub-issue, and
   look for lines the change makes untrue: in the units, and in the parent's
   `## Details` and `## Acceptance`.
2. **Say what you will change**: which bodies, which relations, what is filed
   and what closes. When all of it follows from a decision the user stated,
   go on. When you had to choose something they did not say (a unit dropped
   or added, a new split, a date), wait for a yes.
3. **File what is added**, so it has a number.
4. **Rewrite each open unit it touches**, and comment on those in use (the
   next three sections).
5. **Bring the parent in line**, in one rewrite: its `## Details` and
   `## Acceptance` where they changed, and its `## Plan` lines. Comment on it
   when units were added, dropped, split or merged.
6. **Change the relations and dates** (see "What each change takes").
7. **Close what is dropped.**
8. **Read back** the issues you changed. On a board, move a unit whose last
   blocker went away from Waiting to Todo: the board does not do it. When a
   read-back differs from what you wrote, report it; do not write again
   without finding out why.

The bodies come before the relations, so nobody is unblocked into an outdated
specification.

## Rewriting a body

1. `view` the issue just before the edit and keep the lines you are about to
   replace. `body` replaces the whole text, so a fresh read also keeps what
   someone else added since.
2. `github_issue_edit` with the new `body`, rewritten in place: no "Update"
   section at the end, no struck-out text, no date. Change only the lines the
   change touches; every other line stays as it was.
3. `github_issue_comment` when the change takes one (next section).

## When a change takes a comment

Every change rewrites the body. A comment is for a reader who already works
from the old words: it reaches them and keeps the reason. Where nobody does
yet, it is noise that hides the comments that matter.

An issue is **in use** when its `view` shows any of these:

- In Progress on a board, a linked branch or a pull request;
- an assignee;
- an implementation outline that has become a checklist, or a ticked step;
- a comment from someone other than its author.

| The change to a body                                                  | Takes                                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| requirements, acceptance or scope, on an issue not in use             | the body only; a reason they now rest on goes in `## Research` or `## Details` |
| the same, on an issue in use                                          | the body, then a comment                                                       |
| open decisions settled so that the work can start                     | the body, then one comment that lists each decision and its reason             |
| a parent's `## Details` or `## Acceptance`                            | the body only; the units it changes follow the rows above                      |
| a parent's `## Plan`, when units were added, dropped, split or merged | the body, then one comment that names them                                     |
| a typo, a clearer wording, a box ticked, a pull request number added  | the body only                                                                  |

## Writing the comment

A comment has no template. Write it as you would tell a teammate.

- **The first sentence says what changed.** A notification and the thread's
  overview show only the start.
- **Quote the lines that were replaced** with `>`, after that sentence. The
  old words are gone from the body, and the quote lets a reader see what
  became what without opening the edit history. Quote only the lines that
  changed. For a section rewritten as a whole, name the section instead, or
  fold the old text in `<details>`. Quote nothing when lines were only added.
- **Then the reason**, and `#n` when another issue caused the change.
- **One comment per issue for one sitting.** Everything one piece of work
  changed on an issue goes in one comment, a blocker that went away included.
  Several changes are a list under the first sentence, each item one change
  with its reason. Never a comment per decision.

```markdown
Attachments over 25 MB are now linked from the export instead of embedded.

> - Attachments are embedded in the export file

#13 settled that the vendor's limit stays at 5 TB, and a large account's
export does not fit under it with its attachments inside. The requirement is
rewritten to say so, and the acceptance check on the file's size is new.
```

```markdown
The open decisions are settled, and the requirements now say so.

- The export runs as a background job: a large account outlasts one request.
- The file is a ZIP of Markdown files, one per note: both customers asked.
```

## A decision that reaches other issues

- **The reason is told on every issue in use that it changes.** Each gets its
  own comment, which says what changed there and why, and names the issue
  that prompted the decision as `#n`. A reader of one issue should not have
  to find another to learn why it changed.
- **A decision taken in conversation is written out** in the repository's
  terms, in the body and those comments: nobody can follow a link to one.
- **An issue already closed is not rewritten**: it records what was done.
  When the decision adds work that no open issue covers, that work is a new
  issue under the parent, which refers to the closed one. When you cannot
  tell whether an open issue covers it, ask.
- **Do not rewrite a body the user's side did not write**, such as a
  reporter's issue: propose the change in a comment, and plan in an issue of
  your own that refers to it.

## What each change takes

| The change                        | Do                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| requirements, acceptance or scope | rewrite the body; comment when the issue is in use                                                                 |
| the order                         | `github_issue_relate` with `add_blocked_by` or `remove_blocked_by`; comment when it changes what someone can start |
| a release or a date               | set the milestone or the date; comment only when someone relies on the old one                                     |
| a unit is added                   | file it under the parent with its blocked-by, and add its line to the parent's `## Plan`                           |
| a unit is dropped                 | `github_issue_close` with `not_planned` and the reason as its `comment`; remove its `## Plan` line                 |
| an issue holds too much           | cut it smaller under its own number (see "Cutting a filed issue smaller")                                          |
| a decision is still missing       | add it to the unit's `## Open decisions`; comment only when someone has to answer it                               |
| a draft changes                   | `github_project_item_edit` with the rewritten `body` and a dated line under `Notes`                                |

A dropped unit stays a sub-issue of its parent, where the panel shows it
closed as not planned. Look at what it blocked: each of those either no
longer needs it (remove the relation) or needs a replacement. A close that
finds the issue already closed posts no comment; post the reason with
`github_issue_comment`.

## Cutting a filed issue smaller

An issue that turns out to hold several units or steps (its parts wait on
different people or days, or another issue waits for one part only) is cut
as a new plan would have cut it, and keeps its number: other issues, a board
and people already point at it. A cut is a new split, so say what you will
change and wait for a yes (see "The order of a change").

Size what is still to do by the tests of the main file: that gives one issue
for each part, and a parent where the parts need one. A part already done
gets no issue: what it produced stays in the body as a fact, with its
evidence. The old number then goes to the first of these there is:

1. the part its branch or pull request delivers;
2. a parent of just these parts, when the new shape has one;
3. the part most of what waits for it needs.

The issue is rewritten to hold just that, title included: one part's body, or
the parent's form with what the parts share in `## Details`. Every other
part, and a parent the old number did not take, is filed. The rest goes by
"The order of a change", where:

- **Each new issue** gets what it inherits, copied in (its lines, the
  decisions and research they rest on), and its own assignee, date and
  blocked-by. The cut issue keeps its assignee and its dates only for what it
  still holds.
- **The `## Plan` above** gains a line for each issue filed beside the cut
  one, and the cut one's own line is reworded.
- **Every relation moves to the issue it is about**: what waited for one part
  is blocked by that part, and what one part waited for blocks that part. Add
  the new relation before removing the old one, so that nothing looks free to
  start in between. A parent keeps none.
- **On a board**, each issue with a day of its own gets its Start and Target,
  and an item that now has an open blocker goes to Waiting.
- **A comment on the cut issue**, when it is in use, says which issues follow
  it and where each part went (see "Writing the comment").

## Splitting, merging and re-tiering

An issue that only holds too much keeps its number and is cut smaller
(previous section). The steps here are for the rest: an issue merged into
another, work divided again along another line, or work moved to another
repository or tier, where no issue can keep the old number honestly. Nothing
is deleted and no parent is left pointing at nothing.

1. File the successors first, each with what it inherits copied in
   (requirements, research, decisions), so it reads on its own.
2. Comment on each issue being replaced: which issues follow it, and where
   each part of its content went.
3. Take it out of its parent (`github_issue_relate` with `remove_parent`), so
   the panel does not show the same work twice, and close it: `not_planned`
   when it was replaced before its work was done, `completed` when its job
   was done and only carried over.
4. Move its surviving sub-issues to the successors (`github_issue_relate`
   with `parent`), and rewrite the parent's `## Plan`.
