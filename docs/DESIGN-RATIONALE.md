# Why AgentLintel uses short instructions

A task supplies intent. The repository supplies constraints, examples and tests.
The agent chooses how to implement the change.

## Put information where it is used

| When | Source | Purpose |
|---|---|---|
| Start | `AGENTS.md` | Find the discovery and verification commands. |
| Select a path | `explain --path <file> --compact` | Find applicable facts, rules, write limits, examples and decisions. |
| Choose an implementation | Existing code and optional skills | Follow local conventions. Inspect tests when an example is ambiguous. |
| Check a change | Native tests and `verify` | Check behavior and the declared project policies. |
| Review a PR | `verify --strict --base <target-sha>` | Check the complete change and detect weaker policy. |

The default starter keeps the six existing concepts. It adds no context index,
model dependency, prompt compiler or orchestration service. It installs no
workflows by default. A project can add them when a task warrants one.

## Keep the evidence separate

A registered example is a project decision. A nearby file is a suggestion.
The CLI checks paths, scope and declared facts. It cannot certify that an
example is good code. Use test results and owner review to decide.

The optional `gate` command handles expensive prepare, verify and apply
operations. Standard adoption only needs `init`, `explain` and `verify`.
Use `report` for a summary of the same checks.

## Measure the result

Check LF-normalized input bytes and starter file count in tests. Compare
total model tokens, task completion, extra questions and missed violations
in matched runs using the [benchmark protocol](BENCHMARK-PROTOCOL.md).
A smaller instruction file alone cannot prove better task performance.
