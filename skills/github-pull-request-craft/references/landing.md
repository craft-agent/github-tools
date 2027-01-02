# Handing over a landing

Read this when a pull request or a stack is ready to land, when the last layer
of a stack's goal was just opened, or when the user asks how to land it.

A pull request describes its own diff. A landing puts a whole stack on the
trunk, the branch it merges into, and needs a title and a message of its own.
Nobody has written those yet: this is where they are written. The handover
merges nothing.

## Choosing how it lands

What the user asked for wins, then what the repository's settings allow and
its history shows, then these defaults:

- **A stack with one goal lands together, when all of it is ready**, as one
  merge commit. Landed piece by piece, it leaves something half-built on the
  trunk for as long as the rest takes. The number of layers does not change
  this.
- **One after another** when the user wants a merge commit for each pull
  request, or asks for a lower part to land first. One merge commit takes in a
  whole stack only. That other work waits for a part is a reason to ask, not
  to decide; for a planned issue, `github-delivery` says what to do then.
- **A stack with two goals**, such as work built on an unrelated pull request:
  the layers of the lower goal one after another, then the rest together. With
  one layer for each goal, that is simply one after another.
- **A chain that is not linked as a stack** has no layers that GitHub or the
  tools know of: merging its top would merge it into the branch below. Link it
  first where the repository has native stacks. Elsewhere it can only land one
  after another (see "A chain without a stack"): say so, and that the trunk
  holds a part of the work meanwhile, and begin only once the user agrees to
  that. Layers that a merge cut off halfway left without their stack are no
  such chain: `github-pull-requests` ("Merging a stack") says how that merge is
  finished.
- **Squash or rebase** where the repository uses them or allows nothing else.
  Each pull request of a stack then becomes its own commit, or each commit is
  replayed, and no line stands for the whole.

## What to read first

Right before the handover, not from memory: a layer may have been added or
pushed since.

- Of the stack: its layers, bottom to top, and that the one you take for the
  top is the top.
- Of each layer, not only the top one: it is no draft, has no conflict, is not
  behind, is not set to merge by itself, its checks passed, its reviews are
  what the repository asks for, and no conversation is open.
- Of the repository: that it allows the way of merging you propose, where you
  can read its settings.

When one of these fails, the handover names the pull request and what it
needs, and says that the landing waits for it. What you could not read is said
too.

## Saying how it lands

Tell the user in sentences, in the language you speak with them, what will
happen and what the trunk will look like afterwards. Say how many pull
requests, into which branch, as how many commits, and how many times they will
be asked. **Never show the name or the value of an argument**, and do not
print the call: a person decides about a result, and an argument makes them
look up what it does.

| It lands          | Say                                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| together          | "I will merge the three pull requests together, as one merge commit on `main`. You will be asked once."                                                                                |
| one after another | "I will merge them one at a time, from the bottom, each as its own merge commit. After each, the next is rebased onto `main` and its checks run again. You will be asked three times." |
| squashed          | "Each of the three pull requests becomes one commit on `main`, with the message the repository gives it."                                                                              |
| rebased           | "All seven commits are replayed onto `main` as they are. There is no merge commit, so nothing names the whole."                                                                        |
| a single one      | "I will merge it into `main` as a merge commit."                                                                                                                                       |

These show the tone, not fixed phrases. When something is unusual, say what it
means for the user: the branches are deleted, an issue closes, the layers
above stay open.

## The title and the message

They are written out in full, ready to paste, each in a block of its own, in
the language of the repository's merged pull requests. Never give only the
rule they follow.

- **Together.** The title names the goal of the whole stack in the style of the
  repository's pull request titles, and ends with the number of the top one.
  It is not the top layer's title, and it may join two halves of one goal. The
  message lists every layer, bottom first, since the stack itself is gone from
  GitHub afterwards:

  ```text
  Export an account's notes as a ZIP file (#31)
  ```

  ```text
  - #29 Extract the archive writer
  - #30 Export an account's notes as a ZIP file
  - #31 Add the export button to the settings page
  ```

- **One after another.** For each layer, its own title with its number. The
  message is left to the repository's default, unless the user wants one.
- **Squashed.** The repository's settings write the message of each commit. A
  title given with the merge of a stack reaches the top layer's commit only,
  so none is proposed for the whole.
- **Rebased.** There is nothing to write.
- **A single pull request.** Its title with its number, where it lands as a
  merge commit or a squash and the repository's habit is no other.

The title follows the same lengths and the same reader as any other: no label
of a plan, nothing private.

## The handover

In your reply, never inside a pull request, and after the report when one was
just opened:

1. how it lands, in sentences;
2. what it takes, bottom to top, with what the reads found;
3. the title and the message;
4. what still holds it back, if anything does;
5. what the user says to start it, such as "merge it".

When the user then chooses another way, hand over that one in full. When they
ask for what was already proposed, confirm it in a sentence.

## When the user says to merge

Only then, and only what was handed over. Read the layers again first: a layer
that was added or pushed since changes what lands, so the sentences and the
message are written anew and shown again.

Merge with `github_pr_merge` as `github-pull-requests` ("Merging a stack")
says, with the title and the message as they were shown and the commit whose
checks you read. Its arguments are yours to get right; the sentence the user
agreed to is the measure:

- "together, as one merge commit" is one call on the **top** layer that takes
  the lower ones along;
- "one at a time" is one call for each layer, from the **bottom**.

**One at a time stops after each layer.** Say what landed and which one is
next, and wait for its checks on the rebased commit. "Merge it" is the approval
for the first. Each later one needs its own, once its checks passed: where the
host asks before a merge, go on and let it ask; where it does not, or you
cannot tell, ask first. That the layer was rebased is expected and changes nothing the user
agreed to. A commit somebody else pushed, a check that fails or a new
conversation does: stop and hand over the rest anew.

GitHub's own page for merging a stack, its API and a push to the trunk are no
substitute: with merge commits, they let the branches cross in the history or
pass the rules by. A user who prefers GitHub's page merges the bottom layer
alone, waits until the next one is rebased and checked, and goes on from
there.

## After it landed

Read every layer: each says merged. Then fetch the trunk and compare its
first-parent history with what was promised:

- together: one new merge commit, whose second parent is the top layer's last
  commit;
- one at a time with merge commits: one for each layer, one on top of the
  other;
- squashed: one commit for each layer; rebased: the layers' commits, replayed.

A layer that still reads open is read again and then reported; do not close
it, since that would mark landed work as not merged. Say in a sentence what
the trunk looks like now.

## A chain without a stack

Each pull request is merged by itself, from the bottom, and nobody rebases the
next one for you. After each merge:

1. set the base of the next pull request to the trunk, where GitHub has not
   done so;
2. rebase its branch onto the trunk with the host's git tools, and each one
   above it onto the rebased branch below it, never all onto the trunk; after a
   squash or a rebase, leave out the commits that already landed; then push
   them;
3. read the diff of the next one: it shows its own changes and nothing of the
   layer that landed;
4. wait for its checks, and go on as above, with an approval for each.

Say it to the user the same way: "I will merge the two pull requests one at a
time, from the bottom. After the first, I point the second at `main`, rebase
it, push it and wait for its checks. You may be asked at each of these steps."
