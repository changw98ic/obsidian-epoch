# Obsidian Epoch Implemented Systems Status

The canonical Skill-facing status record is:

- [tools/agent-server/package/obsidian-epoch/references/implemented-systems-status.md](../../tools/agent-server/package/obsidian-epoch/references/implemented-systems-status.md)

That file is a narrow snapshot of the currently implemented Journey contract.
It currently documents four public operations—list server tasks, choose a task,
read match state and submit a natural-language action—plus the server facts and
rejected legacy entry points that support those operations. It does **not**
currently document lineage inheritance, race commissions, a competitive ladder,
downtime custody or the new three-core target architecture.

The target product contract is defined by
[game-core-system-setting.md](game-core-system-setting.md) and the accompanying
target architecture package. When that design is adopted and implemented, this
status pointer and its canonical target must be rewritten together; the current
Journey operations must not be described as a second supported product path.

## Boundary

The repository contains implementation and tests for the facts listed in the
canonical status file. Public
HTTPS/DNS, registry publication, production secret storage, live production
release rehearsal and off-host restore execution still require operator evidence
from the target environment before they can be described as complete.
