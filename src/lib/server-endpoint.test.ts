import { describe, expect, it } from "vite-plus/test";
import { displayServerEndpoint, isSensitiveServerEndpoint } from "./server-endpoint";

describe("server endpoint display", () => {
  it("hides Local Coder MCP path credentials", () => {
    const endpoint = "http://127.0.0.1:8788/mcp/private-bearer-token";
    expect(displayServerEndpoint(endpoint)).toBe("http://127.0.0.1:8788/mcp/[redacted]");
    expect(isSensitiveServerEndpoint(endpoint)).toBe(true);
    expect(displayServerEndpoint(endpoint)).not.toContain("private-bearer-token");
  });

  it("does not hide the standard Google Drive MCP API version", () => {
    const url = "https://drivemcp.googleapis.com/mcp/v1";
    expect(displayServerEndpoint(url)).toBe(url);
    expect(isSensitiveServerEndpoint(url)).toBe(false);
  });

  it("redacts query credentials and URL userinfo", () => {
    const visible = displayServerEndpoint("https://name:pass@example.com/mcp?token=abc&mode=read");
    expect(visible).not.toContain("pass");
    expect(visible).not.toContain("abc");
    expect(visible).toContain("mode=read");
  });

  it("keeps ordinary MCP URLs and flags invalid input", () => {
    expect(displayServerEndpoint("https://example.com/mcp")).toBe("https://example.com/mcp");
    expect(isSensitiveServerEndpoint("https://example.com/mcp")).toBe(false);
    expect(displayServerEndpoint("broken url")).toBe("[invalid endpoint URL]");
  });
});
