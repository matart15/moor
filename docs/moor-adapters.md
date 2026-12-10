# Moor API / CLI adapters

Virtual adapters are stored in Moor's SQLite alongside the existing MCP server,
profile and tool-catalog records. They use **the same profile assignments, tool
deny lists, pins, risk policies, `tools/call` audit and `moor_search_tools`** as
regular MCP tools. `moor_mcp_call_tool` is advertised in curated mode;
`moor_call_tool` remains callable for previous clients. No new MCP listener,
Base configuration or OAuth pairing is required.

## Manage adapters

Use **Moor Dev → Servers → API-to-MCP** to create, edit, or delete API tools
using validated JSON definitions. Authenticated APIs can save a Bearer token to
the macOS Keychain from the same editor; the resulting `credentialRef` is
inserted into the definition without persisting the plaintext token. Existing
CLI adapters are visible but not editable here, because they require separately
approved typed-argv container execution. The REST interface below remains
available for owner-managed automation.

`/api/adapters` is an owner-only REST management resource protected by Moor's
existing loopback Host and `X-Moor-Token` checks.

| Method | URL                         | Result                                                                               |
| ------ | --------------------------- | ------------------------------------------------------------------------------------ |
| GET    | `/api/adapters`             | List saved definitions, without secrets                                              |
| POST   | `/api/adapters`             | Validate and create definition; return stable `id`                                   |
| GET    | `/api/adapters/{id}`        | Retrieve definition                                                                  |
| PUT    | `/api/adapters/{id}`        | Update definition, preserving `id`/`toolName`                                        |
| DELETE | `/api/adapters/{id}`        | Delete definition and its profile/tool links                                         |
| POST   | `/api/adapters/credentials` | Store `{ "secret": "..." }` in the platform credential store; return `credentialRef` |
| DELETE | `/api/adapters/credentials` | Remove `{ "credentialRef": "adapter:UUID" }` from the credential store               |

Creating an adapter assigns the virtual server only to the currently active
profile. Assign additional profiles and restrict tools through Moor's existing
Profile management. Tool names cannot be changed in place, preserving cached
exposed-name and disabled/pinned policies; create a new adapter for a rename.

### API example

```json
{
  "name": "Internal status API",
  "toolName": "read_status",
  "description": "Read the configured service status",
  "inputSchema": {
    "type": "object",
    "properties": { "service": { "type": "string", "maxLength": 60 } },
    "required": ["service"],
    "additionalProperties": false
  },
  "riskLevel": "safe",
  "adapter": {
    "kind": "api",
    "baseUrl": "https://status.example.com",
    "path": "/v1/status",
    "method": "GET",
    "queryFields": { "service": "service" },
    "bodyFields": [],
    "timeoutMs": 3000,
    "maxResponseBytes": 65536,
    "credentialRef": null
  }
}
```

Only declared parameters may be mapped to the configured query or JSON body.
The agent cannot change URL, path, method, credentials or headers. Responses
are converted to MCP `content` text. HTTPS is required except explicitly
configured `allowLocalHttp: true` local/Docker addresses; DNS is resolved and
pinned per invocation, private targets are blocked for remote HTTPS, and HTTP
redirects are disabled. Requests are capped at 64 KiB; responses and timeouts
have configurable bounded limits. Credentials live in Keychain/secure storage
and cannot be embedded in headers or read through these routes. API secrets are
sent as Bearer tokens. Unsupported JSON-schema keywords are rejected when
creating the tool (supported: required, primitive types, bounds, enum, pattern).

### CLI example (requires separate explicit host-command approval)

```json
{
  "name": "Approved status command",
  "toolName": "status",
  "description": "Read service status through an approved container executor",
  "inputSchema": {
    "type": "object",
    "properties": { "service": { "type": "string", "maxLength": 32 } },
    "required": ["service"],
    "additionalProperties": false
  },
  "riskLevel": "safe",
  "adapter": {
    "kind": "cli",
    "bridgeServerId": "EXISTING_APPROVED_MCP_SERVER_ID",
    "bridgeToolName": "execute_approved_cli",
    "executable": "/opt/approved/bin/status",
    "workingDirectory": "/workplace/project",
    "fixedArgs": ["--json"],
    "argumentFields": ["service"],
    "approvalId": "EXPLICIT_OWNER_APPROVAL_REFERENCE",
    "timeoutMs": 5000,
    "maxOutputBytes": 65536
  }
}
```

The example is **not** pre-registered or approved. CLI adapter definitions
must target an already authorized, container-reachable MCP service implementing
`execute_approved_cli` with **typed argv** and a **separately enforced
executable/approval allowlist**. The executor must verify `approvalId`,
`executable` and `cwd`, use argv-based process spawning (never `bash -c`),
restrict environment and concurrency, and cap runtime and output. Moor checks
that the calling profile can also invoke the configured backing tool and uses
its existing MCP session for the call. Moor never invokes a CLI on the native
Mac host or adds a new host gateway command. There is deliberately no generic
`run_command` fallback. **The CLI path cannot run until an approved typed-argv
container bridge exists and the individual command has explicit owner approval.**

Both adapter types preserve the existing JSON-RPC error format. Adapter audit
rows include profile, tool, origin, duration, sanitized parameter field names,
status and safe error categories; raw API/CLI body content and credentials are
not stored in audit results. This code does not modify Base OAuth, bridge
pairing, MCP-to-MCP transport, existing search/ranking modules or the native
macOS installation.

### Historical Controller / Mac Local Coder approved CLI integration

The following records a former restricted integration, not a current access path. Mac Local Coder is retired. Do not re-enable it or substitute unrestricted Ubuntu Local Coder; a replacement restricted transport requires owner approval.

Controller now includes a Docker-side, stdio `execute_approved_cli` MCP bridge
(`tools/controller/scripts/internal/moor-approved-cli-mcp.py`) that invokes
**only** the already-authorized `moor-dev nps local.diagnoseMoor` host gateway
operation. It is registered as the allowlisted `moor_cli` upstream in the
Mac Local Coder MCP runtime. Moor accepts its proxied MCP tool name
`moor_cli__execute_approved_cli`. The permitted adapter definition is:

```json
{
  "name": "Moor Dev diagnostics",
  "toolName": "diagnose_moor",
  "description": "Read the approved, sanitized Moor Dev diagnostics",
  "inputSchema": {
    "type": "object",
    "properties": {},
    "required": [],
    "additionalProperties": false
  },
  "riskLevel": "safe",
  "adapter": {
    "kind": "cli",
    "bridgeServerId": "MOOR_SERVER_ID_FOR_RESTRICTED_CONTROLLER_BRIDGE",
    "bridgeToolName": "moor_cli__execute_approved_cli",
    "executable": "/workspace/specdest-company/tools/controller/scripts/internal/host-cli-client.py",
    "workingDirectory": "/workspace/specdest-company/tools/controller",
    "fixedArgs": ["moor-dev", "nps", "local.diagnoseMoor"],
    "argumentFields": [],
    "approvalId": "moor-dev-diagnostics",
    "timeoutMs": 30000,
    "maxOutputBytes": 16384
  }
}
```

**Security boundary:** The current Local Coder MCP endpoint also has generic
coding tools, and its URL embeds a full-access bearer token. Do **not** register
that unrestricted endpoint in Moor, place its token in Moor's SQLite database,
or grant it to agent profiles. Docker → Local Coder MCP proxy → approved host
CLI diagnostics has been tested live; attaching a _restricted and separately
authenticated_ MCP endpoint to Moor requires a safe isolated transport first.
No generic command execution or additional host commands were authorized.
See Controller `docs/operations/moor-approved-cli.md`.

### Google Drive remote MCP (developer preview)

Google's official remote MCP endpoint is
`https://drivemcp.googleapis.com/mcp/v1`. Register it as a regular HTTPS MCP
server in Moor; it is **not** an API-to-MCP adapter. Registration alone does
not authorize access to any Drive data. The owner must enable the Drive MCP
Developer Preview, create a Google Cloud OAuth client with the AI-agent option,
and complete the per-server OAuth flow in Moor before starting the server and
assigning specific agents. Do not reuse Google Drive app connector credentials.
See [Google's official configuration instructions](https://developers.google.com/workspace/drive/api/guides/configure-mcp-server).

API-to-MCP separately supports arbitrary configured HTTPS REST endpoints and
requires an explicitly chosen API definition. The full owner-management
create/execute/delete lifecycle has a local HTTP provider integration test
(`http::adapter_e2e_tests`); that test does not substitute for validating the
owner's real external API and credentials.
