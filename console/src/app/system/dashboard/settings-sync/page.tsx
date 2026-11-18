"use client";

import * as React from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ResourceTable, type Column } from "@/components/resource-table";
import { useResourceList } from "@/hooks/use-resource-list";
import { useSession } from "@/hooks/use-session";
import { api, ApiError, type ListResponse } from "@/lib/api";

type SyncAction = "INSERTED" | "SKIPPED" | "FAILED";

interface SyncLogRow {
  id: string;
  action: SyncAction;
  remarks: string | null;
  syncedAt: number;
  tenantBusiness: { id: string; name: string } | null;
  settingDefinition: { id: string; settingKey: string; settingLabel: string } | null;
}

interface TenantBusinessOption {
  id: string;
  name: string;
}

function formatTime(seconds: number) {
  return new Date(seconds * 1000).toLocaleString();
}

export default function SettingsSyncPage() {
  const { hasPermission } = useSession();
  const canRun = hasPermission("settings-sync:run");

  const [action, setAction] = React.useState("");
  const [businessFilter, setBusinessFilter] = React.useState("");
  const list = useResourceList<SyncLogRow>("/system/settings-sync/logs", {
    action: action || undefined,
    tenantBusinessId: businessFilter || undefined,
  });

  const [businesses, setBusinesses] = React.useState<TenantBusinessOption[] | null>(null);
  const [open, setOpen] = React.useState(false);
  const [mode, setMode] = React.useState<"ALL" | "SELECTED">("ALL");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [dryRun, setDryRun] = React.useState(true);
  const [running, setRunning] = React.useState(false);

  React.useEffect(() => {
    api<ListResponse<TenantBusinessOption>>("/system/tenant-business?limit=100&page=1")
      .then((data) => setBusinesses(data.items))
      .catch(() => setBusinesses([]));
  }, []);

  async function run() {
    setRunning(true);
    try {
      const result = await api<{
        dryRun: boolean;
        businessesProcessed: number;
        inserted: number;
        skipped: number;
        failed: number;
      }>("/system/settings-sync", {
        method: "POST",
        body: {
          mode,
          dryRun,
          ...(mode === "SELECTED" ? { tenantBusinessIds: [...selected] } : {}),
        },
      });
      toast.success(
        `${result.dryRun ? "Dry run" : "Synced"}: ${result.businessesProcessed} business(es), ` +
          `${result.inserted} ${result.dryRun ? "would be added" : "added"}, ` +
          `${result.skipped} already present, ${result.failed} failed`,
      );
      setOpen(false);
      list.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Sync failed");
    } finally {
      setRunning(false);
    }
  }

  const columns: Column<SyncLogRow>[] = [
    {
      header: "When",
      cell: (row) => <span className="text-xs">{formatTime(row.syncedAt)}</span>,
    },
    {
      header: "Business",
      cell: (row) => row.tenantBusiness?.name ?? "—",
    },
    {
      header: "Setting",
      cell: (row) => (
        <div className="min-w-0">
          <code className="text-xs">{row.settingDefinition?.settingKey ?? "—"}</code>
          <p className="truncate text-xs text-muted-foreground">
            {row.settingDefinition?.settingLabel}
          </p>
        </div>
      ),
    },
    {
      header: "Action",
      cell: (row) => (
        <Badge
          variant={
            row.action === "FAILED"
              ? "destructive"
              : row.action === "INSERTED"
                ? "default"
                : "secondary"
          }
        >
          {row.action}
        </Badge>
      ),
    },
    {
      header: "Remarks",
      cell: (row) => (
        <span className="line-clamp-2 max-w-[20rem] text-xs text-muted-foreground">
          {row.remarks ?? "—"}
        </span>
      ),
    },
  ];

  return (
    <>
      <ResourceTable
        title="Settings Sync"
        description="Backfilling businesses with definitions they lack. Insert-only: an existing value is never overwritten, and a definition a business already held is counted in the run rather than logged per row."
        columns={columns}
        rows={list.rows}
        error={list.error}
        page={list.page}
        totalPages={list.totalPages}
        onPageChange={list.setPage}
        search={list.search}
        onSearchChange={list.setSearch}
        onSearchSubmit={list.applySearch}
        toolbarAction={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={action || "ALL"} onValueChange={(v) => setAction(v === "ALL" ? "" : v)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All actions</SelectItem>
                <SelectItem value="INSERTED">Inserted</SelectItem>
                <SelectItem value="SKIPPED">Skipped</SelectItem>
                <SelectItem value="FAILED">Failed</SelectItem>
              </SelectContent>
            </Select>
            <Combobox
              className="w-56"
              value={businessFilter}
              onValueChange={setBusinessFilter}
              options={
                businesses === null
                  ? null
                  : businesses.map((business) => ({ value: business.id, label: business.name }))
              }
              placeholder="All businesses"
            />
            {canRun && (
              <Button onClick={() => setOpen(true)}>
                <RefreshCw className="size-4" />
                Run sync
              </Button>
            )}
          </div>
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Run a settings sync</DialogTitle>
            <DialogDescription>
              Each targeted business gains a copy of any active definition it does not already
              have. Values already set are never touched.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="mode">Businesses</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as "ALL" | "SELECTED")}>
                <SelectTrigger id="mode" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Every business</SelectItem>
                  <SelectItem value="SELECTED">Only the ones I pick</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {mode === "SELECTED" && (
              <div className="grid max-h-56 gap-2 overflow-y-auto rounded-md border p-3">
                {(businesses ?? []).map((business) => (
                  <label key={business.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={selected.has(business.id)}
                      onCheckedChange={(checked) =>
                        setSelected((current) => {
                          const next = new Set(current);
                          if (checked === true) next.add(business.id);
                          else next.delete(business.id);
                          return next;
                        })
                      }
                    />
                    {business.name}
                  </label>
                ))}
                {businesses?.length === 0 && (
                  <p className="text-xs text-muted-foreground">No businesses yet.</p>
                )}
              </div>
            )}

            <label className="flex items-start gap-3">
              <Checkbox
                className="mt-0.5"
                checked={dryRun}
                onCheckedChange={(checked) => setDryRun(checked === true)}
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">Dry run</span>
                <span className="text-xs text-muted-foreground">
                  Report what would be inserted and write no settings. The log still records the
                  attempt, so you can read it back here.
                </span>
              </span>
            </label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={running || (mode === "SELECTED" && selected.size === 0)}
              onClick={run}
            >
              {running && <LoaderCircle className="size-4 animate-spin" />}
              {dryRun ? "Preview" : "Run sync"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
