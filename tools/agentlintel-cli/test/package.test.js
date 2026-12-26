// SPDX-License-Identifier: LicenseRef-AgentLintel-Free-Use-No-Resale-1.0
'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const REPO = path.join(ROOT, '..', '..');
const PKG = require('../package.json');
// Recalibrated for readable shipped source with meaningful identifiers
// (ADR-014), explain/warn/hook DX surface (ADR-016), and license clarity text
// (ADR-020 and ADR-021), ADR-022 verifier integrity, ADR-024/025 positive
// evidence, ADR-026/027 trust-boundary and compact-context surfaces,
// ADR-028's Git-derived no-new enforcement modules and adopter documentation,
// ADR-029's safe-paths and git-state extractions, and ADR-030's
// SARIF/native-analyzer adapter surface.
// ADR-031 adds the reviewable strict-gate transaction runtime.
const NPM_UNPACKED_BYTE_BUDGET = 361000;

let packCache = null;

// LF-normalized byte count; CRLF checkouts must not move the budget (see budget.test.js).
function normalizedSize(abs) {
  const buf = fs.readFileSync(abs);
  let crlf = 0;
  for (let i = 1; i < buf.length; i++) {
    if (buf[i] === 10 && buf[i - 1] === 13) crlf++;
  }
  return buf.length - crlf;
}

function npmCliPath() {
  const candidates = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function runNpm(args, cwd) {
  const cli = npmCliPath();
  if (cli) return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  return spawnSync('npm', args, { cwd, encoding: 'utf8' });
}

function runNode(args, cwd) {
  return spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
}

function parsePack(stdout) {
  const text = String(stdout || '').trim();
  const start = text.indexOf('[');
  assert.notStrictEqual(start, -1, `npm pack did not emit JSON: ${stdout}`);
  return JSON.parse(text.slice(start))[0];
}

function packedCli() {
  if (packCache) return packCache;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentlintel-pack-'));
  const packDir = path.join(tmp, 'pack');
  fs.mkdirSync(packDir);
  const packed = runNpm(['pack', '--pack-destination', packDir, '--json'], ROOT);
  assert.strictEqual(packed.status, 0, packed.stderr || packed.stdout);
  const meta = parsePack(packed.stdout);
  const files = new Set(meta.files.map((f) => f.path.replace(/\\/g, '/')));
  const byPath = new Map(meta.files.map((f) => [f.path.replace(/\\/g, '/'), f]));
  packCache = { tmp, meta, files, byPath, tarball: path.join(packDir, meta.filename) };
  return packCache;
}

after(() => {
  if (packCache) fs.rmSync(packCache.tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

test('npm package contains runtime files and excludes tests', () => {
  const { meta, files, byPath } = packedCli();

  for (const required of [
    'bin/agentlintel.js',
    'src/cli.js',
    'src/lib/verify.js',
    'src/commands/init.js',
    'src/commands/explain.js',
    'src/commands/report.js',
    'src/commands/migrate.js',
    'src/lib/workspace.js',
    'templates/AGENTS.template.md',
    'templates/conformance/CONFORMANCE.md',
    'templates/skills/mirror-exemplar/SKILL.md',
    'templates/skills/scope-change/SKILL.md',
    'templates/skills/prove-stateful-workflow/SKILL.md',
    'templates/hooks/verify-hook.sh',
    'templates/engine-adapters/dotnet-sarif.js',
    'templates/engine-adapters/dotnet-code-quality.props',
    'templates/engine-adapters/dotnet-code-quality.globalconfig',
    'README.md',
    'package.json',
    'LICENSE',
    'LICENSE-APACHE',
  ]) {
    assert.ok(files.has(required), `package is missing ${required}`);
  }

  assert.ok(![...files].some((f) => f.startsWith('test/')), 'tests should not ship in the runtime package');
  // npm's unpackedSize stats the checkout, so CRLF working trees inflate it;
  // measure the packed file list normalized to LF for an OS-stable number.
  const sizeBudgetFiles = meta.files.filter((f) => f.path !== 'LICENSE-APACHE');
  const unpacked = sizeBudgetFiles.reduce((sum, f) => sum + normalizedSize(path.join(ROOT, f.path)), 0);
  assert.ok(unpacked <= NPM_UNPACKED_BYTE_BUDGET, `unpacked package bytes ${unpacked} exceed budget ${NPM_UNPACKED_BYTE_BUDGET}`);
  if (process.platform === 'win32') {
    const git = spawnSync('git', ['ls-files', '--stage', 'tools/agentlintel-cli/bin/agentlintel.js'], { cwd: REPO, encoding: 'utf8' });
    assert.strictEqual(git.status, 0, git.stderr);
    assert.match(git.stdout, /^100755 /, 'CLI bin should be executable in the Git index');
  } else {
    assert.strictEqual(byPath.get('bin/agentlintel.js').mode, 493, 'CLI bin should pack as executable 0755');
  }
});

test('runtime JavaScript ships as reviewable source, not minified blobs', () => {
  const { files } = packedCli();
  const runtimeJs = [...files]
    .filter((file) => (file === 'bin/agentlintel.js' || file.startsWith('src/')) && file.endsWith('.js'))
    .sort();

  assert.ok(runtimeJs.length >= 8, 'runtime package should include the CLI entry and source modules');

  for (const rel of runtimeJs) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
    const lines = text.split('\n').filter((line) => line.trim());
    const longestLine = Math.max(...lines.map((line) => line.length));

    assert.ok(lines.length >= 8, `${rel} looks minified; runtime source must stay audit-readable`);
    assert.ok(longestLine <= 260, `${rel} has an overlong line (${longestLine} chars); runtime source must stay audit-readable`);

    // Prettier-formatted minifier output still fails audit: its declarations
    // stay single-letter. Hand-written source sits far below this ratio.
    const declared = [...text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
    const singleLetter = declared.filter((name) => name.length === 1).length;
    assert.ok(
      declared.length < 8 || singleLetter / declared.length <= 0.25,
      `${rel} declares mostly single-letter identifiers (${singleLetter}/${declared.length}); runtime source must stay audit-readable`,
    );
  }
});

test('packaged README contains install, quick start, and CI anchors', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(`releases/download/v${PKG.version}/agentlintel-cli.tgz`));
  assert.ok(readme.includes(`npm install -D --save-exact @agentlintel/cli@${PKG.version}`));
  assert.match(readme, /npx agentlintel init/);
  assert.match(readme, /npx agentlintel verify/);
  assert.ok(readme.includes(
    `lishan-fernando/AGENTLINTEL/.github/actions/agentlintel@v${PKG.version}`,
  ));
});

test('packed tarball installs and boots the adopter quick start', () => {
  const { tarball, tmp } = packedCli();
  const appDir = path.join(tmp, 'app');
  fs.mkdirSync(appDir);
  fs.writeFileSync(path.join(appDir, 'package.json'), '{"name":"agentlintel-smoke","version":"1.0.0","private":true,"type":"commonjs"}\n');

  const install = runNpm(['install', '--no-audit', '--no-fund', '--package-lock=false', tarball], appDir);
  assert.strictEqual(install.status, 0, install.stderr || install.stdout);

  const bin = path.join(appDir, 'node_modules', '@agentlintel', 'cli', 'bin', 'agentlintel.js');
  assert.strictEqual(runNode([bin, '--version'], appDir).stdout.trim(), PKG.version);
  const help = runNode([bin, 'help'], appDir);
  assert.strictEqual(help.status, 0, help.stderr || help.stdout);
  assert.match(help.stdout, /agentlintel init/);

  const init = runNode([bin, 'init'], appDir);
  assert.strictEqual(init.status, 0, init.stderr || init.stdout);
  assert.match(init.stdout, /write \.agentlintel\/rules.yaml/);

  const verify = runNode([bin, 'verify'], appDir);
  assert.strictEqual(verify.status, 0, verify.stderr || verify.stdout);
  assert.match(verify.stdout, /GATE PASSED/);

  const report = runNode([bin, 'report', '--json'], appDir);
  assert.strictEqual(report.status, 0, report.stderr || report.stdout);
  assert.strictEqual(JSON.parse(report.stdout).ok, true);

  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: appDir, encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const commit = (subject) => git('-c', 'user.name=Test', '-c', 'user.email=test@example.com',
    '-c', 'commit.gpgSign=false', 'commit', '-qm', subject);
  git('init', '-q');
  fs.writeFileSync(path.join(appDir, '.gitignore'), 'node_modules/\n');
  fs.mkdirSync(path.join(appDir, 'src'));
  fs.writeFileSync(path.join(appDir, 'src/create.ts'), 'export const create = () => true;\n');
  git('add', '.gitignore', 'src', 'package.json');
  commit('Existing project');
  const base = git('rev-parse', 'HEAD');
  const register = runNode([bin, 'init', '--example', 'src/create.ts'], appDir);
  assert.strictEqual(register.status, 0, register.stdout + register.stderr);
  git('add', 'AGENTS.md', '.agentlintel');
  commit('Add the starter');
  const explain = runNode([bin, 'explain', '--path', 'src/update.ts', '--compact'], appDir);
  assert.strictEqual(explain.status, 0, explain.stderr);
  assert.match(explain.stdout, /src\/create\.ts/);
  const check = () => runNode([bin, 'verify', '--strict', '--base', base], appDir);
  const clean = check();
  assert.strictEqual(clean.status, 0, clean.stdout + clean.stderr);
  fs.writeFileSync(path.join(appDir, 'src/update.ts'), 'console.log(password);\n');
  fs.writeFileSync(path.join(appDir, 'outside.ts'), 'export {};\n');
  const fail = check();
  assert.strictEqual(fail.status, 1, fail.stdout + fail.stderr);
  assert.match(fail.stdout, /secrets\.no-logging.*src\/update.ts/);
  assert.match(fail.stdout, /outside\.ts/);
});
