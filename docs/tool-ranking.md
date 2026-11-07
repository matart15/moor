# Moor tool search — Jev decisions only

`moor_search_tools` first gets the **profile-authorized** tool catalog and
performs local lexical matching. If **Jev Tool Ranking** is enabled and at
least two candidates match, Moor sends up to 40 authorized tool IDs, short
names/descriptions and the search query to the Jev **typed Decisions API**:

- Endpoint: `https://openrouter.ai/api/alpha/decisions`
- Fixed Jev model: `typesafe/jev-1.13` (matching Base's `assistantFlowJev/provider.ts`)
- Questions: `rank_1`, `rank_2`, `rank_3`, each a constrained `choice` among
  authorized tool IDs. Jev does not execute tools or change permissions.
- **No chat completions, general-purpose LLM model selection, or other LLM
  ranking fallback.** Invalid/failed Jev responses fall back to deterministic
  local ranking.
- Default result size: **3**. Clients can request up to 50 using `limit`,
  with the existing stable, profile-scoped pagination.

## Configuration

In Moor Dev **Settings → Advanced → Jev Tool Ranking**, turn ranking on
and store an OpenRouter API key using the existing masked input. The key remains
in macOS Keychain (`com.specdest.moor-dev.tool-ranking`, default account
`moor-openrouter`), not SQLite or an environment variable. OpenRouter is only
the transport for the Jev Decisions API, not a user-selected chat model.
Existing saved Keychain credentials and legacy settings continue to work;
legacy arbitrary `toolRankingModel` settings are ignored by the new ranker.

No requests include input schemas, per-server private instructions, credentials,
arguments, or disabled/unassigned/risk-blocked tools. Responses are validated
against the authorized shortlist. A duplicate rank is discarded, then remaining
authorized tools follow deterministic order. A five-minute, profile-scoped
ranked snapshot stabilizes cursor pagination. Network and parsing errors return
local results; no automatic switch to an LLM is permitted.

The **Test Jev** button in Settings triggers one explicit check against the
Decisions API with synthetic tools; it reports only success/failure. It does
not require the ranking toggle to be enabled. The test can incur an API charge.
Automated tests use mock response bodies, never real paid Jev requests.
