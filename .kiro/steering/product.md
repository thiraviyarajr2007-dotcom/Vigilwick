---
inclusion: always
---

# Product

Vigilwick reads the death of an abandoned open-source repository and lets it testify in its own words, for as long as the visitor keeps a flame lit.

## Who it is for

A developer about to depend on a library, or a maintainer deciding whether to adopt an orphan. They have one question: *is this thing already dead, and if so, why?* They get an answer in fifteen seconds, with evidence they can click.

## The problem

Maintenance health exists as a table somewhere in every package registry. Nobody reads it. Nothing about a dead repository is legible: the last commit is a date, the abandoned issues are a number, and the person who left is a row in a contributor graph. The information is there and the meaning is not.

## What makes it different

1. **The reading is forensic, not decorative.** Verdict, cause and vitality are computed from eight metrics by documented rules. No user can set them.
2. **Every quotation is real.** The testimony renders only from records in the snapshot, each with date, author and URL. The product never invents a sentence and never paraphrases one.
3. **Attention is part of the artifact.** The reading cannot be rushed; leaving is recorded, and the witness record is half of what the visitor takes away.

## Non-negotiable rules

- **Never fabricate a quote.** If a record is missing, the line is missing. Fillers, invented issue numbers and "reconstructed" text are forbidden, even when they would read better.
- **Never guess a cause.** When the data cannot support a cause, the cause is `unknown` and the UI says so.
- **Never shame the maintainer.** A dead project is not a failure of character. No copy may imply laziness, neglect or blame. The tone is an archivist's: exact, quiet, respectful.
- **Never punish the visitor.** The vigil gate pauses, it never destroys progress. There is always a visible way to release it, and doing so marks the certificate `unwatched` rather than hiding the choice.
- **Everything works offline.** The six bundled fixtures are a first-class path, not a fallback for developers.
- **No account, no server, no analytics.** The only outbound request is to the public GitHub API for the repository the visitor named.

## Out of scope

- Chat with the repository, or any generated prose in the ghost's voice
- Authenticated GitHub access, private repositories, organisations
- Comparing repositories side by side
- Notifications, reminders, email
- Accounts, sync, sharing endpoints
