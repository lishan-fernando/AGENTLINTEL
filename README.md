# AgentLintel v3.0.0

**Give a coding agent a file path. Show it the local example, the rules that
apply and where it can write. Check its changes before merge.**

AgentLintel runs locally with Node.js 18+ and one dependency, `yaml`.
The CLI makes no model calls. The default `AGENTS.md` has a 320-byte limit.
Project-specific facts and checks stay in the repository.

## Try it

From this checkout, create a local package. Use the resulting absolute
tarball path in your project.

```sh
npm ci --no-audit --no-fund --prefix tools/agentlintel-cli
node -e "require('fs').mkdirSync('tmp',{recursive:true})"
npm pack ./tools/agentlintel-cli --pack-destination tmp
```

At the root of your Git project, ensure Git ignores `node_modules/`.
Install the local package. After publication you can use
`npm install -D --save-exact @agentlintel/cli@3.0.0`.

```sh
npm install -D /path/to/agentlintel-cli-3.0.0.tgz
npx agentlintel init
npx agentlintel explain --path src/billing/refund.ts --compact
npx agentlintel verify
```

Replace the example path with a file you intend to change or create.
Bare `init` installs two checks for logging sensitive data and handling
exceptions. It includes passing and failing examples. It assumes no application
architecture. An empty example registry and broad write access produce warnings
until you configure them. Strict CI fails on warnings.

## What the agent sees

For a new file, AgentLintel can find a registered example in the same folder.
If there is no match, it can suggest a single nearby source file. Review
suggestions against the code and tests. Use `--shape` to select a registered
pattern when there are alternatives.

The generated [instructions](tools/agentlintel-cli/templates/AGENTS.template.md)
tell the agent to inspect the target, follow local conventions, run the affected
tests and verify the change. If you already have `AGENTS.md`, the installer
preserves it. Copy those steps into it once.

## Set up strict checks

Choose a tracked implementation worth protecting. You can do this during the
first install or after a bare install with unchanged starter files.

```sh
npx agentlintel init --example src/billing/create.ts
npx agentlintel explain --path src/billing/refund.ts --compact
```

1. Review the generated write limits. Include the test directories you need.
2. Add project facts and rules with fixtures. Review all commands before running them.
3. Commit the setup. Use full history and the actual target commit in CI.

```sh
npx agentlintel verify --strict --base <target-sha>
```

Changes to a registered implementation or a weaker policy require a new
decision record with exact authority. Protect the workflow and policy files
with required owner review. A decision record alone cannot prove approval.

For a faster check while editing, use
`npx agentlintel verify --diff --quiet --bail --no-run --skip-fixtures`.
This omits checks. Run the full gate before merge.

## Choose what to add

| Need | Option |
|---|---|
| A specific architecture | `init --pattern vertical-slice`, `layered-3tier` or `mvvm` |
| Optional workflows | `init --skills` |
| Claude, Cursor, Windsurf and Copilot pointers | `init --adapters` |
| Native checks and SARIF | `init --engine-adapters` |
| Existing debt | `enforcement: no-new` for built-in file rules |
| A readable summary | `report` or `report --json` |

**Upgrading from v2** — Keep your version 2 contract files. Update the CLI
and review the [adoption guide](docs/ADOPTION-PLAYBOOK.md). Existing projects
do not need to run `init` again.

## Scope

The CLI checks declared policy. Application tests still need to cover behavior.
The built-in layer engine checks JavaScript and TypeScript imports. Use native
analyzers for language-specific semantics. The secret logging rule checks
patterns and has limited coverage.

See the [specification](SPEC.md), [design rationale](docs/DESIGN-RATIONALE.md),
[benchmark protocol](docs/BENCHMARK-PROTOCOL.md), [security notes](docs/SECURITY-PRIVACY.md)
and [release procedure](docs/PUBLISHING.md). Use sanitized examples in
[feedback](https://github.com/lishan-fernando/AGENTLINTEL/issues/new?template=feedback.yml).
Keep private code, secrets and sensitive adoption context out of public issues.

## License

Source-available free use. Using AgentLintel does **not** change the license of
your source code, project-authored decisions, application-generated files,
reports, or output. The [core license](LICENSE) permits internal and client use
and prohibits resale of the framework. AgentLintel-supplied starter templates
use Apache-2.0. Keep the applicable notices. See the [license map](docs/LEGAL.md).
