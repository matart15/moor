import { useCallback, useEffect, useState } from "react";
import { api, apiDelete, apiPost, apiPut } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { ErrorBanner } from "@/components/shared/ErrorBanner";

type Adapter = {
  id: string;
  name: string;
  toolName: string;
  adapter: { kind: "api" | "cli" };
};

const API_EXAMPLE = {
  name: "Status API",
  toolName: "read_status",
  description: "Read status from a fixed HTTPS API",
  inputSchema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  riskLevel: "safe",
  adapter: {
    kind: "api",
    baseUrl: "https://status.example.com",
    path: "/v1/status",
    method: "GET",
    queryFields: {},
    bodyFields: [],
    timeoutMs: 3000,
    maxResponseBytes: 65536,
  },
};

/** Validate the UI's API-only boundary before sending the definition to Moor. */
export function parseApiDefinition(draft: string): Record<string, unknown> {
  const definition: unknown = JSON.parse(draft);
  if (
    typeof definition !== "object" ||
    definition === null ||
    !("adapter" in definition) ||
    typeof definition.adapter !== "object" ||
    definition.adapter === null ||
    !("kind" in definition.adapter) ||
    definition.adapter.kind !== "api"
  ) {
    throw new Error("Only fixed API adapters can be created here; CLI requires separate approval.");
  }
  return definition as Record<string, unknown>;
}

/** Owner-only API adapter editor. CLI definitions remain approval-gated. */
export function AdapterManager({ onChanged }: { onChanged: () => void }) {
  const [adapters, setAdapters] = useState<Adapter[]>([]);
  const [draft, setDraft] = useState(JSON.stringify(API_EXAMPLE, null, 2));
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credential, setCredential] = useState("");
  const [credentialSaved, setCredentialSaved] = useState(false);

  const reload = useCallback(async () => {
    setAdapters(await api<Adapter[]>("/api/adapters"));
  }, []);
  useEffect(() => {
    void reload().catch((cause) => setError(getErrorMessage(cause, "Cannot load adapters")));
  }, [reload]);

  const save = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const definition = parseApiDefinition(draft);
      if (editing) {
        await apiPut(`/api/adapters/${encodeURIComponent(editing)}`, definition);
      } else {
        await apiPost("/api/adapters", definition);
      }
      await reload();
      setEditing(null);
      setDraft(JSON.stringify(API_EXAMPLE, null, 2));
      onChanged();
    } catch (cause) {
      setError(getErrorMessage(cause, "Unable to save adapter"));
    } finally {
      setBusy(false);
    }
  };

  const saveCredential = async () => {
    if (busy || !credential.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const definition = parseApiDefinition(draft);
      const stored = await apiPost<{ credentialRef: string }>("/api/adapters/credentials", {
        secret: credential,
      });
      const adapter = definition.adapter as Record<string, unknown>;
      setDraft(
        JSON.stringify(
          {
            ...definition,
            adapter: { ...adapter, credentialRef: stored.credentialRef },
          },
          null,
          2,
        ),
      );
      setCredential("");
      setCredentialSaved(true);
    } catch (cause) {
      setError(getErrorMessage(cause, "Unable to save API credential"));
    } finally {
      setBusy(false);
    }
  };

  const edit = async (id: string) => {
    setError(null);
    try {
      const existing = await api<Record<string, unknown>>(
        `/api/adapters/${encodeURIComponent(id)}`,
      );
      const { id: _id, ...definition } = existing;
      void _id;
      setDraft(JSON.stringify(definition, null, 2));
      setEditing(id);
    } catch (cause) {
      setError(getErrorMessage(cause, "Unable to load adapter"));
    }
  };

  const remove = async (id: string) => {
    if (busy || !window.confirm("Delete this API adapter and its profile assignments?")) return;
    setBusy(true);
    setError(null);
    try {
      await apiDelete(`/api/adapters/${encodeURIComponent(id)}`);
      await reload();
      if (editing === id) setEditing(null);
      onChanged();
    } catch (cause) {
      setError(getErrorMessage(cause, "Unable to delete adapter"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>API-to-MCP adapters</CardTitle>
        <p className="text-xs text-[var(--fg-55)]">
          Register a fixed HTTPS API as a discoverable MCP tool. Moor validates URLs, arguments,
          profile access and risk policy. Existing CLI adapters are shown but not editable here.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <ErrorBanner message={error} />}
        {adapters.map((adapter) => (
          <div
            key={adapter.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--fg-10)] p-2"
          >
            <div className="min-w-0 flex-1 text-sm">
              <strong>{adapter.name}</strong>{" "}
              <span className="text-[var(--fg-55)]">
                ({adapter.adapter.kind}: {adapter.toolName})
              </span>
            </div>
            {adapter.adapter.kind === "api" && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void edit(adapter.id)}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void remove(adapter.id)}
                >
                  Delete
                </Button>
              </>
            )}
          </div>
        ))}
        <label htmlFor="api-adapter-definition" className="block text-sm font-medium">
          API adapter definition (JSON)
        </label>
        <Textarea
          id="api-adapter-definition"
          rows={14}
          spellCheck={false}
          className="font-mono text-xs"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="space-y-2">
          <label htmlFor="api-adapter-secret" className="block text-sm font-medium">
            API Bearer token (optional)
          </label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="api-adapter-secret"
              type="password"
              autoComplete="off"
              placeholder="Token is stored in the secure credential store"
              value={credential}
              onChange={(event) => setCredential(event.target.value)}
              className="min-w-[200px] flex-1"
            />
            <Button
              variant="outline"
              disabled={busy || !credential.trim()}
              onClick={() => void saveCredential()}
            >
              Save token to Keychain
            </Button>
          </div>
          {credentialSaved && (
            <p role="status" className="text-xs text-[var(--fg-55)]">
              Credential reference inserted in JSON. Save the adapter definition to use it.
            </p>
          )}
        </div>
        <div className="flex gap-2 justify-end">
          {editing && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setDraft(JSON.stringify(API_EXAMPLE, null, 2));
              }}
            >
              Cancel edit
            </Button>
          )}
          <Button disabled={busy} onClick={() => void save()}>
            {editing ? "Save changes" : "Create API tool"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
