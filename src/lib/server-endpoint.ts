/** Avoid displaying bearer credentials embedded in MCP endpoint URLs. */
export function displayServerEndpoint(raw: string): string {
  try {
    const parsed = new URL(raw);
    let changed = false;
    if (parsed.username || parsed.password) {
      parsed.username = "";
      parsed.password = "";
      changed = true;
    }
    // Local Coder uses /mcp/<bearer-token> instead of an Authorization header.
    if (/^\/mcp\/(?!v\d+\/?$)[^/]+\/?$/.test(parsed.pathname)) {
      parsed.pathname = "/mcp/[redacted]";
      changed = true;
    }
    for (const [key] of parsed.searchParams) {
      if (/^(?:api[_-]?key|token|access[_-]?token|auth|authorization|secret|key)$/i.test(key)) {
        parsed.searchParams.set(key, "[redacted]");
        changed = true;
      }
    }
    return changed ? parsed.toString() : raw;
  } catch {
    return "[invalid endpoint URL]";
  }
}

export function isSensitiveServerEndpoint(raw: string): boolean {
  return displayServerEndpoint(raw) !== raw;
}
