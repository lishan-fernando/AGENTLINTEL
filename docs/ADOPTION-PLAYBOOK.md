# Adoption guide

## New project

Install the CLI as a development dependency using the [quick start](../README.md#try-it).
Work from the Git root. Ensure Git ignores `node_modules/`.

| If you want to | Start with |
|---|---|
| Explore conventions before choosing an example | `npx agentlintel init` |
| Start with a file you trust | `npx agentlintel init --example src/billing/create.ts` |
| Install the previous reference pattern | `npx agentlintel init --pattern vertical-slice` |
| Check JS or TS dependencies | `npx agentlintel init --pattern layered-3tier` or `--pattern mvvm` |

Choose one starter. The default `custom` pack has two rules. You can add
`--example` to a pattern or finish an unchanged bare starter later.
The nominated file must be a regular tracked file. Use a relative path.
The generated write zone covers its folder and descendants. For a root
file, the example zone covers that file alone. The setup zone covers
governance files, integration pointers and the npm manifests.

## First change

1. Run `npx agentlintel explain --path src/billing/refund.ts --compact`.
   Inspect the matching implementation and its tests. For an ambiguous
   match, specify a registered `--shape`. Review any unregistered suggestion.
2. Check `guard.json`. Include the source and test paths you need.
   Replace the starter `**/*` zone before enabling strict CI. An empty
   example registry also blocks strict CI.
3. Add a checked project fact for a convention that matters. Add passing
   and failing cases for each new rule. Remove unused starter rules and
   their fixture directories together. Enable `must_match: true` on
   required scopes.
4. If you have an existing AGENTS.md, keep your guidance and copy the short
   [discovery and check steps](../tools/agentlintel-cli/templates/AGENTS.template.md).
   Use `init --skills` for optional workflows and `init --adapters` for
   editor pointers. The installer preserves existing project instructions.
5. Run affected tests and `npx agentlintel verify`. Commit the setup.
   Test `npx agentlintel verify --strict --base <target-sha>` with full history.
   Use the target branch commit for a PR. A partial scan cannot pass strict CI.
6. Protect the workflow, contracts, checker source, configuration and lockfiles
   with required code-owner review. Review executable checks before running
   them. Record an explicit decision when changing a registered implementation.
   The decision records the reason. Review establishes authorization.

## Upgrade from v2

- Update the package. Keep the existing version 2 documents, fixtures and ADRs.
  Run `explain` and `verify` before changing the contract. No conversion is required.
- Existing projects can shorten AGENTS.md independently. Review any facts
  that check its contents. Keep custom guards and register additional examples
  directly in `exemplars.yaml`.
- Ordinary `init` preserves an existing rule set. Bare `--force` is refused.
  An explicit forced pattern replaces the rules and resets shipped fixture
  directories. Save local customizations before switching.
- Commit the external checker, config and lockfiles named in each rule's
  `evidence` list. Missing, ignored or nonregular evidence blocks execution.
- Preserve the existing review workflow. For GitHub Actions use full history
  and a trusted, pinned Action revision after release. For fork PRs, run
  commands in a trusted environment only after review.

## Brownfield Rollout

1. Run an intentionally incomplete advisory pass:
   `verify --no-run --skip-fixtures`.
2. Fix stale facts and missing exemplars.
3. Turn on fixtures and project-native external engines before treating deep
   architecture claims as blockers.
4. For built-in file rules with existing debt, set `enforcement: no-new`.
   AgentLintel derives the legacy set from the target Git commit; do not create
   or maintain a violation snapshot file.
5. Turn warnings and introduced violations into blockers with a full trusted
   `verify --strict --base <target-sha>` run; strict rejects skipped work.
6. Give each exception a Reason, Approver, Expires, Owner and Decision.
   The ADR must authorize the exact rule, file and expiry.

## Native Engines

Use `init --engine-adapters` when regex is too weak. For semantic or
AST-aware rules, start here instead of stretching a regex. Typical mappings:

- Frontend public surfaces: dependency-cruiser -> `engine: external`.
- .NET architecture tests: `dotnet test` -> `adapter: dotnet-test`.
- Compiler/analyzer findings: SARIF 2.1 -> `adapter: sarif`.
- Custom tools: JSONL findings `{file,line,message}` on stdout.

Each external rule still needs fixtures. Fixtures validate output mapping; live
engines run during tree verify unless `--no-run` or `--diff` is used. Both
flags make the run incomplete under `--strict`. The built-in `layers` engine
checks JS/TS imports only; native-language boundaries need an external native
checker.

## C# Code Quality

Run `init --engine-adapters`, import
`.agentlintel/adapters/dotnet-code-quality.props` from `Directory.Build.props`,
and copy/tune the `dotnet.code-quality` rule. The generated runner asks the C#
compiler for SARIF 2.1 in a temporary directory, merges project reports, and
returns repository-relative file, line, column, diagnostic id, and message.
It does not add analyzers or mutate source.

This follows Microsoft's documented [analyzer configuration](https://learn.microsoft.com/dotnet/fundamentals/code-analysis/configuration-files),
[compiler ErrorLog SARIF](https://learn.microsoft.com/dotnet/csharp/language-reference/compiler-options/errors-warnings#errorlog),
and [file-scoped namespace](https://learn.microsoft.com/dotnet/fundamentals/code-analysis/style-rules/ide0160-ide0161)
contracts instead of inventing parallel syntax rules.

Use the narrowest authority for each policy:

- Compiler, .editorconfig, and Microsoft analyzers: file-scoped namespaces,
  formatting/imports, unnecessary qualification, visible nested types,
  sealable internal types, async API use, and cancellation forwarding.
- A pinned Roslyn/custom analyzer: no nested production types (including
  private; private test fixtures may be exempt), one top-level type per file,
  filename/type agreement, forbidden service location, sync-over-async, dead
  public members, and repository-specific source shapes.
- Architecture tests: thin adapters, explicit constructor dependencies, live DI
  composition, no registration-time I/O, dependency direction, justified ports,
  aggregate state encapsulation, error-catalog placement, and public contract
  placement.
- Behavioral/contract tests: validate before normalize, expected-error mapping,
  idempotency, cancellation behavior, API/message versioning, and
  composition-root startup.
- Human review: naming and linear readability, comments only for non-obvious
  intent, SRP/OCP/LSP/ISP/DIP judgment, speculative abstractions, and complexity
  that has no honest universal numeric threshold.

CA1034 only rejects externally visible nested types; it does not prove a strict
"no nested production type" policy. Keep that stricter policy in a native
analyzer or architecture test instead of stretching AgentLintel regex.

## Multi-Repo

Put governance inside each repo. Use `agentlintel.workspace.yaml` only to list
members for fan-out:

```yaml
members:
  - app-api
  - app-web
```

Run `npx agentlintel verify --workspace` from the workspace root. Each member must
be a real Git repository top-level.
