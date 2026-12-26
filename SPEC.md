# AgentLintel v3 Specification

AgentLintel 3.0.0 provides file-specific guidance and checks project policies.
It reads and writes version 2 contract files. Keep existing files on upgrade.

## Laws

1. Verified, append-only, or deleted.
2. A rule exists only if a machine can fail a PR over it.
3. Six concepts: facts, rules, guard, exemplars, skills, decisions.
4. Ride standards: `AGENTS.md` and `SKILL.md`.
5. The generated `AGENTS.md` fits in 320 bytes. The framework's own
   instructions and five skill headers together fit in 800 bytes after LF normalization.

## Files

```text
AGENTS.md
CLAUDE.md
.agentlintel/facts.yaml
.agentlintel/rules.yaml
.agentlintel/guard.json
.agentlintel/exemplars.yaml
.agents/skills/<name>/SKILL.md
.agentlintel/decisions/ADR-*.md
.agentlintel/conformance/<rule-id>/cases/<case>/
```

`init --adapters` includes the optional one-line `@AGENTS.md` import for
Claude Code. Existing project instructions are preserved during ordinary setup.

## Facts

`facts.yaml` stores checked claims. `verify` reruns each check; stale facts fail
the gate unless the check is `pending`, which requires a note and warns.

```yaml
version: 2
facts:
  - id: result-primitive
    claim: "Result lives in shared/Result.ts"
    check: { type: path_exists, path: shared/Result.ts }
```

Check types:

- `path_exists`
- `file_absent`
- `file_contains`
- `line_count_max`
- `byte_count_max`
- `frontmatter_byte_count_max`
- `glob_count`
- `command`
- `pending`

Optional `applies_to` globs name the paths a fact concerns. `explain` shows
the fact for those paths, and the current size beside a line or byte cap.

Run untrusted PRs with `--no-run`; command facts execute shell. Executable
checks run only from a committed Git snapshot, and changing versionable state
during the gate is an error. YAML aliases are rejected in governance and
fixture files so the contract stays a finite, acyclic data structure.

## Rules

`rules.yaml` stores the executable architecture contract. It can use built-in
engines or repo-native external checkers. Every active rule needs fixtures under
`.agentlintel/conformance/<rule-id>/cases/`.

The gate verdict is deterministic; the detection depth depends on the engine.
Built-in engines are portable syntactic checks. Use `external` for semantic,
AST-aware, type-aware, or stack-native architecture checks.

```yaml
version: 2
rules:
  - id: slice.no-deep-imports
    severity: error
    engine: regex
    adr: ADR-007
    applies_to: ["**/*.ts"]
    forbidden: ["from\\s+['\"](?:\\.\\./)*slices/[^/'\"]+/(domain|application)\\b"]
    message: "Import from the slice public surface."
```

Optional `adr` provenance prints the accepted decision beside violations. It
explains why a rule exists; it does not compile decisions into rules.

Optional `enforcement: no-new` creates a Git-derived legacy violation baseline
for built-in file engines. The candidate rule is evaluated against both the
target commit and current tree. Matching findings remain visible as `legacy`;
only introduced findings fail. Line movement and Git renames preserve identity,
while additional identical occurrences still fail. No snapshot file is stored.
This mode requires a full tree and `--base <target-sha>`; missing baseline
evidence is incomplete and fails under `--strict`. External and exemption
engines reject this mode rather than claim a baseline they cannot prove.

Engines:

- `regex`: glob-scoped forbidden regexes plus optional positive `required`
  evidence. Matching is line-scoped by default; `match: file` enables bounded
  multi-line structural checks. Every required pattern must appear at least
  once across the rule's effective file scope during a full-tree gate. Optional
  `when` patterns activate positive requirements only after any trigger appears,
  so feature contracts can stay green before the feature exists. Once a trigger
  matched the Git baseline it is sticky; deleting it fails instead of silently
  deactivating the rule. Diff mode skips absence claims and remains incomplete.
- `error-codes`: validates `<SLICE>-<CATEGORY>-<NUMBER>` literals.
- `exemptions`: audits `AGENTLINTEL-EXEMPT` metadata and expiry.
- `layers`: JS/TS import boundaries using layer path globs and an `allowed`
  dependency map. Overlapping layer coverage fails; native languages use an
  external architecture checker.
- `external`: runs a repo command. Default output is JSONL `{file,line,message}`;
  adapters exist for `command-status`, dependency-cruiser, `dotnet test`, and
  SARIF 2.1. SARIF results preserve diagnostic id, source file, line, and
  column; malformed logs fail closed. This is the primary language-agnostic
  path for native architecture tests and deep analyzers. `evidence` names
  exact, regular repository files that implement/configure the checker;
  changing them is a contract weakening.

```yaml
rules:
  - id: cancellation.complete-surfaces
    severity: error
    engine: regex
    applies_to: ["src/Ordering/**", "src/WebApp/**"]
    match: file
    when: ["CancellationPending"]
    required:
      - "CancellationReason"
      - "CancellationRequestedAt"
    forbidden:
      - "CancellationPending[\\s\\S]{0,400}SetCancelledStatus\\("
    message: "Cancellation must remain pending and reach its read surfaces."

  - id: architecture.contract
    severity: error
    engine: external
    evidence: [package.json, package-lock.json]
    adapter: command-status
    scope: tree
    run: "npm run architecture:check"
    message: "Repository architecture contract must pass."

  - id: dotnet.code-quality
    severity: error
    engine: external
    evidence: [.agentlintel/adapters/dotnet-sarif.js, Directory.Build.props]
    adapter: sarif
    scope: tree
    run: "node .agentlintel/adapters/dotnet-sarif.js -- dotnet build App.sln --no-restore"
    message: ".NET compiler and analyzer diagnostics must pass."
```

`command-status` maps exit 0 to pass and exit 1 to a rule violation; other
exits are engine failures unless listed in `ok_exits`. Optional `scope` values
are `tree`, `commit`, or `pr`, so commit and PR policies are ordinary rules.

Empty scope handling: `must_match: true` fails, unset warns, and
`must_match: false` declares a scaffold/future-carrier rule.
Governance evidence must be regular, tracked, in-repository files. Ignored or
untracked governance cannot establish a Git-backed strict verdict. A governed
or global scope that reaches an opaque symlink or gitlink directory fails
unless that subtree is explicitly excluded; an exact file exclusion does not
waive an opaque directory. Govern each submodule as a workspace member or with
an external checker.

Contract ratchets require a newly added `.agentlintel/decisions/ADR-*.md` when
an existing fact claim/check or exemplar is weakened, removed, or relabeled;
a registered exemplar implementation or external-checker evidence changes; a
rule is weakened; or the write guard is broadened. Each finding needs an exact
one-line `Authorizes-Weakening` JSON record naming `artifact` and `finding` in
the new ADR; an unrelated ADR authorizes nothing. Additions and monotonic
tightening are free. Existing ADR files are immutable; a new ADR needs a real
accepted date no later than today plus a concrete `Decision:` section. ADRs
record provenance and rationale, not authenticated human approval.
Changing an existing rule from all-violation enforcement to `no-new` is a
weakening and requires the same exact ADR authorization. This contract ratchet
is distinct from the Git-derived violation baseline.

Reference rules: `slice.no-deep-imports`, `domain.purity`,
`identity.no-auth-import`, `secrets.no-logging`, `boundary.validation`,
`error-code.format`, `exemption.audited`.

The default `custom` pack includes `secrets.no-logging` and `exemption.audited`.
Use `init --pattern` to select `vertical-slice`, `layered-3tier`, `mvvm` or `custom`.

## Fixtures

Each fixture case is a tiny source tree plus `expected.yaml`:

```yaml
violations:
  - rule: slice.no-deep-imports
    file: slices/Workflow/interface/handler.ts
    line: 3
    message_contains: "Import from"
```

`violations: []` means the case must produce no violations for the rule under
test. Every rule requires at least one explicit passing case and one failing
case. File-engine cases contain a file in the declared scope; external cases
record `status.txt` and adapter output in `output.jsonl` (the filename is stable
even when the payload is SARIF JSON). External fixtures validate recorded
output mapping, not a live engine execution.

## Guard

`guard.json` defines allowed write zones and forbidden globs. `verify` checks
changed and untracked files. In CI pass the actual target/PR commit as
`--base <sha>` and check out full history; the commit must already exist
locally because the CLI never fetches. If the base cannot be resolved, verify
warns, and `--strict` fails.

```json
{
  "version": 2,
  "zones": [{ "id": "app", "allow": ["src/**"] }],
  "forbidden": ["**/node_modules/**"]
}
```

## Exemplars

`exemplars.yaml` registers canonical code that agents mirror:

```yaml
version: 2
exemplars:
  - id: capability
    shape: crud
    path: slices/Capability
    demonstrates: "Public surface, Result, validation, tests"
```

Use `explain --path <file> --compact` before an edit. A requested `--shape`
selects matching registrations. Otherwise the command checks the exact file
and containing registered directories. For a new path it can also match a
registered sibling by extension and test or source role. Multiple matches
can require an explicit choice. A single suitable unregistered sibling is
only a suggestion. The verifier never promotes it to a registered example.

Compact text gives constraints, write status and examples, without empty
sections or the exemption audit. JSON includes structured evidence and a
byte comparison. The byte comparison estimates the size of selected context,
not the cost of a model request.

## Exemptions

```text
AGENTLINTEL-EXEMPT: <rule-id>
Reason: <why>
Approver: <who>
Expires: <YYYY-MM-DD>
Owner: <team>
Decision: ADR-<number>
```

Complete, unexpired markers suppress the named rule only when the named ADR has
an exact `Authorizes-Exemption` JSON record for `rule`, `file`, and `expires`.
Suppressed findings stay visible as `exempted` in JSON. Invalid, expired, or
unauthorized markers suppress nothing. `Approver` is audit metadata, not an
authentication mechanism.
`exemption.audited` cannot be suppressed.

## CLI

```text
agentlintel init
agentlintel check
agentlintel verify
agentlintel report
agentlintel explain --path <file>
agentlintel explain --path <file> --shape <shape> --compact
agentlintel gate prepare --config <json>
agentlintel gate verify --config <json> --plan <json>
agentlintel gate apply --config <json> --bundle <json>
```

Use `init --example <tracked-file>` for a new project or unchanged starter.
The path must be a regular Git file. The starter allows its directory, or the
single file at the root, and explicit setup paths. Review the guard before
committing. Existing customized guards stay intact. Edit a custom registry
directly. A bare starter keeps its permissive guard and empty registry until
configured. Both produce warnings in a Git checkout and block strict CI.

Other init options include `--pattern`, `--from-v1`, `--adapters`, `--hooks`,
`--skills` and `--engine-adapters`. Use `--force` only with an explicit
component, pattern or migration. A forced pattern replaces rules and the
generated fixtures. A v1 migration uses the previous vertical-slice default.
`--hooks` also merges a Stop hook into `.claude/settings.json` and keeps the
other settings.

Verify/report flags: `--dir`, `--base`, `--diff`, `--quiet`, `--bail`,
`--workspace`, `--json`, `--strict`, `--no-run`, `--skip-fixtures`,
`--mode warn`, `--progress`, `--timing`, `--owners`.

`--owners` fails unless CODEOWNERS on the base commit gives every contract
file an owner. A diff can still write its own `Authorizes-Weakening` record,
so the gate reports how many it used and the owner's review is the approval.
A quiet pass lists what it did not check. `report` ranks rules by exempted
and legacy findings.

Explain accepts `--dir`, `--path`, `--shape`, `--compact` and `--json`.

Exit codes: `0` passed, `1` gate findings, `2` invalid invocation or internal
error.

Transactional strict gates use a compact JSON command contract. Prepare binds
exact source/target commits, config, tool and package digests, authorization,
and source proofs. Verify runs commands in owned clean Git worktrees, emits
structured progress/heartbeats, records timings, and creates a
content-addressed bundle only after the uncached final strict command passes.
Apply recomputes every binding and atomically compare-and-swaps the target ref;
any changed input rejects the bundle. Windows defaults to one worker and JSON
configuration may select 1–32.

The prepared plan contains the exact execution graph: ordered stage barriers,
command nodes, operation categories, duplicate groups and their canonical
execution, plus clean-checkout requirements. Verification rejects a graph that
does not derive exactly from the bound config. The bundle records the actual
worker count, workspace strategy, per-command workspace mode, and timings.

Only commands with explicit content inputs and outputs may cache results.
Supported cache categories are restore, Release build, OpenAPI, contract
evidence, Git proofs, and architecture compilation. Equivalent non-final
commands are deduplicated; final commands are neither cached nor deduplicated.
Runtime plans, bundles, caches, worktrees, and receipts live under the ignored
`.agentlintel/runtime/` path and are derived evidence, not a seventh governance
concept. Cleanup requires an exact repository/source ownership marker and a
registered worktree.

Fast agent loop: `check`, which accepts `--dir`, `--base` and `--json` and
equals `verify --diff --quiet --bail --no-run --skip-fixtures`.
Merge gate: `verify --strict --base <target-sha>`; CI must run this on every PR
before merge. Strict mode rejects a missing comparison base and any skipped
fixtures, diff-only scan, command fact, or external engine.
Adoption ramp: `verify --mode warn` reports findings without failing.

In Git, run `verify` from the repository top-level. A nested directory is not
a separate verification root.

## Workspaces

`agentlintel.workspace.yaml` is scope configuration, not a concept:

```yaml
members:
  - app-api
  - app-web
```

`verify --workspace` checks each member exists, is a real Git repository
top-level, has its own kernel, and then aggregates member results.

## Skills

Install the reference skills with `init --skills`.

- `strangler-extraction`
- `mirror-exemplar`
- `audit-architecture`
- `scope-change`
- `prove-stateful-workflow`

They are normal Agent Skills and load only when invoked.

## Vertical slice design principles

1. A slice is one business capability.
2. One public file per slice; internals stay private.
3. `Result<T,E>` for expected business failures; throw for bugs.
4. Validate untrusted input at each boundary.
5. Error codes are stable and slice-local.

## Non-Goals

No orchestration, instruction compilation, token metering, maturity
certification, or non-enforceable rules.
