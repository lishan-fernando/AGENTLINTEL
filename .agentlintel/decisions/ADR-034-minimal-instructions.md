# ADR-034: Minimal repository instructions

Accepted: 2026-12-23

## Review

The v2 starter assumed vertical slices, installed five workflows and repeated
the exemption policy in every session. A new path needed a shape name to find
a registered sibling. Compact output gave IDs without the constraints.
An ignored runtime log could block strict CI in an otherwise clean checkout.

Decision:

Give agents a short starting instruction and resolve project guidance by
file path. Use the existing verifier to check the resulting change.

## Implementation plan and acceptance criteria

1. Limit the default AGENTS.md to 320 LF-normalized bytes. Keep the framework
   instructions plus five skill headers within 800 bytes. Measure bytes
   directly. Token counts and model performance need separate measurements.
2. Use the existing custom pack by default. Keep the other packs, workflows
   and editor pointers available on request. Accept a real example to start
   strict adoption. Preserve existing project instructions and policies.
3. Use a target path to find applicable constraints and nearby examples.
   Keep explicit shape selection. Label suggestions and distinguish them
   from registered examples. Leave ambiguous choices to the caller.
4. Keep schema version 2, the six concepts and the complete strict gate.
   Separate ignored runtime output from policy. Require the same evidence
   for facts, rules, exceptions and changes to canonical examples.
5. Test the packaged CLI in a new Git project. Demonstrate a clean strict
   run and a blocked violation. Check an existing v2 project and rerun the
   framework tests, strict comparison and package checks before release.

The example command and its tests change together to demonstrate discovery.
The byte limits below become stricter. The skill metadata changes to keep
the workflows optional and concise. These records cover only this transition.

Authorizes-Weakening: {"artifact":".agentlintel/exemplars.yaml","finding":"exemplar 'explain-command' implementation changed at 'tools/agentlintel-cli/src/commands/explain.js'"}
Authorizes-Weakening: {"artifact":".agentlintel/exemplars.yaml","finding":"exemplar 'cli-command-test' implementation changed at 'tools/agentlintel-cli/test/cli.test.js'"}
Authorizes-Weakening: {"artifact":".agentlintel/exemplars.yaml","finding":"exemplar 'agent-skill' implementation changed at '.agents/skills/audit-architecture/SKILL.md'"}
Authorizes-Weakening: {"artifact":".agentlintel/facts.yaml","finding":"fact 'agents-md-bytes' changed its asserted claim"}
Authorizes-Weakening: {"artifact":".agentlintel/facts.yaml","finding":"fact 'skill-frontmatter-bytes' changed its asserted claim"}
