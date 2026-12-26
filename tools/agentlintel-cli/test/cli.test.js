// SPDX-License-Identifier: LicenseRef-AgentLintel-Free-Use-No-Resale-1.0
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const YAML = require('yaml');
const { explain } = require('../src/commands/explain');

const BIN = path.join(__dirname, '..', 'bin', 'agentlintel.js');
const REPO = path.join(__dirname, '..', '..', '..');

// Temp repositories have no origin; do not leak the pull request base into them.
delete process.env.GITHUB_BASE_REF;

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agentlintel-cli-'));
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

function run(args, cwd = tmpDir()) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });
}

test('CLI rejects unknown flags instead of silently ignoring them', () => {
  const r = run(['verify', '--skip-fixture']);
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /Unknown option '--skip-fixture'/);
});

test('CLI rejects missing option values', () => {
  for (const flag of ['--dir', '--base', '--pattern', '--path', '--shape', '--mode']) {
    const r = run(['verify', flag]);
    assert.strictEqual(r.status, 2, flag);
    assert.match(r.stderr, new RegExp(`${flag} requires a value`));
  }
});

test('CLI rejects unknown verify modes', () => {
  const r = run(['verify', '--mode', 'advice']);
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /Unknown --mode 'advice'/);
});

test('CLI rejects known options on commands that do not use them', () => {
  for (const args of [
    ['verify', '--force'],
    ['init', '--strict'],
    ['explain', '--base', 'HEAD'],
    ['report', '--pattern', 'mvvm'],
  ]) {
    const result = run(args);
    assert.strictEqual(result.status, 2, args.join(' '));
    assert.match(result.stderr, /does not apply/);
  }
});

test('verify --mode warn downgrades gate findings without failing', () => {
  const root = tmpDir();
  write(root, '.agentlintel/rules.yaml', [
    'version: 2',
    'rules:',
    '  - id: no.boom',
    '    severity: error',
    '    engine: regex',
    '    applies_to: ["**/*.ts"]',
    '    forbidden: ["boom"]',
    '    message: no boom',
  ].join('\n'));
  write(root, 'src/a.ts', 'boom\n');
  const r = run(['verify', '--dir', root, '--mode', 'warn', '--strict', '--skip-fixtures']);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /warn mode/);
  assert.match(r.stdout, /warn ADVISORY RULE \[no\.boom\]/);
  assert.match(r.stdout, /GATE PASSED/);
});

test('rule adr provenance is printed with verify violations', () => {
  const root = tmpDir();
  write(root, '.agentlintel/rules.yaml', [
    'version: 2',
    'rules:',
    '  - id: no.boom',
    '    severity: error',
    '    engine: regex',
    '    adr: ADR-123',
    '    applies_to: ["**/*.ts"]',
    '    forbidden: ["boom"]',
    '    message: no boom',
  ].join('\n'));
  write(root, 'src/a.ts', 'boom\n');
  const r = run(['verify', '--dir', root, '--skip-fixtures']);
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /RULE \[no\.boom\] \[ADR-123\] src\/a\.ts:1 no boom/);
});

test('explain reports matching rules, guard zones, exemplars, and decisions', () => {
  const root = tmpDir();
  write(root, 'src/base.ts', 'export {};');
  write(root, '.agentlintel/rules.yaml', [
    'version: 2',
    'rules:',
    '  - id: no.boom',
    '    severity: error',
    '    engine: regex',
    '    adr: ADR-123',
    '    applies_to: ["src/**/*.ts"]',
    '    forbidden: ["boom"]',
    '    message: no boom',
  ].join('\n'));
  write(root, '.agentlintel/guard.json', JSON.stringify({
    version: 2,
    zones: [{ id: 'app', allow: ['src/**'] }],
    forbidden: ['secrets/**'],
  }));
  write(root, '.agentlintel/exemplars.yaml', [
    'version: 2',
    'exemplars:',
    '  - id: sample',
    '    shape: service',
    '    path: src',
    '    demonstrates: sample code',
  ].join('\n'));
  write(root, '.agentlintel/decisions/ADR-123-no-boom.md', '# ADR-123: No Boom\n');
  const r = run(['explain', '--dir', root, '--path', 'src/a.ts', '--json']);
  assert.strictEqual(r.status, 0, r.stderr);
  const parsed = JSON.parse(r.stdout);
  assert.strictEqual(parsed.path, 'src/a.ts');
  assert.strictEqual(parsed.rules[0].id, 'no.boom');
  assert.strictEqual(parsed.guard.zones[0].id, 'app');
  assert.strictEqual(parsed.exemplars[0].id, 'sample');
  assert.strictEqual(parsed.decisions[0].id, 'ADR-123');
});

test('compact explain gives actionable limits, rules and a registered example for a new file', () => {
  const root = tmpDir();
  write(root, 'src/base.ts', 'export {};');
  write(root, '.agentlintel/facts.yaml', `version: 2
facts:
  - { id: small, claim: Keep handlers small, check: { type: line_count_max, path: src/new.ts, max: 42 } }
  - { id: cmd, claim: Build, check: { type: command, run: TOP_SECRET } }`);
  write(root, '.agentlintel/rules.yaml', `version: 2
rules:
  - { id: imports, severity: error, engine: regex, forbidden: [internal], message: Use public imports }
  - { id: audit, severity: error, engine: exemptions, marker: X-EXEMPT, required_fields: [Expires, Decision], within_lines: 5, message: Audit markers }`);
  write(root, '.agentlintel/exemplars.yaml', `version: 2
exemplars:
  - { id: base, shape: handler, path: src/base.ts, demonstrates: Validate input }`);
  const args = ['explain', '--dir', root, '--path', 'src/new.ts', '--compact'];
  const result = run(args);
  assert.strictEqual(result.status, 0, result.stderr);
  assert.match(result.stdout, /Keep handlers small.*42/);
  assert.match(result.stdout, /Use public imports/);
  assert.match(result.stdout, /src\/base\.ts.*Validate input/);
  assert.doesNotMatch(result.stdout, /TOP_SECRET|Audit markers|decisions:|context:/);
  const json = run([...args, '--json']);
  assert.doesNotMatch(json.stdout, /TOP_SECRET/);
  const data = JSON.parse(json.stdout);
  assert.strictEqual(data.exemplars[0].shape, 'handler');
  assert.strictEqual(data.rules.length, 2);
  assert.ok(data.context_budget.frontier_files.includes('src/base.ts'));
});

test('explain shows scoped facts with room left, the reason for a rule and when to ask', () => {
  const root = tmpDir();
  write(root, 'src/base.ts', 'a\nb\n');
  write(root, '.agentlintel/facts.yaml', `version: 2
facts:
  - { id: cap, claim: Stay small, check: { type: line_count_max, path: src/base.ts, max: 9 } }
  - { id: twin, claim: Copy lives in dist, applies_to: ["src/**"], check: { type: command, run: TOP_SECRET } }`);
  write(root, '.agentlintel/rules.yaml', `version: 2
rules:
  - { id: imports, severity: error, engine: regex, adr: ADR-001, forbidden: [internal], message: Use public imports }`);
  write(root, '.agentlintel/decisions/ADR-001-public-imports.md', '# Internals change weekly\n');
  write(root, '.agentlintel/exemplars.yaml', `version: 2
exemplars:
  - { id: base, shape: handler, path: src/base.ts, demonstrates: Validate input }`);
  const text = (file) => run(['explain', '--dir', root, '--path', file, '--compact']).stdout;
  assert.match(text('src/base.ts'), /2 of max 9[\s\S]*Copy lives in dist[\s\S]*why: Internals change weekly[\s\S]*note: registered example/);
  assert.doesNotMatch(run(['explain', '--dir', root, '--path', 'src/base.ts', '--json']).stdout, /TOP_SECRET/);
  assert.match(text('lib/new.py'), /exemplars: none - ask which file to follow/);
  assert.doesNotMatch(text('lib/new.py'), /Copy lives|registered example/);
  write(root, '.agentlintel/facts.yaml', 'version: 2\nfacts:\n  - { id: bad, claim: Bad, applies_to: [], check: { type: path_exists, path: src } }');
  assert.match(run(['verify', '--dir', root]).stdout, /applies_to must be a non-empty string array/);
});

test('a quiet pass names what it skipped and --owners needs a code owner on the base commit', () => {
  const root = tmpDir();
  const git = (...args) => spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: root });
  const uncovered = () => JSON.parse(run(['verify', '--dir', root, '--owners', '--json']).stdout).owners_uncovered;
  const commit = (text) => {
    write(root, '.github/CODEOWNERS', text);
    git('add', '-A');
    git('commit', '-qm', 'owners');
    return uncovered();
  };
  git('init', '-q');
  write(root, '.agentlintel/rules.yaml', 'version: 2\nrules:\n  - { id: no.boom, severity: error, engine: regex, forbidden: [boom], message: no boom }\n');
  assert.match(run(['check', '--dir', root]).stdout, /GATE PASSED \(not checked: unchanged files, fixtures\)/);
  assert.strictEqual(commit('# nobody\n').length, 5);
  assert.deepStrictEqual(commit('* @a\n/.agentlintel/decisions/\n'), ['.agentlintel/decisions/ADR-0-x.md']);
  assert.deepStrictEqual(commit('.agentlintel/ @a\n'), []);
  // An uncommitted edit cannot remove the reviewer.
  write(root, '.github/CODEOWNERS', '');
  assert.deepStrictEqual(uncovered(), []);
  assert.match(run(['verify', '--dir', root, '--owners', '--skip-fixtures']).stdout, /GATE PASSED/);
});

test('check equals the documented fast verify recipe', () => {
  const root = tmpDir();
  spawnSync('git', ['init', '-q'], { cwd: root });
  write(root, '.agentlintel/rules.yaml', 'version: 2\nrules:\n  - { id: no.boom, severity: error, engine: regex, forbidden: [boom], message: no boom }\n');
  write(root, 'src/a.ts', 'boom\n');
  const fast = run(['check', '--dir', root]);
  assert.strictEqual(fast.status, 1);
  assert.strictEqual(fast.stdout, run(['verify', '--dir', root, '--diff', '--quiet', '--bail', '--no-run', '--skip-fixtures']).stdout);
  assert.strictEqual(run(['check', '--strict']).status, 2);
});

test('explain uses verifier scopes and preserves explicit and external checks', () => {
  const root = tmpDir();
  write(root, '.agentlintel/rules.yaml', `version: 2
rules:
  - { id: text, severity: error, engine: regex, forbidden: [x], message: Text }
  - { id: png, severity: error, engine: regex, applies_to: ["src/*.png"], forbidden: [x], message: Image }
  - { id: build, severity: error, engine: external, run: never, evidence: [test.js], message: Build }`);
  const ids = (file) => explain(root, { path: file, compact: true }).rules.map((r) => r.id);
  assert.deepStrictEqual(ids('src/app.js'), ['text', 'build']);
  assert.deepStrictEqual(ids('dist/app.js'), ['build']);
  assert.deepStrictEqual(ids('.agentlintel/conformance/test.js'), ['build']);
  assert.deepStrictEqual(ids('src/logo.png'), ['png', 'build']);
});

test('discovery separates tests and source, respects explicit shape and avoids ambiguous matches', () => {
  const root = tmpDir();
  const lookup = (file, shape) => explain(root, { path: file, shape, compact: true });
  for (const name of ['one', 'two', 'one.test']) write(root, `src/${name}.ts`, 'export {};');
  write(root, '.agentlintel/exemplars.yaml', `version: 2
exemplars:
  - { id: one, shape: action, path: src/one.ts, demonstrates: One }
  - { id: two, shape: query, path: src/two.ts, demonstrates: Two }
  - { id: test, shape: test, path: src/one.test.ts, demonstrates: Coverage }
  - { id: missing, shape: gone, path: src/missing.ts, demonstrates: Gone }
  - { id: outside, shape: unsafe, path: ../outside.ts, demonstrates: Outside }`);
  const ambiguous = lookup('src/new.ts');
  assert.deepStrictEqual(ambiguous.exemplars, []);
  assert.deepStrictEqual(ambiguous.choices, ['action', 'query']);
  assert.ok(!ambiguous.suggestion);
  assert.strictEqual(lookup('src/new.test.ts').exemplars[0].id, 'test');
  assert.strictEqual(lookup('src/one.ts').exemplars[0].id, 'one');
  assert.strictEqual(lookup('src/one.ts', 'query').exemplars[0].id, 'two');
  for (const shape of ['gone', 'unsafe', 'unknown']) {
    const result = lookup('src/new.test.ts', shape);
    assert.deepStrictEqual(result.exemplars, []);
    assert.ok(!result.suggestion);
  }
});

test('a single safe, unregistered sibling is only a suggestion', () => {
  const root = tmpDir();
  const lookup = (file) => explain(root, { path: file, compact: true });
  write(root, 'src/peer.py', 'pass');
  write(root, 'src/test_peer.py', 'pass');
  write(root, 'src/peer.ts', 'export {};');
  const result = lookup('src/new.py');
  assert.deepStrictEqual(result.exemplars, []);
  assert.strictEqual(result.suggestion.path, 'src/peer.py');
  assert.ok(result.context_budget.frontier_files.includes('src/peer.py'));
  assert.ok(!explain(root, { path: 'src/new.ts', shape: 'missing' }).suggestion);
  assert.strictEqual(lookup('../outside.py').ok, false);
  assert.strictEqual(lookup('..\\outside.py').ok, false);
  spawnSync('git', ['init', '-q'], { cwd: root });
  write(root, '.gitignore', 'src/peer.py\n');
  assert.ok(!lookup('src/new.py').suggestion);
  write(root, 'src/other.py', 'pass');
  assert.strictEqual(lookup('src/new.py').suggestion.path, 'src/other.py');
  write(root, '.gitignore', '');
  assert.ok(!lookup('src/new.py').suggestion);
});

test('discovery ignores registered examples outside the Git inventory', () => {
  const root = tmpDir();
  spawnSync('git', ['init', '-q'], { cwd: root });
  write(root, '.gitignore', 'src/local.ts\n');
  write(root, 'src/local.ts', 'export {};');
  write(root, 'src/example.ts', 'export {};');
  write(root, '.agentlintel/exemplars.yaml', `version: 2
exemplars:
  - { id: local, shape: private, path: src/local.ts, demonstrates: Local }
  - { id: example, shape: shared, path: src/example.ts, demonstrates: Shared }`);
  assert.deepStrictEqual(explain(root, { path: 'src/new.ts', shape: 'private' }).exemplars, []);
  assert.strictEqual(explain(root, { path: 'src/new.ts' }).exemplars[0].id, 'example');
});

test('discovery rejects paths through linked folders', (t) => {
  const root = tmpDir();
  const outside = tmpDir();
  write(outside, 'base.ts', 'export {};');
  fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
  t.after(() => fs.unlinkSync(path.join(root, 'linked')));
  assert.strictEqual(explain(root, { path: 'linked/new.ts' }).ok, false);
  write(root, '.agentlintel/exemplars.yaml', `version: 2
exemplars:
  - { id: linked, shape: handler, path: linked/base.ts, demonstrates: Handling }`);
  assert.deepStrictEqual(explain(root, { path: 'new.ts', shape: 'handler' }).exemplars, []);
});

test('explain reports malformed governance instead of crashing', () => {
  const root = tmpDir();
  write(root, '.agentlintel/guard.json', JSON.stringify({
    version: 2,
    zones: 'not-an-array',
    forbidden: 'also-not-an-array',
  }));
  const result = run(['explain', '--dir', root, '--path', 'src/a.js']);
  assert.strictEqual(result.status, 2);
  assert.match(result.stderr, /KERNEL-SCHEMA/);
  assert.doesNotMatch(result.stderr, /TypeError/);
});

test('gate phases reject options that belong to another lifecycle phase', () => {
  const result = run(['gate', 'prepare', '--config', 'gate.json', '--bundle', 'bundle.json']);
  assert.strictEqual(result.status, 2);
  assert.match(result.stderr, /does not apply to 'gate prepare'/);
});

test('compact explain selects by shape and cuts the context byte proxy by at least 50 percent', () => {
  const result = run([
    'explain',
    '--dir', REPO,
    '--path', 'tools/agentlintel-cli/src/lib/verify.js',
    '--shape', 'rule-engine',
    '--compact',
    '--json',
  ], REPO);
  assert.strictEqual(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.deepStrictEqual(parsed.exemplars.map((entry) => entry.id), ['rule-engine']);
  assert.ok(parsed.context_budget.frontier_files.includes('tools/agentlintel-cli/src/lib/engines.js'));
  assert.strictEqual(parsed.context_budget.target_percent, 50);
  assert.strictEqual(parsed.context_budget.meets_target, true, JSON.stringify(parsed.context_budget));
  assert.ok(parsed.context_budget.reduction_percent >= 50, JSON.stringify(parsed.context_budget));
});

test('quiet strict failures include a warning that caused the block', () => {
  const root = tmpDir();
  write(root, '.agentlintel/rules.yaml', [
    'version: 2',
    'rules:',
    '  - id: ghost.rule',
    '    severity: error',
    '    engine: regex',
    '    applies_to: ["missing/**/*.ts"]',
    '    forbidden: ["boom"]',
    '    message: never fires',
  ].join('\n'));
  const r = run(['verify', '--dir', root, '--strict', '--quiet', '--skip-fixtures']);
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /WARN FIXTURES-SKIPPED/);
  assert.match(r.stdout, /GATE FAILED/);
});

test('dormant must_match: false rules pass the local gate but remain visible', () => {
  const root = tmpDir();
  spawnSync('git', ['init', '-q'], { cwd: root });
  write(root, '.agentlintel/rules.yaml', [
    'version: 2',
    'rules:',
    '  - id: ghost.rule',
    '    severity: error',
    '    engine: regex',
    '    applies_to: ["missing/**/*.ts"]',
    '    must_match: false',
    '    forbidden: ["boom"]',
    '    message: never fires',
  ].join('\n'));
  write(root, '.agentlintel/guard.json', JSON.stringify({
    version: 2,
    zones: [{ id: 'governance', allow: ['.agentlintel/**'] }],
    forbidden: [],
  }));
  write(root, '.agentlintel/facts.yaml', 'version: 2\nfacts:\n  - { id: rules, claim: rules, check: { type: path_exists, path: .agentlintel/rules.yaml } }\n');
  write(root, '.agentlintel/exemplars.yaml', 'version: 2\nexemplars:\n  - { id: rules, shape: config, path: .agentlintel/rules.yaml, demonstrates: executable rules }\n');
  const r = run(['verify', '--dir', root, '--skip-fixtures']);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /1 dormant \(must_match: false\)/);
});

test('report --json emits parseable JSON and preserves gate exit code', () => {
  const root = tmpDir();
  write(root, '.agentlintel/rules.yaml', 'version: 2\nrules: []\n');
  const r = run(['report', '--dir', root, '--json', '--skip-fixtures']);
  assert.strictEqual(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  assert.strictEqual(parsed.ok, true);
});

test('timing stays opt-in while progress remains structured stderr JSONL', () => {
  const root = tmpDir();
  spawnSync('git', ['init', '-q'], { cwd: root });
  spawnSync('git', ['config', 'user.email', 't@t.t'], { cwd: root });
  spawnSync('git', ['config', 'user.name', 't'], { cwd: root });
  write(root, '.agentlintel/facts.yaml', YAML.stringify({
    version: 2,
    facts: [{
      id: 'command.safe-id',
      claim: 'command is visible by ID only',
      check: {
        type: 'command',
        run: 'node -e "const secret = \'TOP_SECRET\'; process.exit(secret ? 0 : 1)"',
      },
    }],
  }));
  spawnSync('git', ['add', '-A'], { cwd: root });
  spawnSync('git', ['commit', '-q', '-m', 'fixture'], { cwd: root });

  const normal = run(['verify', '--dir', root, '--base', 'HEAD', '--json', '--skip-fixtures']);
  assert.strictEqual(normal.status, 0, normal.stderr);
  assert.ok(!Object.hasOwn(JSON.parse(normal.stdout), 'timing'));
  assert.strictEqual(normal.stderr, '');

  const timed = run(['verify', '--dir', root, '--base', 'HEAD', '--json', '--skip-fixtures', '--timing', '--progress']);
  assert.strictEqual(timed.status, 0, timed.stderr);
  const result = JSON.parse(timed.stdout);
  assert.deepStrictEqual(result.timing.dynamic.map(({ kind, id, status }) => ({ kind, id, status })), [
    { kind: 'fact', id: 'command.safe-id', status: 'passed' },
  ]);
  const events = timed.stderr.trim().split(/\r?\n/).map((line) => JSON.parse(line));
  assert.deepStrictEqual(events.map((event) => event.event), ['started', 'completed']);
  assert.ok(events.every((event) => event.id === 'command.safe-id'));
  assert.doesNotMatch(timed.stderr, /TOP_SECRET|console\.log/);
});
