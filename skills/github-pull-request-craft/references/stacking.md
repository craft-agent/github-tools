# Cutting and growing a stack

Read this when the work becomes a stack, or when the branch already belongs to
one. Whether it should is decided in the skill itself ("One pull request or a
stack"). How pull requests are linked, grown and taken apart is in
`github-pull-requests` ("Stacks"), and the branches are cut, rebased and
pushed with the host's git tools.

## Look first

Read both sides before changing either: the local branches with the host's git
tools, and the pull requests with `github_stack_read` or `github_pr_read`,
`method: "view"`. When the branch is in a stack, the layer below is its base;
do not work out another.

## Where to cut

- **A layer is a part that is reviewed alone and passes the checks alone.** It
  need not be usable alone: a schema before its callers is a good layer.
- **Cut between commits that are there.** Never reorder or rewrite commits to
  make a cut fit. When no cut fits, it is one pull request, or the commits are
  made anew first and the user agrees to that.
- **Check at each cut** that the project's quick check passes with only the
  commits up to it.
- **One goal for each stack.** Work on something else starts its own branch
  from the default branch, unless it needs what has not landed yet.
- **The bottom layer goes into the default branch.** Closing keywords in the
  layers above work only in a stack that lands there.

Propose the cut as a short list, bottom first, in words a reviewer would use:

> I would open this as three pull requests, each based on the one before:
>
> 1. Extract the archive writer (2 commits): no change in behavior.
> 2. Export an account's notes as a ZIP file (3 commits): uses the writer.
> 3. Add the export button to the settings page (1 commit).
>
> The checks pass after each of them.

## Branch names

Where the repository has no habit of its own, the layers share a name and are
numbered from the bottom: `<name>/l1`, `<name>/l2`, and so on. Work that
delivers an issue starts the name with its number: `123-export-notes/l1`.

Do not begin with a plain `<name>` for the lowest branch: git cannot hold a
branch `<name>` beside `<name>/l2`. A session that its host bound to one branch
stays on it: that branch is the top layer, and the lower ones are cut below it.

## Growing and changing it

- **A new layer goes on top.** None can be put between two others.
- **A fix to a lower layer goes into that layer**, not into a commit on top of
  the stack: the reviewer of the lower one would never see it. The layers
  above are then rebased onto it and pushed together with it.
- **The default branch moved**: rebase the whole stack from the bottom, so that
  each layer stays on the one below, and push every layer that changed in one
  go.
- **A lower layer landed by itself**: read the next one again. Its base should
  now be the default branch and its commits only its own. After a squash, the
  commits of the landed layer are left out of the rebase, or they come back as
  changes.

## Opening it

Push the branches together, then open the missing pull requests from the
bottom up, each with the branch below as `base`, and link them. When the link
is refused, the pull requests are there all the same: report them with the
reason, and do not open others.

- A base that does not chain is corrected once the user agrees, and the link
  is tried again.
- Where the repository has no native stacks, a planned issue keeps the chain
  as it is. For other work, ask whether to keep the chain or to close it for
  one pull request.

## What each layer says

- **Its title and body describe its own diff**, against the layer below. What
  the lower layers do is not new here.
- **The goal of the whole takes one sentence**, in a reader's words. The place
  in the stack is not written as a label: its base and the stack that GitHub
  shows say it. `Refs #n` names the neighbour a reader needs. In a stack that
  had to take in a second goal, each layer names its own.
- **The top title stays the title of the top layer.** It is not widened so
  that it can serve as the merge title; that one is written at the landing.
- **Exactly one layer closes the issue**: the one that finishes it. Every
  other names it with `Refs #n`. Of a planned issue, `github-delivery` says
  which one that is.
- **A branch made from the issue's page closes it whatever the body says.**
  Read `closing_issues` of each lower layer before it lands alone.
