# Publishing AgentLintel

## Prepare the release

1. Set the same version in both package manifests and the CLI lockfile. Update
   the READMEs, Action example, pre-commit hook, this guide and `CHANGELOG.md`.
   CLI v3 keeps the v2 contract formats. Document any later format changes
   and their migration in the changelog.
2. Run the release checks in a checkout with full history.

```sh
cd tools/agentlintel-cli
npm ci --no-audit --no-fund
npm run release:check
```

This checks syntax, runs tests, compares the release commit to its parent
under strict verification, and runs `npm pack --dry-run --json`.
For a local installation before publication, follow the
[CLI guide](../tools/agentlintel-cli/README.md#install).

3. Require the `ci-ok` check on `main`. Merge the reviewed change. Tag the
   approved commit from the repository root only when ready to release.

```sh
VERSION="v$(node -p 'require("./tools/agentlintel-cli/package.json").version')"
git tag "$VERSION"
git push origin "$VERSION"
git ls-remote --tags origin "$VERSION"
```

Keep published tags fixed.

## Release workflow

A `v*.*.*` tag starts [release.yml](../.github/workflows/release.yml).
The workflow checks the version, installs locked dependencies and repeats
the release checks. It attaches `agentlintel-cli.tgz` and
`agentlintel-cli.tgz.sha256` to the GitHub release. It removes both local
files before npm repeats the package checks.

The `NPM` environment controls registry publication. Restrict deployments to
release tags. Set `NPM_PUBLISH` to `true` only for an authorized npm release.
Otherwise the workflow skips the registry.

Use trusted publishing for `@agentlintel/cli` with GitHub Actions, repository
`lishan-fernando/AGENTLINTEL`, workflow `release.yml` and environment `NPM`.
Require two-factor authentication on the npm account. If a first publication
requires a token, use a short-lived, scope-limited `NPM_TOKEN` environment
secret. Revoke and remove it after that release. The workflow uses OIDC
when the token is absent. It publishes with provenance and selects the
prerelease identifier for prereleases or `latest` for stable versions.

## Check the published artifacts

- Compare the downloaded tarball to the published checksum. Install it
  in an empty project and run `npx agentlintel init` and `npx agentlintel verify`.
- After npm publication, verify the version and provenance. Test the exact
  install with `npm install -D --save-exact @agentlintel/cli@3.0.0`.
- With full Git history, test
  `lishan-fernando/AGENTLINTEL/.github/actions/agentlintel@v3.0.0` on
  a pull request. Confirm that the Action uses the actual target SHA.
