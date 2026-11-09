import { HealthSettings } from "@/components/shared/HealthSettings";
import { UpdateCheck } from "@/components/shared/UpdateCheck";
import { useTranslation } from "@/contexts/LocaleContext";
import { useState, useEffect, useCallback } from "react";
import { cn, getErrorMessage } from "@/lib/utils";
import { buildApiHeaders, getApiRuntime } from "@/lib/api/runtime";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorBanner } from "@/components/shared/ErrorBanner";
import { useSettings } from "@/hooks/useSettings";
import { useProfiles } from "@/hooks/useProfiles";
import { useServerAuthorization } from "@/hooks/useServerAuthorization";
import { useLockedMutation } from "@/hooks/useLockedMutation";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { Cog, Palette, Wrench, AlertTriangle, Eye, EyeOff, ExternalLink } from "lucide-react";
import type { GeneralSettings, SettingsGroup, SidecarInfo, LocalePreference } from "@moor/types";
import { CopyButton } from "@/components/shared/CopyButton";
import {
  getAdvancedPortStatus,
  getPortBannerState,
  getSettingsPageLoadState,
  parseIdleTtlSecondsInput,
  parseTimeoutSecondsInput,
  type TimeoutSecondsInputState,
} from "./settings-state";

declare const __APP_VERSION__: string;

// --- Reusable Setting Row ---

interface SettingRowProps {
  label: string;
  description?: string;
  children: React.ReactNode;
}

function SettingRow({ label, description, children }: SettingRowProps) {
  const { text } = useTranslation();
  return (
    <div className="flex items-center justify-between py-3.5 px-4">
      <div className="flex-1 min-w-0 mr-4">
        <p className="font-headline text-sm text-cursor-dark">{text(label)}</p>
        {description && (
          <p className="font-body text-xs text-[var(--fg-45)] mt-0.5">{text(description)}</p>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

interface TimeoutSettingRowProps {
  label: string;
  description: string;
  milliseconds: number;
  bounds: { min: number; max: number };
  parse: (value: string) => TimeoutSecondsInputState;
  errorId: string;
  applyPending: boolean;
  onApply: (parsed: TimeoutSecondsInputState) => void;
}

// 所有秒制数值设置共用一份实现；新字段只加一行描述符，不再是又一份 JSX 拷贝。
function TimeoutSettingRow({
  label,
  description,
  milliseconds,
  bounds,
  parse,
  errorId,
  applyPending,
  onApply,
}: TimeoutSettingRowProps) {
  const { t } = useTranslation();
  const [local, setLocal] = useState(String(milliseconds / 1000));
  const parsed = parse(local);

  useEffect(() => {
    setLocal(String(milliseconds / 1000));
  }, [milliseconds]);

  return (
    <SettingRow label={label} description={description}>
      <div className="flex flex-col items-end gap-1">
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={bounds.min}
            max={bounds.max}
            step={1}
            value={local}
            aria-invalid={!parsed.valid}
            aria-describedby={parsed.valid ? undefined : errorId}
            onChange={(e) => setLocal(e.target.value)}
            className="w-20 h-8 text-center text-xs"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={!parsed.valid || applyPending}
            onClick={() => onApply(parsed)}
          >
            {t("Apply")}
          </Button>
        </div>
        {!parsed.valid && (
          <p id={errorId} className="font-body text-[11px] text-error-warm">
            {t("Enter a whole number between {min} and {max}.", bounds)}
          </p>
        )}
      </div>
    </SettingRow>
  );
}

// --- Restart Banner ---

function RestartBanner({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex items-start gap-3 bg-cursor-orange/10 border border-cursor-orange/20 rounded-xl px-4 py-3">
      <AlertTriangle className="h-4 w-4 text-cursor-orange shrink-0 mt-0.5" />
      <div className="min-w-0 space-y-0.5">
        <p className="font-headline text-sm text-cursor-dark">{title}</p>
        <p className="font-body text-xs text-[var(--fg-55)]">{message}</p>
      </div>
    </div>
  );
}

// --- Group Nav Item ---

interface GroupNavItemProps {
  icon: React.ElementType;
  label: string;
  active: boolean;
  onClick: () => void;
}

function GroupNavItem({ icon: Icon, label, active, onClick }: GroupNavItemProps) {
  const { text } = useTranslation();
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 w-full px-3 py-2 rounded-lg font-headline text-sm transition-all duration-200",
        active
          ? "bg-surface-400 text-cursor-dark font-medium"
          : "text-[var(--fg-55)] hover:bg-[var(--fg-06)] hover:text-cursor-dark",
      )}
    >
      <Icon className="h-4 w-4" />
      {text(label)}
    </button>
  );
}

// --- Settings Sections ---

function GeneralSection({ onError }: { onError: (message: string | null) => void }) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();

  const handleSwitch = useCallback(
    async (key: keyof GeneralSettings, value: boolean) => {
      const general: Partial<GeneralSettings> = { [key]: value };
      try {
        onError(null);
        await updateSettings({ general });
      } catch (err) {
        onError(getErrorMessage(err, "Failed to update runtime settings"));
      }
    },
    [onError, updateSettings],
  );

  return (
    <Card>
      <CardContent className="p-2 divide-y divide-[var(--fg-06)]">
        <SettingRow
          label={t("Auto-start on Login")}
          description={t("Launch Moor automatically when you log in")}
        >
          <Switch
            checked={settings.general.autoStartOnLogin}
            onCheckedChange={(v) => void handleSwitch("autoStartOnLogin", v)}
          />
        </SettingRow>
        <SettingRow
          label={t("Auto-start Servers on Launch")}
          description={t("Automatically start servers marked as auto-start when Moor opens")}
        >
          <Switch
            checked={settings.general.autoStartServersOnLaunch}
            onCheckedChange={(v) => void handleSwitch("autoStartServersOnLaunch", v)}
          />
        </SettingRow>
        <SettingRow
          label={t("Minimize to Tray on Close")}
          description={t("Keep Moor running in the system tray when the window is closed")}
        >
          <Switch
            checked={settings.general.minimizeToTrayOnClose}
            onCheckedChange={(v) => void handleSwitch("minimizeToTrayOnClose", v)}
          />
        </SettingRow>
        <SettingRow
          label={t("Hide Dock Icon on Close")}
          description={t("Hide the macOS Dock icon after the window is closed")}
        >
          <Switch
            checked={settings.general.hideDockIconOnClose}
            disabled={!settings.general.minimizeToTrayOnClose}
            onCheckedChange={(v) => void handleSwitch("hideDockIconOnClose", v)}
          />
        </SettingRow>
        <SettingRow
          label={t("Show Window on Launch")}
          description={t("Display the main window when Moor starts")}
        >
          <Switch
            checked={settings.general.showWindowOnLaunch}
            disabled={!settings.general.minimizeToTrayOnClose}
            onCheckedChange={(v) => void handleSwitch("showWindowOnLaunch", v)}
          />
        </SettingRow>
        {!settings.general.minimizeToTrayOnClose && (
          <p className="px-4 py-2 font-body text-xs text-[var(--fg-35)]">
            {t('Enable "Minimize to Tray on Close" to configure window visibility on launch')}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function AppearanceSection({ onError }: { onError: (message: string | null) => void }) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();

  const handleThemeChange = useCallback(
    async (value: string) => {
      try {
        onError(null);
        await updateSettings({ appearance: { theme: value as "light" | "dark" | "system" } });
      } catch (err) {
        onError(getErrorMessage(err, "Failed to update theme"));
      }
    },
    [onError, updateSettings],
  );

  return (
    <Card>
      <CardContent className="p-2">
        <div className="flex items-center justify-between py-3.5 px-4">
          <div className="flex-1 min-w-0 mr-4">
            <p className="font-headline text-sm text-cursor-dark">{t("Theme")}</p>
            <p className="font-body text-xs text-[var(--fg-45)] mt-0.5">
              {t("Choose the application appearance")}
            </p>
          </div>
          <Tabs
            value={settings.appearance.theme}
            onValueChange={(v) => void handleThemeChange(v)}
            tabs={[
              { value: "light", label: t("Light") },
              { value: "dark", label: t("Dark") },
              { value: "system", label: t("System") },
            ]}
          />
        </div>
        <SettingRow label={t("Language")} description={t("Choose the interface and tray language")}>
          <Tabs
            value={settings.appearance.locale ?? "system"}
            tabs={[
              { value: "system", label: t("System") },
              { value: "zh-CN", label: "简体中文" },
              { value: "en", label: "English" },
            ]}
            onValueChange={(value) => {
              onError(null);
              void updateSettings({ appearance: { locale: value as LocalePreference } }).catch(
                (error) => onError(getErrorMessage(error)),
              );
            }}
          />
        </SettingRow>
      </CardContent>
    </Card>
  );
}

function AdvancedSection({
  runtimeInfo,
  onError,
  onPortApplied,
  onLanAccessApplied,
}: {
  runtimeInfo: SidecarInfo | null;
  onError: (message: string | null) => void;
  onPortApplied: (port: number) => void;
  onLanAccessApplied: () => void;
}) {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const { profiles } = useProfiles();
  const baseAuthorization = useServerAuthorization("base_oauth_connector", true);
  const [baseAuthorizing, setBaseAuthorizing] = useState(false);
  const [localRetention, setLocalRetention] = useState(String(settings.advanced.logRetentionDays));
  const [localPort, setLocalPort] = useState(String(settings.advanced.sidecarPort));
  const [tokenVisible, setTokenVisible] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState(settings.bridge.deploymentUrl);
  const [baseMcpUrl, setBaseMcpUrl] = useState(settings.bridge.baseMcpUrl);
  const [bridgeSecret, setBridgeSecret] = useState("");
  const [bridgeStatus, setBridgeStatus] = useState("Not configured");
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [bridgeLastConnected, setBridgeLastConnected] = useState<number | null>(null);
  const [bridgeFailures, setBridgeFailures] = useState(0);
  const [secretConfigured, setSecretConfigured] = useState(false);
  const [bridgeSaving, setBridgeSaving] = useState(false);
  const [rankingRef, setRankingRef] = useState(settings.advanced.toolRankingCredentialRef);
  const [rankingTimeout, setRankingTimeout] = useState(
    String(settings.advanced.toolRankingTimeoutMs),
  );
  const [rankingSaving, setRankingSaving] = useState(false);
  const [rankingKey, setRankingKey] = useState("");
  const [rankingKeySaving, setRankingKeySaving] = useState(false);
  const [jevTesting, setJevTesting] = useState(false);
  const [jevTestResult, setJevTestResult] = useState<string | null>(null);
  const [rankingKeyStatus, setRankingKeyStatus] = useState<{
    configured: boolean;
    reference: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const runtime = await getApiRuntime();
        const response = await fetch(`${runtime.baseUrl}/api/settings/tool-ranking/credential`, {
          headers: buildApiHeaders(runtime),
        });
        if (!response.ok) throw new Error("Could not load Keychain status");
        const status = (await response.json()) as { configured: boolean; reference: string };
        if (active) setRankingKeyStatus(status);
      } catch {
        if (active) setRankingKeyStatus(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [settings.advanced.toolRankingCredentialRef]);
  const testJev = async () => {
    setJevTesting(true);
    setJevTestResult(null);
    try {
      const runtime = await getApiRuntime();
      const response = await fetch(`${runtime.baseUrl}/api/settings/tool-ranking/test`, {
        method: "POST",
        headers: buildApiHeaders(runtime),
      });
      if (!response.ok) throw new Error("Jev connectivity test failed");
      const result = (await response.json()) as { connected: boolean };
      setJevTestResult(
        result.connected
          ? "Jev Decisions API connected and returned valid typed tool choices."
          : "Jev test failed. Check the Keychain API key, network access, and timeout.",
      );
    } catch (error) {
      setJevTestResult(getErrorMessage(error, "Jev connectivity test failed"));
    } finally {
      setJevTesting(false);
    }
  };

  const saveRankingKey = async () => {
    setRankingKeySaving(true);
    onError(null);
    try {
      const runtime = await getApiRuntime();
      const response = await fetch(`${runtime.baseUrl}/api/settings/tool-ranking/credential`, {
        method: "POST",
        headers: buildApiHeaders(runtime),
        body: JSON.stringify({
          apiKey: rankingKey.trim(),
          reference: rankingRef.trim() || "moor-openrouter",
        }),
      });
      if (!response.ok) throw new Error("Unable to save OpenRouter API key to Keychain");
      const status = (await response.json()) as { configured: boolean; reference: string };
      setRankingKey("");
      setRankingRef(status.reference);
      setRankingKeyStatus(status);
    } catch (error) {
      onError(getErrorMessage(error, "Unable to save OpenRouter API key to Keychain"));
    } finally {
      setRankingKeySaving(false);
    }
  };
  useEffect(() => {
    setRankingRef(settings.advanced.toolRankingCredentialRef);
    setRankingTimeout(String(settings.advanced.toolRankingTimeoutMs));
  }, [settings.advanced.toolRankingCredentialRef, settings.advanced.toolRankingTimeoutMs]);
  const saveRanking = async () => {
    setRankingSaving(true);
    onError(null);
    try {
      await updateSettings({
        advanced: {
          toolRankingCredentialRef: rankingRef.trim(),
          toolRankingTimeoutMs: Number(rankingTimeout),
        },
      });
    } catch (error) {
      onError(getErrorMessage(error, "Unable to update tool ranking"));
    } finally {
      setRankingSaving(false);
    }
  };
  const [observedAgents, setObservedAgents] = useState<Array<{ userId: string; clientId: string }>>(
    [],
  );
  useEffect(() => {
    setBridgeUrl(settings.bridge.deploymentUrl);
    setBaseMcpUrl(settings.bridge.baseMcpUrl);
  }, [settings.bridge.deploymentUrl, settings.bridge.baseMcpUrl]);

  const refreshBridgeStatus = useCallback(async () => {
    const runtime = await getApiRuntime();
    const response = await fetch(`${runtime.baseUrl}/api/bridge`, {
      headers: buildApiHeaders(runtime),
    });
    if (!response.ok) throw new Error("Could not load bridge status");
    const result = (await response.json()) as {
      connection: string;
      secretConfigured: boolean;
      lastConnectedAtMs: number | null;
      lastError: string | null;
      consecutiveFailures: number;
      observedAgents: Array<{ userId: string; clientId: string }>;
    };
    setBridgeStatus(result.connection);
    setSecretConfigured(result.secretConfigured);
    setBridgeError(result.lastError);
    setBridgeLastConnected(result.lastConnectedAtMs);
    setBridgeFailures(result.consecutiveFailures);
    setObservedAgents(result.observedAgents ?? []);
  }, []);
  useEffect(() => {
    const refresh = () =>
      void refreshBridgeStatus().catch(() => setBridgeStatus("Status unavailable"));
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
  }, [refreshBridgeStatus]);

  const saveBridge = async () => {
    setBridgeSaving(true);
    onError(null);
    try {
      if (bridgeSecret) {
        const runtime = await getApiRuntime();
        const response = await fetch(`${runtime.baseUrl}/api/bridge/secret`, {
          method: "POST",
          headers: buildApiHeaders(runtime),
          body: JSON.stringify({ secret: bridgeSecret }),
        });
        if (!response.ok) throw new Error("Unable to save connection secret");
        setBridgeSecret("");
      }
      await updateSettings({
        bridge: {
          deploymentUrl: bridgeUrl.trim(),
          baseMcpUrl: baseMcpUrl.trim(),
          enabled: settings.bridge.enabled,
        },
      });
      await refreshBridgeStatus();
    } catch (err) {
      onError(getErrorMessage(err, "Failed to configure Base bridge"));
    } finally {
      setBridgeSaving(false);
    }
  };

  const portStatus = getAdvancedPortStatus({
    runtimeInfo,
    configuredPort: settings.advanced.sidecarPort,
  });

  useEffect(() => {
    setLocalRetention(String(settings.advanced.logRetentionDays));
    setLocalPort(String(settings.advanced.sidecarPort));
  }, [settings.advanced.logRetentionDays, settings.advanced.sidecarPort]);

  const applyRetention = useLockedMutation(
    async (days: number) => {
      await updateSettings({ advanced: { logRetentionDays: days } });
    },
    {
      onMutate: () => onError(null),
      onError: (err) => onError(getErrorMessage(err, "Failed to update log retention")),
    },
  );

  const applyPort = useLockedMutation(
    async (port: number) => {
      await updateSettings({ advanced: { sidecarPort: port } });
    },
    {
      onMutate: () => onError(null),
      onError: (err) => onError(getErrorMessage(err, "Failed to update sidecar port")),
      // onSuccess 首参是 mutation 返回值(void),端口在第二参 variables
      onSuccess: (_data, port) => onPortApplied(port),
    },
  );

  const toggleLanAccess = async (value: boolean) => {
    try {
      onError(null);
      await updateSettings({ advanced: { allowLanMcpAccess: value } });
      onLanAccessApplied();
    } catch (err) {
      onError(getErrorMessage(err, "Failed to update LAN MCP access"));
    }
  };

  type TimeoutKey = "mcpRequestTimeoutMs" | "mcpServerStartTimeoutMs" | "mcpSessionIdleTtlMs";

  const timeoutFields = [
    {
      key: "mcpRequestTimeoutMs",
      label: t("Request Timeout"),
      description: t(
        "Timeout for MCP JSON-RPC requests in seconds (5-300). Applies to the next MCP request.",
      ),
      bounds: { min: 5, max: 300 },
      parse: parseTimeoutSecondsInput,
      errorId: "request-timeout-error",
    },
    {
      key: "mcpServerStartTimeoutMs",
      label: t("Server Start Timeout"),
      description: t(
        "Total startup wait for MCP servers in seconds (5-300). Applies to the next server start.",
      ),
      bounds: { min: 5, max: 300 },
      parse: parseTimeoutSecondsInput,
      errorId: "server-start-timeout-error",
    },
    {
      key: "mcpSessionIdleTtlMs",
      label: t("Session Idle TTL"),
      description: t(
        "Idle expiry for MCP sessions in seconds (300-86400). Idle clients re-initialize on their next request.",
      ),
      bounds: { min: 300, max: 86400 },
      parse: parseIdleTtlSecondsInput,
      errorId: "session-idle-ttl-error",
    },
  ] as const satisfies {
    key: TimeoutKey;
    label: string;
    description: string;
    bounds: { min: number; max: number };
    parse: (value: string) => TimeoutSecondsInputState;
    errorId: string;
  }[];

  const applyTimeout = useLockedMutation(
    async (input: { key: TimeoutKey; milliseconds: number; label: string }) => {
      await updateSettings({ advanced: { [input.key]: input.milliseconds } });
    },
    {
      onMutate: () => onError(null),
      onError: (err, input) => onError(getErrorMessage(err, `Failed to update ${input.label}`)),
    },
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 space-y-3">
          <p className="font-headline text-sm text-cursor-dark">Base OAuth Connector</p>
          <p className="font-body text-xs text-[var(--fg-45)]">
            Outbound Convex realtime connection. No Mac ports are exposed.
          </p>
          <Input
            aria-label="Base Convex deployment URL"
            placeholder="https://your-deployment.convex.cloud"
            value={bridgeUrl}
            onChange={(e) => setBridgeUrl(e.target.value)}
          />
          <Input
            aria-label="Base MCP OAuth endpoint"
            placeholder="https://your-base-deployment.convex.site/mcp"
            value={baseMcpUrl}
            onChange={(e) => setBaseMcpUrl(e.target.value)}
          />
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm">Moor-managed OAuth pairing</p>
              <p className="text-xs text-[var(--fg-45)]">
                Authenticates Moor to Base without exposing Base as a third-party tool provider.
              </p>
            </div>
            <Switch
              checked={settings.bridge.paired}
              onCheckedChange={(paired) =>
                void updateSettings({ bridge: { paired } }).catch((err) =>
                  onError(getErrorMessage(err, "Failed to change pairing mode")),
                )
              }
            />
          </div>
          {settings.bridge.paired && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs" role="status">
                Base OAuth: {baseAuthorization.authorization?.state ?? "Not configured"}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={!settings.bridge.baseMcpUrl || baseAuthorizing}
                onClick={async () => {
                  setBaseAuthorizing(true);
                  onError(null);
                  try {
                    await baseAuthorization.start();
                  } catch (error) {
                    onError(getErrorMessage(error, "Failed to authorize Base"));
                  } finally {
                    setBaseAuthorizing(false);
                  }
                }}
              >
                Authorize Base
              </Button>
            </div>
          )}
          {!settings.bridge.paired && (
            <Input
              aria-label="Connection Secret"
              type="password"
              placeholder={
                secretConfigured
                  ? "Secret saved in macOS Keychain"
                  : "Connection secret (32+ characters)"
              }
              value={bridgeSecret}
              onChange={(e) => setBridgeSecret(e.target.value)}
            />
          )}
          {settings.bridge.paired && (
            <div className="space-y-2">
              <p className="text-xs text-[var(--fg-45)]">
                Agent identities appear after their first request to Base. Assign each client to a
                Moor profile; unknown agents are denied.
              </p>
              {observedAgents.map(({ userId, clientId }) => {
                const key = `${userId}:${clientId}`;
                return (
                  <div key={key} className="flex gap-2 items-center">
                    <span className="text-xs break-all flex-1" title={key}>
                      {clientId}
                    </span>
                    <select
                      aria-label={`Moor profile for ${clientId}`}
                      className="border rounded p-2 text-xs bg-transparent"
                      value={settings.bridge.agentProfiles[key] ?? ""}
                      onChange={(event) => {
                        const next = { ...settings.bridge.agentProfiles };
                        if (event.target.value) next[key] = event.target.value;
                        else delete next[key];
                        void updateSettings({ bridge: { agentProfiles: next } }).catch((err) =>
                          onError(getErrorMessage(err, "Unable to assign agent profile")),
                        );
                      }}
                    >
                      <option value="">Denied</option>
                      {profiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>
                          {profile.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs" role="status">
              Status: {bridgeStatus}
            </span>
            <div className="flex items-center gap-2">
              <Switch
                checked={settings.bridge.enabled}
                onCheckedChange={(value) =>
                  void updateSettings({ bridge: { enabled: value } }).catch((err) =>
                    onError(getErrorMessage(err, "Failed to enable connector")),
                  )
                }
              />
              <Button size="sm" disabled={bridgeSaving} onClick={() => void saveBridge()}>
                Save
              </Button>
            </div>
          </div>
          {bridgeStatus === "Disconnected" && bridgeError && (
            <p className="text-xs text-error-warm" role="alert">
              {bridgeError} ({bridgeFailures} consecutive failures). Retrying automatically.
            </p>
          )}
          {bridgeLastConnected && (
            <p className="text-xs text-[var(--fg-45)]">
              Last connected: {new Date(bridgeLastConnected).toLocaleString()}
            </p>
          )}
          <p className="text-xs text-[var(--fg-45)]">
            Connection status refreshes every 10 seconds. Restart Moor after changing the deployment
            URL or pairing mode. Connection secrets are never displayed.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-2 divide-y divide-[var(--fg-06)]">
          <SettingRow
            label="Jev Tool Ranking"
            description="Uses Jev typed decisions to rank authorized tools; no chat LLM. Returns 3 tools by default. Disabled by default."
          >
            <Switch
              checked={settings.advanced.toolRankingEnabled}
              onCheckedChange={(v) =>
                void updateSettings({ advanced: { toolRankingEnabled: v } }).catch((error) =>
                  onError(getErrorMessage(error, "Unable to toggle tool ranking")),
                )
              }
            />
          </SettingRow>
          <div className="px-4 py-3 space-y-2">
            <p className="text-xs text-[var(--fg-45)]">
              Jev model: typesafe/jev-1.13 (fixed). Save your OpenRouter API key in macOS Keychain
              to access Jev Decisions API. No general-purpose LLM is used. Ranking remains disabled
              until you enable it.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <Input
                aria-label="Keychain credential reference"
                placeholder="Keychain credential reference"
                value={rankingRef}
                onChange={(event) => setRankingRef(event.target.value)}
              />
              <Input
                aria-label="Ranking timeout (milliseconds)"
                type="number"
                min={1000}
                max={8000}
                value={rankingTimeout}
                onChange={(event) => setRankingTimeout(event.target.value)}
              />
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <Input
                aria-label="OpenRouter API key"
                type="password"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="OpenRouter API key (stored in Keychain)"
                value={rankingKey}
                onChange={(event) => setRankingKey(event.target.value)}
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={!rankingKey.trim() || rankingKeySaving || rankingSaving}
                onClick={() => void saveRankingKey()}
              >
                Save API key
              </Button>
            </div>
            <p role="status" className="text-xs text-[var(--fg-45)]">
              {rankingKeyStatus
                ? rankingKeyStatus.configured
                  ? `API key saved in Keychain (account: ${rankingKeyStatus.reference})`
                  : `No API key saved in Keychain (account: ${rankingKeyStatus.reference})`
                : "Keychain status unavailable"}
            </p>
            <div className="flex flex-wrap items-center gap-2 justify-end">
              {jevTestResult && (
                <p role="status" className="text-xs text-[var(--fg-55)] flex-1">
                  {jevTestResult}
                </p>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={jevTesting || rankingKeySaving}
                onClick={() => void testJev()}
              >
                {jevTesting ? "Testing Jev..." : "Test Jev"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={rankingSaving || rankingKeySaving}
                onClick={() => void saveRanking()}
              >
                {t("Apply")}
              </Button>
            </div>
          </div>
          <HealthSettings onError={onError} />
          <SettingRow
            label={t("Log Retention")}
            description={t("Number of days to keep audit logs (0 for unlimited)")}
          >
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                max={365}
                value={localRetention}
                onChange={(e) => setLocalRetention(e.target.value)}
                className="w-20 h-8 text-center text-xs"
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={applyRetention.pending}
                onClick={() => void applyRetention.mutate(Number(localRetention))}
              >
                {t("Apply")}
              </Button>
            </div>
          </SettingRow>
          <SettingRow
            label={t("Audit Logging")}
            description={t("Record tool calls in the audit log")}
          >
            <Switch
              checked={settings.advanced.enableAuditLogging}
              onCheckedChange={(v) => void updateSettings({ advanced: { enableAuditLogging: v } })}
            />
          </SettingRow>
          <SettingRow
            label={t("Allow LAN MCP Access")}
            description={t(
              "Expose /mcp on all interfaces for WSL2/LAN clients; /api stays loopback-only (requires restart)",
            )}
          >
            <Switch
              checked={settings.advanced.allowLanMcpAccess}
              onCheckedChange={(v) => void toggleLanAccess(v)}
            />
          </SettingRow>
          {timeoutFields.map((field) => (
            <TimeoutSettingRow
              key={field.key}
              label={field.label}
              description={field.description}
              milliseconds={settings.advanced[field.key]}
              bounds={field.bounds}
              parse={field.parse}
              errorId={field.errorId}
              applyPending={applyTimeout.pending}
              onApply={(parsed) => {
                if (parsed.valid) {
                  void applyTimeout.mutate({
                    key: field.key,
                    milliseconds: parsed.milliseconds,
                    label: field.label,
                  });
                }
              }}
            />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-2 divide-y divide-[var(--fg-06)]">
          <div>
            <SettingRow
              label={t("Sidecar Port")}
              description={t("Port for the Moor API server (requires restart)")}
            >
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1024}
                  max={65535}
                  value={localPort}
                  onChange={(e) => setLocalPort(e.target.value)}
                  className="w-24 h-8 text-center text-xs"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={applyPort.pending}
                  onClick={() => void applyPort.mutate(Number(localPort))}
                >
                  {t("Apply")}
                </Button>
              </div>
            </SettingRow>
            {portStatus?.kind === "mismatch" && (
              <p className="px-4 pb-3 -mt-1 font-body text-xs text-[var(--fg-45)]">
                {t(
                  "Currently running on port {current}; configured for port {configured}. The configured port may already be used by another Moor instance.",
                  { current: portStatus.currentPort, configured: portStatus.configuredPort },
                )}
              </p>
            )}
          </div>
          <div className="py-3.5 px-4">
            <div className="flex items-center justify-between mb-2">
              <div className="flex-1 min-w-0 mr-4">
                <p className="font-headline text-sm text-cursor-dark">{t("API Token")}</p>
                <p className="font-body text-xs text-[var(--fg-45)] mt-0.5">
                  {t("Authentication token for the Moor API")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 font-mono text-xs bg-surface-100 px-3 py-2 rounded-lg truncate">
                {runtimeInfo
                  ? tokenVisible
                    ? runtimeInfo.apiToken
                    : "•".repeat(20)
                  : t("Loading...")}
              </code>
              <Button variant="ghost" size="icon" onClick={() => setTokenVisible(!tokenVisible)}>
                {tokenVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              {runtimeInfo && <CopyButton text={runtimeInfo.apiToken} />}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-headline text-sm text-cursor-dark">Moor v{__APP_VERSION__}</p>
              <p className="font-body text-xs text-[var(--fg-40)]">{t("MCP Gateway Manager")}</p>
            </div>
            <a
              href="https://github.com/varandrew/moor"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--fg-40)] hover:text-cursor-dark transition-colors"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
          <UpdateCheck />
        </CardContent>
      </Card>
    </div>
  );
}

// --- Main Settings Page ---

const groups: { key: SettingsGroup; label: string; icon: React.ElementType }[] = [
  { key: "general", label: "General", icon: Cog },
  { key: "appearance", label: "Appearance", icon: Palette },
  { key: "advanced", label: "Advanced", icon: Wrench },
];

export function SettingsPage() {
  const { t } = useTranslation();
  const [activeGroup, setActiveGroup] = useState<SettingsGroup>("general");
  const [runtimeInfo, setRuntimeInfo] = useState<SidecarInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [portChangeApplied, setPortChangeApplied] = useState(false);
  const [lanAccessChangeApplied, setLanAccessChangeApplied] = useState(false);
  const { settings, isLoading, isError, error, resetSettings } = useSettings();
  const loadState = getSettingsPageLoadState({ isLoading, isError, error });
  const portBannerState = loadState.canRenderControls
    ? getPortBannerState({
        runtimeInfo,
        configuredPort: settings.advanced.sidecarPort,
        portChangeApplied,
      })
    : null;

  const refreshRuntimeInfo = useCallback(async () => {
    setRuntimeInfo(await getApiRuntime());
  }, []);

  useEffect(() => {
    void refreshRuntimeInfo().catch(() => {});
  }, [refreshRuntimeInfo]);

  const handleReset = async () => {
    if (!window.confirm("Reset all settings to their default values?")) return;
    try {
      setErrorMessage(null);
      await resetSettings();
      await refreshRuntimeInfo();
      setPortChangeApplied(false);
      setLanAccessChangeApplied(false);
    } catch (err) {
      setErrorMessage(getErrorMessage(err, "Failed to reset settings"));
    }
  };

  if (loadState.kind === "loading") {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 rounded-full border-2 border-surface-300 border-t-cursor-orange animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title={t("Settings")}
        subtitle={t("Configure Moor to your preferences")}
        action={
          loadState.canRenderControls ? (
            <Button variant="outline" size="sm" onClick={handleReset}>
              {t("Reset to Defaults")}
            </Button>
          ) : undefined
        }
      />

      {loadState.kind === "error" && <ErrorBanner message={loadState.message} />}
      {portBannerState?.kind === "restart" && (
        <RestartBanner
          title={t("Port changes require reopening Moor")}
          message={t("Quit and reopen Moor to apply the configured port.")}
        />
      )}
      {lanAccessChangeApplied && (
        <RestartBanner
          title={t("LAN access changes require reopening Moor")}
          message={t("Quit and reopen Moor to apply the new network binding.")}
        />
      )}
      {errorMessage && <ErrorBanner message={errorMessage} />}

      {loadState.canRenderControls && (
        <div className="flex gap-6">
          <nav className="w-44 shrink-0 space-y-0.5">
            {groups.map(({ key, label, icon }) => (
              <GroupNavItem
                key={key}
                icon={icon}
                label={label}
                active={activeGroup === key}
                onClick={() => setActiveGroup(key)}
              />
            ))}
          </nav>

          <div className="flex-1 min-w-0">
            {activeGroup === "general" && <GeneralSection onError={setErrorMessage} />}
            {activeGroup === "appearance" && <AppearanceSection onError={setErrorMessage} />}
            {activeGroup === "advanced" && (
              <AdvancedSection
                runtimeInfo={runtimeInfo}
                onError={setErrorMessage}
                onLanAccessApplied={() => setLanAccessChangeApplied(true)}
                onPortApplied={(nextPort) =>
                  setPortChangeApplied(runtimeInfo !== null && runtimeInfo.port !== nextPort)
                }
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
