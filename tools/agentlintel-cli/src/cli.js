// SPDX-License-Identifier: LicenseRef-AgentLintel-Free-Use-No-Resale-1.0
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const HELP = `agentlintel v3 - find local examples, check architecture and verify changes

Usage:
  agentlintel init [--dir <root>] [opts]
  agentlintel check [--dir <root>] [--base <ref>] [--json]
  agentlintel verify [--dir <root>] [opts]
  agentlintel report [--dir <root>] [opts]
  agentlintel explain --path <file> [--shape <shape>] [--compact] [--dir <root>] [--json]
  agentlintel gate <prepare|verify|apply> --config <file> [opts]

init options:
  --example <file>  Register a tracked example and scope the starter write zone
  --pattern <name>  custom (default), vertical-slice, layered-3tier, mvvm
  --skills  --adapters  --hooks  --engine-adapters  --from-v1  --force

check = verify --diff --quiet --bail --no-run --skip-fixtures

verify/report options:
  --dir <root>  --base <ref>  --diff  --quiet  --bail  --workspace
  --json  --strict  --no-run  --skip-fixtures  --mode warn  --timing  --progress
  --owners  Fail unless base-branch CODEOWNERS covers .agentlintel/

explain options:
  --dir <root>  --path <file>  --shape <shape>  --compact  --json

gate options:
  --dir <root>  --config <file>  --plan <file>  --bundle <file>
  --output <file>  --workers <n>  --heartbeat-ms <n>  --json

Exit codes: 0 gate passed, 1 gate findings, 2 invalid invocation/internal error.`;

const VALUE_FLAGS = new Set([
  "--dir", "--base", "--pattern", "--example", "--path", "--shape", "--mode",
  "--config", "--plan", "--bundle", "--output", "--workers", "--heartbeat-ms",
]);
const BOOLEAN_FLAGS = {
  "--json": "json",
  "--strict": "strict",
  "--no-run": "noRun",
  "--skip-fixtures": "skipFixtures",
  "--diff": "diff",
  "--quiet": "quiet",
  "--bail": "bail",
  "--workspace": "workspace",
  "--force": "force",
  "--from-v1": "fromV1",
  "--adapters": "adapters",
  "--skills": "skills",
  "--hooks": "hooks",
  "--engine-adapters": "engineAdapters",
  "--compact": "compact",
  "--timing": "timing",
  "--progress": "progress",
  "--owners": "owners",
};
const COMMAND_OPTIONS = {
  init: new Set(["dir", "pattern", "example", "skills", "fromV1", "adapters", "hooks", "engineAdapters", "force"]),
  check: new Set(["dir", "base", "json"]),
  verify: new Set(["dir", "base", "diff", "quiet", "bail", "workspace", "json", "strict", "noRun", "skipFixtures", "mode", "timing", "progress", "owners"]),
  report: new Set(["dir", "base", "diff", "quiet", "bail", "workspace", "json", "strict", "noRun", "skipFixtures", "mode", "timing", "progress", "owners"]),
  explain: new Set(["dir", "path", "shape", "compact", "json"]),
  gate: new Set(["dir", "config", "plan", "bundle", "output", "workers", "heartbeatMs", "json"]),
};

const CHECK_OPTIONS = { diff: true, quiet: true, bail: true, noRun: true, skipFixtures: true };

function parseArgs(argv) {
  const parsed = { _: [], errors: [] };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];

    if (VALUE_FLAGS.has(arg)) {
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) {
        parsed.errors.push(`${arg} requires a value`);
        continue;
      }
      const key = arg
        .slice(2)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      parsed[key] = next;
      index++;
      continue;
    }

    const booleanKey = BOOLEAN_FLAGS[arg];
    if (booleanKey) {
      parsed[booleanKey] = true;
      continue;
    }

    if (arg.startsWith("-")) parsed.errors.push(`Unknown option '${arg}'`);
    else parsed._.push(arg);
  }

  return parsed;
}

function verifyOpts(options) {
  return {
    run: !options.noRun,
    strict: options.strict,
    skipFixtures: options.skipFixtures,
    base: options.base,
    diff: options.diff,
    bail: options.bail,
    mode: options.mode,
    timing: options.timing,
    owners: options.owners,
    onProgress: options.progress ? printProgress : undefined,
  };
}

function printProgress(event) {
  process.stderr.write(`${JSON.stringify(event)}\n`);
}

function hasKernel(root) {
  return (
    fs.existsSync(path.join(root, ".agentlintel", "rules.yaml")) ||
    fs.existsSync(path.join(root, ".agentlintel", "facts.yaml"))
  );
}

function maybeWorkspace(root) {
  const { workspacePath } = require("./lib/workspace");
  return workspacePath(root);
}

async function main(argv = process.argv.slice(2), cwd = process.cwd()) {
  const [command, ...rest] = argv;
  if (command === "--version" && !rest.length) {
    console.log(require("../package.json").version);
    return 0;
  }
  const options = parseArgs(rest);
  const root = path.resolve(options.dir || cwd);

  if (
    !command ||
    command === "help" ||
    command === "--help" ||
    command === "-h" ||
    (Object.hasOwn(COMMAND_OPTIONS, command) && rest.length === 1 && ["--help", "-h"].includes(rest[0]))
  ) {
    console.log(HELP);
    return 0;
  }

  if (options.errors.length) {
    for (const error of options.errors) console.error(error);
    return 2;
  }

  const allowed = Object.hasOwn(COMMAND_OPTIONS, command) && COMMAND_OPTIONS[command];
  const inapplicable = allowed && Object.keys(options)
    .find((key) => !["_", "errors"].includes(key) && !allowed.has(key));
  if (inapplicable) {
    console.error(`Option '--${inapplicable.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}' does not apply to '${command}'`);
    return 2;
  }

  if (options.mode && options.mode !== "warn") {
    console.error(`Unknown --mode '${options.mode}'. Supported: warn`);
    return 2;
  }

  if (options._.length && command !== "gate") {
    console.error(
      `Unexpected argument '${options._[0]}'. Run: agentlintel help`,
    );
    return 2;
  }

  if (command === "init") return runInit(root, options);
  if (command === "check")
    return runVerifyOrReport("verify", root, { ...options, ...CHECK_OPTIONS });
  if (command === "verify" || command === "report")
    return runVerifyOrReport(command, root, options);
  if (command === "explain") return runExplain(root, options);
  if (command === "gate") {
    const { runGate } = require("./commands/gate");
    return runGate(root, options);
  }

  console.error(`Unknown command '${command}'. Run: agentlintel help`);
  return 2;
}

function runExplain(root, options) {
  const { explain, renderExplain } = require("./commands/explain");
  const result = explain(root, {
    path: options.path,
    shape: options.shape,
    compact: options.compact,
  });
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else if (result.ok) console.log(renderExplain(result));
  else console.error(renderExplain(result));
  return result.ok ? 0 : 2;
}

function runInit(root, options) {
  const { init } = require("./commands/init");
  const result = init(root, {
    force: options.force,
    fromV1: options.fromV1,
    adapters: options.adapters,
    skills: options.skills,
    example: options.example,
    hooks: options.hooks,
    engineAdapters: options.engineAdapters,
    pattern: options.pattern,
    patternExplicit: options.pattern !== undefined,
  });

  for (const line of result.log) console.log(line);
  return result.ok ? 0 : 2;
}

function runVerifyOrReport(command, root, options) {
  if (
    options.workspace ||
    (!options.dir && maybeWorkspace(root) && !hasKernel(root))
  ) {
    return runWorkspace(root, command, options);
  }

  const { verify } = require("./lib/verify");
  const result = verify(root, verifyOpts(options));
  printResult(command, options, result);
  return result.ok ? 0 : 1;
}

function runWorkspace(root, command, options) {
  const { loadWorkspace } = require("./lib/workspace");
  const { verify } = require("./lib/verify");
  const workspace = loadWorkspace(root);
  const members = [];
  let ok = workspace.errors.length === 0;

  for (const member of workspace.members) {
    const result = verify(member.abs, verifyOpts(options));
    members.push({ path: member.path, result });
    ok = ok && result.ok;
    if (!result.ok && options.bail) break;
  }

  if (options.json) {
    console.log(
      JSON.stringify(
        { workspace: root, ok, errors: workspace.errors, members },
        null,
        2,
      ),
    );
    return ok ? 0 : 1;
  }

  for (const error of workspace.errors)
    console.error(`  FAIL WORKSPACE ${error}`);
  for (const member of members) {
    if (options.quiet && member.result.ok) continue;
    console.log(`\n=== ${member.path} ===`);
    printResult(command, options, member.result);
  }

  const passed = `\nWORKSPACE GATE PASSED (${workspace.members.length} member(s))`;
  console.log(ok ? passed : "\nWORKSPACE GATE FAILED");
  return ok ? 0 : 1;
}

function printResult(command, options, result) {
  if (options.json) {
    // Compact JSON: agents and tools parse this; pretty-printing doubles the
    // token cost for no machine benefit. Humans have the default renderers.
    console.log(JSON.stringify(result));
    return;
  }

  if (command === "report") {
    const { renderReport } = require("./commands/report");
    console.log(renderReport(result));
    return;
  }

  if (options.quiet) printQuiet(result);
  else printVerify(result);
}

const QUIET_MAX = 3;

function printQuiet(result) {
  if (result.ok) {
    // The receipt: a pass says what it did not look at.
    const skipped = [
      result.mode === "diff" && "unchanged files",
      result.warnings.some((warning) => warning.startsWith("FIXTURES-SKIPPED")) && "fixtures",
      [...result.facts, ...result.external_engines].some((entry) =>
        entry.skipped || /^skipped/.test(entry.status || "")) && "commands",
    ].filter(Boolean);
    console.log(`agentlintel: GATE PASSED${skipped.length ? ` (not checked: ${skipped.join(", ")})` : ""}${ownerNote(result)}`);
    return;
  }

  const issues = result.errors.length
    ? result.errors.map((error) => ["FAIL", error])
    : result.warnings.map((warning) => ["WARN", warning]);

  for (const [kind, message] of issues.slice(0, QUIET_MAX))
    console.log(`${kind} ${message}`);
  if (issues.length > QUIET_MAX) {
    console.log(
      `... +${issues.length - QUIET_MAX} more issue(s). Run 'agentlintel verify' for the full list.`,
    );
  }
  console.log(
    "agentlintel: GATE FAILED - fix the failure(s) above before finishing.",
  );
}

function ownerNote(result) {
  return result.ok && result.authorized_weakenings
    ? ` - ${result.authorized_weakenings} contract weakening(s) in this diff need owner review`
    : "";
}

function printVerify(result) {
  const freshFacts = result.facts.filter((fact) => fact.ok).length;
  const pendingFacts = result.facts.filter((fact) => fact.pending).length;
  const greenFixtures = result.fixtures.filter((fixture) => fixture.ok).length;
  const activeViolations = result.rule_violations.filter(
    (violation) => !violation.exempted && !violation.legacy,
  ).length;
  const dormantRules = (result.dormant_rules || []).length;
  const legacySummary = result.legacy_violation_count
    ? ` (+${result.legacy_violation_count} legacy)`
    : "";
  const exemptedSummary = result.exempted_count
    ? ` (+${result.exempted_count} exempted)`
    : "";
  const dormantSummary = dormantRules
    ? `, ${dormantRules} dormant (must_match: false)`
    : "";

  console.log(
    `agentlintel verify @ ${result.root}${result.mode === "diff" ? " (diff mode)" : ""}${result.advisory_mode === "warn" ? " (warn mode)" : ""}`,
  );
  console.log(
    `  facts     ${freshFacts}/${result.facts.length} fresh${pendingFacts ? ` (${pendingFacts} pending)` : ""}`,
  );
  console.log(
    `  rules     ${activeViolations} violation(s)${legacySummary}${exemptedSummary}${dormantSummary}`,
  );
  console.log(`  fixtures  ${greenFixtures}/${result.fixtures.length} green`);
  console.log(
    `  guard     ${result.guard.status}${result.guard.violations.length ? `, ${result.guard.violations.length} violation(s)` : ""}`,
  );
  console.log(
    `  exemplars ${result.exemplars.filter((exemplar) => exemplar.ok).length}/${result.exemplars.length} present`,
  );
  if (result.timing) {
    console.log(`  timing    ${result.timing.totalMs}ms total`);
    for (const entry of result.timing.dynamic)
      console.log(`    ${entry.kind} [${entry.id}] ${entry.elapsedMs}ms ${entry.status}`);
  }

  for (const error of result.errors) console.log(`  FAIL ${error}`);
  for (const warning of result.warnings) console.log(`  warn ${warning}`);
  console.log(`${result.ok ? "GATE PASSED" : "GATE FAILED"}${ownerNote(result)}`);
}

module.exports = {
  HELP,
  main,
  parseArgs,
  printQuiet,
  printVerify,
  verifyOpts,
};
