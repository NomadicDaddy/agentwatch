# Changelog

All notable changes to AgentWatch are documented in this file.

## [0.1.1] - 2026-12-27

### Security

- Reports no longer show values from `env` blocks. Version 0.1.0 could print them in full when they
  sat on a line that a finding quoted, for example an address with a key in it.
- Reports hide passwords and parameter values in every address, such as the key in
  `https://example.com/mcp?key=…`. Version 0.1.0 printed most of these in full, and JSON reports
  also repeated some addresses in a finding's `id`.
- JSON reports of 0.1.0 showed these lines by default. Text reports showed them with `--all`, and
  without it when a critical finding combined several lines.
- If you passed on a report made with 0.1.0, look through it, and replace any key it shows.
- Updated `zod`, which checks what a remote server answers to `probe`, to 4.6.7. Earlier versions could
  run out of memory on oversized answers (GHSA-mrhx-c7xc-m3w5).

### Changed

- In JSON reports, the `id` of findings about launchers and install addresses now has the line number
  before the package or address.
- The README no longer promises that secrets are never printed. Masking goes by known forms, so look
  through a report before you pass it on.
- Updated four development packages for security advisories. They aren't part of AgentWatch.

### Known issues

- A secret in the path of an address outside an `env` block still shows, for example in Docker's
  `-e NAME=https://example.com/hook/…`.
- A key stored in an MCP file isn't reported as a finding of its own. In connector files this also
  happens when its name has something before `API_KEY`, such as `OPENAI_API_KEY`.
- The automated code audits last ran in early August 2026, before 0.1.0. The changes in 0.1.1 were
  reviewed and tested instead.

## [0.1.0] - 2026-08-14

### Added

- Added a local, read-only CLI for scanning AI-agent configuration, inspecting individual skills
  and MCP files, and explaining findings in human-readable or JSON reports.
- Added discovery for 21 built-in agent and shared capability surfaces, plus custom scan roots
  supplied with `--path`.
- Added twelve rules covering remote capabilities, memory and context exposure, dynamic tools,
  local execution, untrusted provenance, and credential reachability.
- Added signal-based scoring, severity thresholds, cross-finding correlation, and stable exit codes
  for automation.
- Added an opt-in MCP probe that enumerates declared tools, prompts, and resources without invoking
  them.
- Added a reusable TypeScript API alongside the Bun CLI and standalone compiled binary.

### Security

- Masked credentials, sensitive paths, validation input, and remote response data before they reach
  human or JSON output.
- Restricted remote probes to the operator-selected HTTP or HTTPS endpoint, rejected redirects,
  validated response shapes, and bounded response reads by time and size.
- Rejected symbolic-link scan roots and added commit and push guards for secret material, internal
  AIDD history, and release artifact requirements.

[0.1.1]: https://github.com/NomadicDaddy/agentwatch/releases/tag/v0.1.1
[0.1.0]: https://github.com/NomadicDaddy/agentwatch/releases/tag/v0.1.0
