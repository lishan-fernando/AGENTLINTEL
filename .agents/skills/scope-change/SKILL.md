---
name: scope-change
description: Scope a multi-file change.
---

# Scope a change

1. Find the entry point, public contract and affected tests by searching for the capability.
2. Run `npx agentlintel explain --path <file> --compact` for the intended edit.
3. Read the matching example and decisions. Use `--shape <shape>` to resolve alternatives.
   If a suggestion is unregistered, check it against the code and tests.
4. Follow callers only when a dependency, failure or unclear requirement makes it necessary.
5. Check the change with the affected tests and `npx agentlintel verify`.
   Report unresolved conflicts. A byte count measures context size, not actual token use.
