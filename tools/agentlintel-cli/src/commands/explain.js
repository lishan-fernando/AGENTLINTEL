// SPDX-License-Identifier: LicenseRef-AgentLintel-Free-Use-No-Resale-1.0
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { layerOfPath, validateLayersRule } = require("../lib/engines");
const { matchGlob } = require("../lib/io");
const { gitOutput, trackedNonRegularFiles } = require("../lib/git-state");
const { pathEntryExists, pathHasSymlink, safeRegularRepoFile, safeRepoDirectory } = require("../lib/safe-paths");
const { checkExemplars, isSkippedPrefix, loadKernel, preparedRuleSet, ruleApplies, ruleScansFile } = require("../lib/verify");

const KERNEL_DIR = ".agentlintel";

function toRepoPath(root, inputPath) {
  const raw = String(inputPath || "").trim().replace(/\\/g, "/");
  if (!raw) return "";
  const relative = path.relative(root, path.resolve(root, raw)).replace(/\\/g, "/");
  if (/^(?:\.\.(?:\/|$)|\/)|[:\x00-\x1f\x7f]/.test(relative)) return "";
  return relative;
}

function arrayOf(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function decisionIdFromFile(fileName) {
  const match = String(fileName).match(/^(ADR-\d+)-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/);
  return match ? match[1] : null;
}

function decisionIndex(root, needed) {
  const dir = path.join(root, KERNEL_DIR, "decisions");
  const index = new Map();
  if (!needed.size || !safeRepoDirectory(root, dir)) return index;

  for (const fileName of fs.readdirSync(dir).sort()) {
    const id = decisionIdFromFile(fileName);
    if (!needed.has(id)) continue;
    const relPath = `${KERNEL_DIR}/decisions/${fileName}`;
    if (!safeRegularRepoFile(root, path.join(root, relPath))) continue;
    let title = "";
    try {
      title = fs
        .readFileSync(path.join(root, relPath), "utf8")
        .split(/\r?\n/)[0]
        .replace(/^#\s*/, "")
        .trim();
    } catch {}
    index.set(id, { id, path: relPath, title });
  }
  return index;
}

function explainRules(rulesDoc, relPath) {
  if (!rulesDoc) return [];
  const ruleSet = preparedRuleSet(rulesDoc);
  return ruleSet.all
    .filter((rule) => rule.engine === "external" ? ruleApplies(rule, relPath)
      : !isSkippedPrefix(relPath) && ruleScansFile(rule, relPath))
    .map((rule) => {
      const appliesTo = rule._appliesTo || ["**/*"];
      const excludes = rule._excludes || [];
      const matched = appliesTo.filter((glob) => matchGlob(glob, relPath));
      const item = {
        id: rule.id,
        message: rule.message,
        severity: rule.severity || "error",
        engine: rule.engine,
        applies_to: appliesTo,
        matched_applies_to: matched,
        why: `matches applies_to ${matched.join(", ") || "**/*"}`,
      };

      if (excludes.length) item.excludes = excludes;
      if (rule.adr) item.adr = rule.adr;
      if (rule.engine === "layers") {
        const layer = layerOfPath(rule.layers || [], relPath);
        item.layer = layer ? layer.name : null;
        item.layer_note = layer
          ? `path is in layer '${layer.name}'`
          : "path matches applies_to but no declared layer";
        const problems = validateLayersRule(rule);
        if (problems.length) item.config_warnings = problems;
      }
      return item;
    });
}

function explainGuard(guard, relPath) {
  if (!guard)
    return {
      status: "absent",
      forbidden: [],
      zones: [],
      note: "no guard.json found",
    };

  const forbiddenGlobs = Array.isArray(guard.forbidden) ? guard.forbidden : [];
  const guardZones = Array.isArray(guard.zones) ? guard.zones : [];
  const forbidden = forbiddenGlobs.filter((glob) =>
    matchGlob(glob, relPath),
  );
  const zones = guardZones
    .map((zone) => ({
      id: zone.id,
      matched_allow: (Array.isArray(zone.allow) ? zone.allow : [])
        .filter((glob) => matchGlob(glob, relPath)),
    }))
    .filter((zone) => zone.matched_allow.length);

  const allowGlobs = guardZones.flatMap((zone) =>
    Array.isArray(zone.allow) ? zone.allow : []);
  const outsideZones = allowGlobs.length > 0 && zones.length === 0;

  return {
    status: forbidden.length
      ? "forbidden"
      : outsideZones
        ? "outside-zones"
        : zones.length
          ? "allowed"
          : "no-zones",
    forbidden,
    zones,
    note: forbidden.length
      ? "a changed file at this path would violate guard.forbidden"
      : outsideZones
        ? "a changed file at this path would be outside every write zone"
        : zones.length
          ? "a changed file at this path is inside at least one write zone"
          : "guard has no allow zones",
  };
}

function isTest(file) {
  const name = path.posix.basename(file);
  return /(?:^|[._-])(?:tests?|spec)[._-]/i.test(name) || /(?:Tests?|Spec)\./.test(name);
}

// Query only the candidate paths. An ignored sibling must not create ambiguity.
function visibleFiles(root, paths) {
  const files = paths.filter((p) => typeof p === "string" && p && toRepoPath(root, p) === p);
  if (!files.length) return [];
  const output = gitOutput(root, [
    "--literal-pathspecs", "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...files,
  ]);
  if (output != null) return [...new Set(output.split("\0").filter(Boolean))];
  return pathEntryExists(path.join(root, ".git")) ? [] : null;
}

function suggestSibling(root, dir, matches, nonRegularPaths) {
  const absolute = path.join(root, dir);
  if (dir !== "." && dir.split("/").some((part) => part.startsWith(".") || part === "node_modules")) return null;
  if (!safeRepoDirectory(root, absolute)) return null;
  const candidates = [];
  try {
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      if (!entry.isFile() || /^\.|[\\:\x00-\x1f\x7f]/.test(entry.name)) continue;
      const file = path.posix.join(dir, entry.name);
      if (!matches(file) || nonRegularPaths.has(file)) continue;
      candidates.push(file);
    }
  } catch {
    return null;
  }
  const visible = visibleFiles(root, candidates) ?? candidates;
  if (visible.length !== 1) return null;
  const [candidate] = visible;
  if (!candidates.includes(candidate) || !safeRegularRepoFile(root, path.join(root, candidate))) return null;
  return { path: candidate, why: "Unregistered sibling. Check suitability before use." };
}

function explainExemplars(root, doc, relPath, shape, nonRegularPaths) {
  const entries = doc?.exemplars || [];
  const treeFiles = visibleFiles(root, entries.map((entry) => entry.path));
  const checks = checkExemplars(root, doc, { nonRegularPaths, treeFiles });
  const valid = entries.filter(({ path }, i) => checks[i].ok && !isSkippedPrefix(path) && toRepoPath(root, path) === path);
  let matches = valid.filter((entry) => shape ? entry.shape === shape
    : entry.path === relPath || relPath.startsWith(`${entry.path}/`));
  let why = shape ? `registered for requested shape '${shape}'` : "path is inside this registered exemplar";
  if (!shape && !matches.length && !pathEntryExists(path.join(root, relPath))) {
    const dir = path.posix.dirname(relPath);
    const ext = path.posix.extname(relPath);
    const sibling = (file) => path.posix.dirname(file) === dir &&
      path.posix.extname(file) === ext && isTest(file) === isTest(relPath);
    matches = valid.filter((entry) => sibling(entry.path) && safeRegularRepoFile(root, path.join(root, entry.path)));
    if (matches.length > 1)
      return { exemplars: [], choices: [...new Set(matches.map((entry) => entry.shape))].sort() };
    if (!matches.length && /^\.(?:[cm]?[jt]sx?|py|go|cs|java|rb|php|rs|kt|swift|cpp|c|h|scala|exs?|sql|vue|svelte|dart)$/i.test(ext)) {
      const suggestion = suggestSibling(root, dir, sibling, nonRegularPaths);
      if (suggestion) return { exemplars: [], suggestion };
    }
    why = "registered sibling with the same extension and test or source role";
  }
  return {
    exemplars: matches.map(({ id, path, shape, demonstrates }) => ({ id, path, shape, demonstrates, why })),
    // A new file with nothing to imitate: the agent should ask, not invent.
    ...(matches.length || shape || pathEntryExists(path.join(root, relPath)) ? {} : { ask: true }),
  };
}

// Current size of a capped file, so the remaining room is visible before an edit.
function usedCount(root, check) {
  if (!["line_count_max", "byte_count_max"].includes(check.type)) return null;
  const file = path.join(root, String(check.path));
  if (!safeRegularRepoFile(root, file)) return null;
  try {
    const text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    if (check.type === "byte_count_max") return Buffer.byteLength(text);
    return text === "" ? 0 : text.replace(/\n$/, "").split("\n").length;
  } catch {
    return null;
  }
}

function explainFacts(root, factsDoc, relPath) {
  const facts = Array.isArray(factsDoc && factsDoc.facts) ? factsDoc.facts : [];
  return facts
    .filter((fact) => {
      const check = fact && fact.check;
      if (!check || typeof check !== "object") return false;
      if (Array.isArray(fact.applies_to) && fact.applies_to.some((glob) => matchGlob(glob, relPath)))
        return true;
      if (check.type === "command") return false;
      if (typeof check.path === "string")
        return relPath === check.path || relPath.startsWith(`${check.path}/`);
      return typeof check.pattern === "string" && matchGlob(check.pattern, relPath);
    })
    .map((fact) => {
      const used = usedCount(root, fact.check);
      // A command string is never shown to an agent.
      const check = fact.check.type === "command" ? { type: "command" } : fact.check;
      return { id: fact.id, claim: fact.claim, check, ...(used == null ? {} : { used }) };
    });
}

function explainDecisions(root, relPath, rules) {
  const reasons = new Map();
  for (const rule of rules)
    for (const adr of arrayOf(rule.adr))
      reasons.set(String(adr).toUpperCase(), `referenced by rule '${rule.id}'`);

  const decisionMatch = relPath.match(/^\.agentlintel\/decisions\/([^/]+)$/);
  const target = decisionMatch && decisionIdFromFile(decisionMatch[1]);
  if (target) reasons.set(target, "target path is this decision record");
  const decisions = decisionIndex(root, reasons);
  return [...reasons.keys()].sort().map((id) => ({
    ...(decisions.get(id) || (id === target ? { id, path: relPath } : { id })),
    why: reasons.get(id),
  }));
}

function existingContextFiles(root) {
  const files = [
    "AGENTS.md",
    ".agents/skills/scope-change/SKILL.md",
    `${KERNEL_DIR}/facts.yaml`,
    `${KERNEL_DIR}/rules.yaml`,
    `${KERNEL_DIR}/guard.json`,
    `${KERNEL_DIR}/exemplars.yaml`,
  ];
  const decisions = path.join(root, KERNEL_DIR, "decisions");
  try {
    for (const name of safeRepoDirectory(root, decisions) ? fs.readdirSync(decisions).sort() : [])
      if (decisionIdFromFile(name)) files.push(`${KERNEL_DIR}/decisions/${name}`);
  } catch {}
  return files.filter((file) => safeRegularRepoFile(root, path.join(root, file)));
}

function contextBytes(root, files) {
  return [...new Set(files)].reduce((total, file) => {
    try {
      return total + fs.statSync(path.join(root, file)).size;
    } catch {
      return total;
    }
  }, 0);
}

function compactResult(root, result) {
  const packet = {
    ok: true,
    path: result.path,
    shape: result.shape || null,
    facts: result.facts.map(({ claim, ...fact }) => ({ ...fact, claim: brief(claim) })),
    rules: result.rules.map((rule) => ({
      id: rule.id,
      engine: rule.engine,
      message: brief(rule.message),
      ...(rule.adr ? { adr: rule.adr } : {}),
      ...(rule.layer ? { layer: rule.layer } : {}),
    })),
    guard: {
      status: result.guard.status,
      forbidden: result.guard.forbidden,
      zones: result.guard.zones.map((zone) => zone.id),
    },
    exemplars: result.exemplars.map(({ id, path, shape, demonstrates }) => ({ id, path, shape, demonstrates: brief(demonstrates) })),
    ...(result.suggestion && { suggestion: result.suggestion }),
    ...(result.choices && { choices: result.choices }),
    ...(result.ask && { ask: true }),
    decisions: result.decisions.map(({ id, path: decisionPath, title }) => ({
      id,
      ...(decisionPath ? { path: decisionPath } : {}),
      ...(title ? { title } : {}),
    })),
  };
  const fullFiles = existingContextFiles(root);
  const frontierFiles = [
    "AGENTS.md",
    ".agents/skills/scope-change/SKILL.md",
    ...packet.exemplars.map((entry) => entry.path),
    ...(packet.suggestion ? [packet.suggestion.path] : []),
    ...packet.decisions.map((entry) => entry.path).filter(Boolean),
  ].filter((file) => safeRegularRepoFile(root, path.join(root, file)));
  const fullBytes = contextBytes(root, fullFiles);
  const packetBytes = Buffer.byteLength(JSON.stringify(packet));
  const frontierBytes = contextBytes(root, frontierFiles) + packetBytes;
  const reduction = fullBytes > 0
    ? Math.max(0, Math.round((1 - frontierBytes / fullBytes) * 1000) / 10)
    : 0;
  packet.context_budget = {
    metric: "versionable-byte token proxy",
    full_bytes: fullBytes,
    frontier_bytes: frontierBytes,
    reduction_percent: reduction,
    target_percent: 50,
    meets_target: reduction >= 50,
    full_file_count: fullFiles.length,
    frontier_files: [...new Set(frontierFiles)],
  };
  return packet;
}

function explain(root, { path: inputPath, shape = null, compact = false } = {}) {
  const relPath = toRepoPath(root, inputPath);
  const nonRegularPaths = new Map(trackedNonRegularFiles(root).map(({ file, mode }) => [file, mode]));
  if (!relPath || pathHasSymlink(root, path.join(root, relPath)) ||
      [...nonRegularPaths.keys()].some((p) => p === relPath || relPath.startsWith(`${p}/`)))
    return { ok: false, errors: ["explain requires --path <file> inside the repository without links"] };

  const kernel = loadKernel(root, { nonRegularPaths });
  if (kernel.schemaErrors.length)
    return { ok: false, errors: kernel.schemaErrors };
  const rules = explainRules(kernel.rules, relPath);
  const result = {
    ok: true,
    root: path.resolve(root),
    path: relPath,
    shape,
    kernel_present: Boolean(kernel.facts || kernel.rules),
    facts: explainFacts(root, kernel.facts, relPath),
    rules,
    guard: explainGuard(kernel.guard, relPath),
    ...explainExemplars(root, kernel.exemplars, relPath, shape, nonRegularPaths),
    decisions: explainDecisions(root, relPath, rules),
  };
  return compact ? compactResult(root, result) : result;
}

function renderList(items, empty, renderItem) {
  if (!items.length) return [`  ${empty}`];
  return items.flatMap(renderItem);
}

function brief(text) {
  return typeof text === "string" ? text.replace(/[\s\x00-\x1f\x7f]+/g, " ").trim().slice(0, 200) : "";
}

function factText({ id, claim, check, used }) {
  const limits = ["min", "max"].filter((key) => Number.isInteger(check[key]))
    .map((key) => `${key === "max" && used != null ? `${used} of ` : ""}${key} ${check[key]}`).join(", ");
  return `${id} - ${brief(claim)}${limits ? ` (${check.type}, ${limits})` : ""}`;
}

function renderExplain(result) {
  if (!result.ok) return result.errors.join("\n");
  const advice = result.suggestion ? [`suggestion: ${result.suggestion.path} - ${result.suggestion.why}`]
    : result.choices ? [`Multiple matches. Select --shape from ${result.choices.map(brief).join(", ")}`] : [];
  if (result.context_budget) {
    // verify reports the exemption audit when a marker is written.
    const rules = result.rules.filter((rule) => rule.engine !== "exemptions");
    const why = (rule) => brief(arrayOf(rule.adr).map((id) =>
      result.decisions.find((entry) => entry.id === String(id).toUpperCase())?.title)
      .filter(Boolean).join("; "));
    const registered = result.exemplars.some((entry) =>
      result.path === entry.path || result.path.startsWith(`${entry.path}/`));
    return [
      `explain: ${result.path}${result.shape ? ` (${result.shape})` : ""}`,
      ...(result.facts.length ? [`facts: ${result.facts.map(factText).join("\n  ")}`] : []),
      `rules: ${rules.map((rule) => `${rule.id} - ${brief(rule.message) || rule.engine}${why(rule) ? ` (why: ${why(rule)})` : ""}`).join("\n  ") || "none"}`,
      `guard: ${result.guard.status}`,
      `exemplars: ${result.exemplars.map((entry) => `${entry.path} - ${brief(entry.demonstrates)}`).join("\n  ") || (result.ask ? "none - ask which file to follow" : "none")}`,
      ...(registered ? ["note: registered example. Strict CI needs a decision record to change it."] : []),
      ...advice,
      ...(result.decisions.length ? [`decisions: ${result.decisions.map((entry) => entry.path || entry.id).join(", ")}`] : []),
    ].join("\n");
  }

  const lines = [
    `agentlintel explain @ ${result.root}`,
    `  path      ${result.path}`,
    ...result.facts.map((fact) => `  fact      ${factText(fact)}`),
    "",
    "rules",
    ...renderList(result.rules, "none", (rule) => [
      `  ${rule.id} (${rule.severity}, ${rule.engine}) - ${rule.why}`,
      ...(rule.message ? [`    ${brief(rule.message)}`] : []),
      ...(rule.adr ? [`    adr ${arrayOf(rule.adr).join(", ")}`] : []),
      ...(rule.layer_note ? [`    ${rule.layer_note}`] : []),
    ]),
    "",
    "guard",
    `  ${result.guard.status} - ${result.guard.note}`,
    ...result.guard.forbidden.map((glob) => `    forbidden ${glob}`),
    ...result.guard.zones.map(
      (zone) => `    zone ${zone.id}: ${zone.matched_allow.join(", ")}`,
    ),
    "",
    "exemplars",
    ...renderList(result.exemplars, "none", (exemplar) => [
      `  ${exemplar.id} (${exemplar.path}) - ${exemplar.why}`,
      `    ${brief(exemplar.demonstrates)}`,
    ]),
    ...advice,
    "",
    "decisions",
    ...renderList(result.decisions, "none", (decision) => [
      `  ${decision.id}${decision.path ? ` ${decision.path}` : ""} - ${decision.why}`,
    ]),
  ];

  return lines.join("\n");
}

module.exports = { explain, renderExplain, toRepoPath };
