# AgentLintel v3

From tools/agentlintel-cli, run `npm ci --no-audit --no-fund`.
Use `node bin/agentlintel.js explain --dir ../.. --path <file> --compact` first.
Use SPEC.md for details. Mirror skills and fixtures in templates.
For quick feedback use `verify --diff --quiet --bail --no-run --skip-fixtures`.
Finish with `node bin/agentlintel.js verify --dir ../..` and `npm test`.
