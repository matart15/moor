import { useServerHealth } from "@/hooks/useServerHealth";
import type { ServerHealth } from "@moor/types";
import { useTranslation } from "@/contexts/LocaleContext";
import { useCallback, useMemo, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorBanner } from "@/components/shared/ErrorBanner";
import { ServerCard } from "@/components/servers/ServerCard";
import { PageHeader } from "@/components/shared/PageHeader";
import { PageLoading } from "@/components/shared/PageLoading";
import { useServers } from "@/hooks/useServers";
import { useConfigImport } from "@/hooks/useConfigImport";
import { FileJson, GripVertical, Plus, RefreshCw, ScanSearch, Search } from "lucide-react";
import { cn, getErrorMessage } from "@/lib/utils";
import { AddServerForm } from "./servers/AddServerForm";
import { ConfigImportPanel } from "./servers/ConfigImportPanel";
import { AdapterManager } from "./servers/AdapterManager";
import type { Server } from "@moor/types";

type ServerActionMap = ReturnType<typeof useServers>["serverActions"];

function getServerIds(servers: Server[]): string[] {
  return servers.map((server) => server.id);
}

function getReorderedServers(
  servers: Server[],
  activeId: string,
  overId: string | null | undefined,
): Server[] {
  if (!overId || activeId === overId) return servers;
  const oldIndex = servers.findIndex((server) => server.id === activeId);
  const newIndex = servers.findIndex((server) => server.id === overId);
  if (oldIndex < 0 || newIndex < 0) return servers;
  const next = [...servers];
  const [moved] = next.splice(oldIndex, 1);
  if (!moved) return servers;
  next.splice(newIndex, 0, moved);
  return next;
}

function SortableServerCard({
  server,
  health,
  action,
  onStart,
  onStop,
  onRemove,
  canReorder,
}: {
  server: Server;
  health?: ServerHealth;
  action: ServerActionMap[string];
  onStart: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  canReorder: boolean;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: server.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <div ref={setNodeRef} style={style} className={cn(isDragging && "relative")}>
      <ServerCard
        server={server}
        health={health}
        action={action}
        isSorting={isDragging}
        dragHandle={
          <Button
            variant="ghost"
            size="icon"
            disabled={!canReorder}
            className="shrink-0 cursor-grab text-[var(--fg-30)] hover:text-cursor-dark active:cursor-grabbing"
            title={t("Drag to reorder {name}", { name: server.name })}
            aria-label={t("Drag to reorder {name}", { name: server.name })}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-[18px] w-[18px]" />
          </Button>
        }
        onStart={onStart}
        onStop={onStop}
        onRemove={onRemove}
      />
    </div>
  );
}

export function Servers() {
  const { snapshots } = useServerHealth();
  const { t } = useTranslation();
  const {
    servers,
    loading,
    startServer,
    stopServer,
    removeServer,
    reorderServers,
    addServer,
    refresh,
    serverActions,
  } = useServers();
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const externalServers = useMemo(
    () => servers.filter((server) => server.name !== "moor_base_mcp"),
    [servers],
  );
  const filteredServers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return externalServers.filter((server) => {
      if (statusFilter !== "all" && server.status !== statusFilter) return false;
      return (
        !query ||
        [server.name, server.url, server.command, ...(server.args ?? [])].some((value) =>
          value?.toLocaleLowerCase().includes(query),
        )
      );
    });
  }, [externalServers, search, statusFilter]);
  const isFiltered = search.trim().length > 0 || statusFilter !== "all";
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [showAdapters, setShowAdapters] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const importState = useConfigImport();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleAdd = useCallback(
    async (config: Parameters<typeof addServer>[0]) => {
      await addServer(config);
      refresh();
    },
    [addServer, refresh],
  );

  const handleScan = useCallback(() => {
    setShowAdd(false);
    setShowJsonImport(false);
    void importState.scan();
  }, [importState]);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const nextServers = getReorderedServers(
        servers,
        String(event.active.id),
        event.over?.id ? String(event.over.id) : null,
      );
      if (nextServers === servers) return;

      setOrderError(null);
      try {
        await reorderServers(nextServers);
      } catch (err) {
        setOrderError(getErrorMessage(err, "Unable to save server order"));
      }
    },
    [reorderServers, servers],
  );

  return (
    <div className="space-y-4 animate-fade-in-up">
      <PageHeader
        title={t("Servers")}
        subtitle={t("Manage and configure your MCP servers")}
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => void refresh()} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4 mr-2", loading && "animate-spin")} />
              {t("Refresh")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setShowAdd(false);
                setShowJsonImport(true);
              }}
            >
              <FileJson className="h-4 w-4 mr-2" />
              {t("Import JSON")}
            </Button>
            <Button variant="outline" onClick={() => setShowAdapters((current) => !current)}>
              <FileJson className="h-4 w-4 mr-2" />
              API-to-MCP
            </Button>
            <Button variant="outline" onClick={handleScan}>
              <ScanSearch className="h-4 w-4 mr-2" />
              {t("Scan Configs")}
            </Button>
            <Button
              onClick={() => {
                setShowJsonImport(false);
                setShowAdd(true);
              }}
            >
              <Plus className="h-4 w-4 mr-2" />
              {t("Add Server")}
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--fg-40)] pointer-events-none" />
          <Input
            type="search"
            aria-label={t("Search servers")}
            placeholder={t("Search servers")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <select
          aria-label={t("Filter by status")}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="h-9 rounded-lg border border-[var(--fg-10)] bg-transparent px-3 font-headline text-xs text-cursor-dark focus-visible:outline-2 focus-visible:outline-cursor-orange"
        >
          <option value="all">{t("All statuses")}</option>
          <option value="running">{t("Running")}</option>
          <option value="stopped">{t("Stopped")}</option>
          <option value="error">{t("Error")}</option>
          <option value="starting">{t("Starting")}</option>
        </select>
        <span className="text-xs text-[var(--fg-45)]" aria-live="polite">
          {filteredServers.length} / {externalServers.length}
        </span>
      </div>

      {/* Import Panels */}
      <ConfigImportPanel
        state={importState}
        showJsonImport={showJsonImport}
        onCloseJsonImport={() => setShowJsonImport(false)}
      />

      {showAdapters && <AdapterManager onChanged={() => void refresh()} />}

      {/* Add Server Form */}
      {showAdd && <AddServerForm onAdd={handleAdd} onClose={() => setShowAdd(false)} />}

      {orderError && <ErrorBanner message={orderError} className="animate-fade-in" />}

      {/* Server List */}
      <div className="space-y-2">
        {loading ? (
          <PageLoading message={t("Loading servers...")} />
        ) : externalServers.length === 0 ? (
          <button
            onClick={() => setShowAdd(true)}
            className={cn(
              "w-full py-10 rounded-xl border-2 border-dashed border-[var(--fg-12)]",
              "text-[var(--fg-40)] hover:text-cursor-orange hover:border-cursor-orange/30 hover:bg-cursor-orange/[0.02]",
              "transition-all duration-200 flex flex-col items-center justify-center gap-3 cursor-pointer",
            )}
          >
            <div className="h-12 w-12 rounded-full bg-surface-300 flex items-center justify-center">
              <Plus className="h-5 w-5" />
            </div>
            <div className="text-center">
              <p className="font-headline text-sm font-medium">{t("Add Your First Server")}</p>
              <p className="font-body text-xs text-[var(--fg-40)] mt-1">
                {t("Or scan existing configs to import")}
              </p>
            </div>
          </button>
        ) : filteredServers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--fg-12)] p-6 text-center text-sm text-[var(--fg-50)]">
            {t("No matching servers")}
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event) => void handleDragEnd(event)}
          >
            <SortableContext
              items={getServerIds(filteredServers)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-1.5">
                {filteredServers.map((server) => (
                  <SortableServerCard
                    key={server.id}
                    server={server}
                    health={
                      server.status === "running"
                        ? snapshots.find((snapshot) => snapshot.serverId === server.id)
                        : undefined
                    }
                    action={serverActions[server.id]}
                    onStart={startServer}
                    onStop={stopServer}
                    onRemove={removeServer}
                    canReorder={!isFiltered}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  );
}
