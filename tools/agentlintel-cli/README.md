# @agentlintel/cli v3.0.0

Find the project rules and examples for a file. Check the change locally and
in CI. Requires Node.js 18 or later and one dependency, `yaml`.

## Install

To try an unreleased checkout, create a `tmp` directory in the framework root.
Run `npm pack ./tools/agentlintel-cli --pack-destination tmp` there.
In your project, run `npm install -D /path/to/AGENTLINTEL/tmp/agentlintel-cli-3.0.0.tgz`.

After publication, choose the exact npm version or the GitHub release file.

```sh
npm install -D --save-exact @agentlintel/cli@3.0.0
# Or
npm install -D https://github.com/lishan-fernando/AGENTLINTEL/releases/download/v3.0.0/agentlintel-cli.tgz
```

## Start

Run these commands at the Git root. Ensure Git ignores `node_modules/`.
Replace the sample path with your target file.

```sh
npx agentlintel init
npx agentlintel explain --path src/example.ts --compact
npx agentlintel verify
```

Review any suggested example. Run the affected project tests.
The `custom` starter uses a broad write zone. Its warning blocks strict CI.
To use the previous starter, select `--pattern vertical-slice`.
Add skills with `--skills` or editor pointers, including `CLAUDE.md`, with `--adapters`.
Existing v2 contract files keep their format.

## Set up strict CI

For a new setup with an approved example, start with
`npx agentlintel init --example src/billing/create.ts`. Choose an existing file
tracked by Git. This limits writes to its directory and setup files.
Review `.agentlintel/guard.json` and commit the contract. For an existing
setup, register examples and narrow write limits directly.

Use full Git history. Run `npx agentlintel verify --strict --base <target-sha>`
with the actual target commit. After release, the
`lishan-fernando/AGENTLINTEL/.github/actions/agentlintel@v3.0.0` Action can
supply the event base. Protect the workflow and policy files with required review.

Built-in checks run locally without model calls or telemetry. The layer check
covers JS and TS imports. Review command facts and external tools before use.
They run project code. Skipping commands or fixtures leaves strict checks incomplete.

See the [specification](https://github.com/lishan-fernando/AGENTLINTEL/blob/main/SPEC.md)
for rule fixtures, `no-new`, native analyzers, reports and transactional gates.

## License

Source-available free use. The CLI is under the AgentLintel Free Use No-Resale
License 1.0 (see `LICENSE`): free for personal, internal, commercial, and
non-commercial projects, including client projects, but you may not sell
AgentLintel itself, a fork, or a rebranded substantially similar
architecture-gate system. Using AgentLintel does not change the license of your
source code, product, repository, project-authored ADRs, application-generated
files, reports, or output. AgentLintel-supplied starter templates copied by
`init` are Apache-2.0 (see `LICENSE-APACHE`), with normal Apache notice/license
preservation for the copied template content.
