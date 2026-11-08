# Moor Dev architecture acceptance

This checklist covers the infrastructure in the original agents → Base OAuth → Moor diagram.
Third-party MCP server authorization (for example Google Drive) is **not** a
prerequisite for implementing the architecture.

| Layer | Implementation | Acceptance evidence / remaining check |
| --- | --- | --- |
| Agent-facing discovery | `moor_search_tools`, profile-scoped registry and lexical fallback | Unit coverage for exact, partial, unknown terms, pagination and server filters; live session should be verified after each deployment |
| Jev ranking | Optional typed Decisions API, with local deterministic fallback | Mocked ranked-response tests exist; live paid provider call and credential are not configured/verified |
| MCP forwarding | `moor_mcp_call_tool` dispatch and audit | Existing Notion, Sentry and Local Coder tool discovery; verify a real authorized tool call per profile |
| CLI-to-MCP | Approved typed argv bridge via existing Controller gateway | One fixed read-only diagnostics operation works; **no arbitrary host/container CLI**. Adding approvals requires prior owner authorization |
| API-to-MCP | Configurable virtual REST adapter and authenticated local provider tests | Real external API adapter needs a designated endpoint and credential; avoid invented integrations |
| Base bridge | Convex OAuth, profile forwarding and background queue | The existing ChatGPT link is exercised. Verify each actual `userId:clientId` mapping and authenticated per-agent session |
| Agent isolation | Dedicated authenticated profile endpoints and per-profile permissions | ChatGPT/Hermes profiles exist. Codex/Claude Code/Pi profiles currently have no assigned servers or verified clients |
| Local coder fallback | Docker Local Coder and separate tunnel | Independently accessible. Do not broaden the restricted Moor CLI tool, or store generic coding tokens in public configuration |
| Native deployment | Moor Dev side-by-side signed app | Build/installer checks run. Owner management health and Base bridge must be retested after any restart |

## Completion conditions

1. Test every diagram path end-to-end using **authorized real client sessions**, rather than equating an MCP server's `running` status with working tools.
2. Verify profile tool permissions before/after upstream catalog changes. On upstream discovery, newly introduced tool names are inserted atomically into every existing profile’s disabled list, including on first discovery. Existing grants are preserved and administrators can explicitly enable new tools in the profile UI. Verify this on the installed runtime before relying on it for sensitive servers. New profile/server assignments now default to denying every previously discovered tool unless explicitly enabled; existing grants and cloned states remain unchanged. Verify the runtime before assigning any sensitive Local Coder tools.
3. Verify the Base OAuth client/profile mapping and the network tunnel for each intended client. Do not fabricate OAuth client IDs or auto-grant servers.
4. Verify Jev availability with a configured credential, if the owner chooses to enable paid ranking. Local deterministic ranking is the supported keyless fallback.
5. Check Moor management API health after installation and restart, and keep the fallback coder path operational even if Moor is down.

Do not expand the Controller host allowlist, install another browser runtime,
change credential trust boundaries or enable a new agent's tools without explicit
owner approval.
