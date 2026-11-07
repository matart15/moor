import { describe, expect, it, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { AdapterManager, parseApiDefinition } from "./AdapterManager";

vi.mock("@/lib/api/client", () => ({
  api: vi.fn(async () => []),
  apiDelete: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
}));

describe("API adapter management", () => {
  it("exposes an API-only editor on the Servers screen", () => {
    const markup = renderToStaticMarkup(<AdapterManager onChanged={() => undefined} />);
    expect(markup).toContain("API-to-MCP adapters");
    expect(markup).toContain("Create API tool");
    expect(markup).toContain("adapter-definition");
  });

  it("allows valid API JSON but refuses CLI or malformed definitions", () => {
    expect(parseApiDefinition('{"adapter":{"kind":"api"}}').adapter).toEqual({ kind: "api" });
    expect(() => parseApiDefinition('{"adapter":{"kind":"cli"}}')).toThrow(
      "CLI requires separate approval",
    );
    expect(() => parseApiDefinition("[]")).toThrow();
    expect(() => parseApiDefinition("not json")).toThrow();
  });
});
