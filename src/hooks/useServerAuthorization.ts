import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AuthorizationClientInput,
  AuthorizationStart,
  RevocationResult,
  ServerAuthorization,
} from "@moor/types";
import { api, apiDelete, apiPost, apiPut } from "@/lib/api/client";
import { useSSEEvent } from "@/contexts/SSEContext";
import { open } from "@tauri-apps/plugin-shell";
import { isTauriRuntime } from "@/lib/tauri";

export function useServerAuthorization(serverId?: string, baseConnector = false) {
  const authorizationPath = baseConnector
    ? "/api/bridge/authorization"
    : `/api/servers/${encodeURIComponent(serverId!)}/authorization`;
  const client = useQueryClient();
  const queryKey = ["server-authorization", serverId, baseConnector] as const;
  const query = useQuery({
    queryKey,
    enabled: Boolean(serverId),
    queryFn: ({ signal }) =>
      api<ServerAuthorization>(authorizationPath, {
        signal,
      }),
  });

  useSSEEvent("server:authorization", (snapshot) => {
    if (snapshot.serverId === serverId) client.setQueryData(queryKey, snapshot);
  });

  const registerClient = async (input: AuthorizationClientInput) => {
    const snapshot = await apiPut<ServerAuthorization>(`${authorizationPath}/client`, input);
    client.setQueryData(queryKey, snapshot);
  };

  const start = async (clientId?: string) => {
    const started = await apiPost<AuthorizationStart>(`${authorizationPath}/start`, { clientId });
    if (isTauriRuntime()) await open(started.authorizationUrl);
    else window.open(started.authorizationUrl, "_blank", "noopener,noreferrer");
  };

  const revoke = async () => {
    const result = await apiDelete<RevocationResult>(authorizationPath);
    client.setQueryData(queryKey, result.snapshot);
    return result;
  };

  return { authorization: query.data, ...query, registerClient, start, revoke };
}
