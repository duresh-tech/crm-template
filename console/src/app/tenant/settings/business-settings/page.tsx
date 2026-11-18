"use client";

import * as React from "react";
import { LoaderCircle, Lock, Save } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SettingValueInput, type SettingValueType } from "@/components/setting-value-input";
import { useTenantSession } from "@/hooks/use-tenant-session";
import { TenantApiError, tenantApi, uploadTenantFile } from "@/lib/tenant-api";

interface SettingRow {
  id: string;
  category: string | null;
  settingKey: string;
  settingLabel: string;
  description: string | null;
  valueType: SettingValueType;
  settingValue: string | null;
  validationRules: string | null;
  isEncrypted: boolean;
  isReadonly: boolean;
  isVisible: boolean;
}

/** How a value reads in the confirmation, rather than as a raw string. */
function displayValue(row: SettingRow, value: string) {
  if (row.isEncrypted) {
    return <span className="text-muted-foreground">••••••</span>;
  }
  if (value === "") return <span className="text-muted-foreground">not set</span>;
  if (row.valueType === "BOOLEAN") return value === "true" ? "On" : "Off";
  if (row.valueType === "FILE") return value.split("/").pop();
  return value;
}

export default function TenantBusinessSettingsPage() {
  const { hasPermission } = useTenantSession();
  const canUpdate = hasPermission("tenant-business-settings:update");

  const [rows, setRows] = React.useState<SettingRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setRows(null);
    setError(null);
    try {
      setRows(await tenantApi<SettingRow[]>("/tenant/business-settings"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Compared against the stored value, not merely touched: tabbing through a
  // field should not queue it for saving.
  const pending = React.useMemo(
    () =>
      (rows ?? []).filter(
        (row) =>
          dirty[row.settingKey] !== undefined &&
          dirty[row.settingKey] !== (row.settingValue ?? ""),
      ),
    [rows, dirty],
  );

  const grouped = React.useMemo(() => {
    const map = new Map<string, SettingRow[]>();
    for (const row of rows ?? []) {
      // Hidden settings are still served and still read by the application -
      // they are just not managed from this screen.
      if (row.isVisible === false) continue;
      const key = row.category ?? "Other";
      const existing = map.get(key);
      if (existing) existing.push(row);
      else map.set(key, [row]);
    }
    return Array.from(map.entries());
  }, [rows]);

  async function save() {
    setSaving(true);
    try {
      await tenantApi("/tenant/business-settings", {
        method: "PATCH",
        body: {
          updates: pending.map((row) => ({
            settingKey: row.settingKey,
            settingValue: dirty[row.settingKey],
          })),
        },
      });
      toast.success(`Saved ${pending.length} setting${pending.length === 1 ? "" : "s"}`);
      setDirty({});
      setConfirmOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof TenantApiError ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Business Settings</h1>
          <p className="text-sm text-muted-foreground">
            How this business behaves. Locked settings are managed by the platform and cannot be
            edited here.
          </p>
        </div>
        {canUpdate && (
          <Button disabled={pending.length === 0} onClick={() => setConfirmOpen(true)}>
            <Save className="size-4" />
            Save changes ({pending.length})
          </Button>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {!error && rows === null && (
        <div className="grid gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      )}

      {rows?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No settings have been set up for this business yet.
        </p>
      )}

      {grouped.map(([category, categoryRows]) => (
        <section key={category} className="overflow-hidden rounded-xl border bg-card">
          <header className="border-b bg-muted/40 px-4 py-2 text-sm font-semibold">
            {category}
          </header>
          <div className="divide-y">
            {categoryRows.map((row) => {
              const locked = row.isReadonly || !canUpdate;
              const current = dirty[row.settingKey] ?? row.settingValue ?? "";
              return (
                <div key={row.id} className="grid gap-3 p-4 sm:grid-cols-3 sm:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{row.settingLabel}</span>
                      {row.isReadonly && <Lock className="size-3.5 text-muted-foreground" />}
                      {row.isEncrypted && <Badge variant="secondary">Encrypted</Badge>}
                    </div>
                    {row.description && (
                      <p className="mt-1 text-xs text-muted-foreground">{row.description}</p>
                    )}
                  </div>

                  <div className="min-w-0 sm:col-span-2">
                    <SettingValueInput
                      valueType={row.valueType}
                      value={
                        row.isEncrypted && dirty[row.settingKey] === undefined ? "" : current
                      }
                      validationRules={row.validationRules}
                      disabled={locked}
                      // No uploader when locked, so a locked file setting has
                      // no picker to open rather than one that fails on save.
                      upload={locked ? undefined : uploadTenantFile}
                      onChange={(value) =>
                        setDirty((currentDirty) => ({ ...currentDirty, [row.settingKey]: value }))
                      }
                    />
                    {row.isEncrypted && !locked && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Hidden — leave blank to keep it, or type a new value to replace it.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Save ${pending.length} setting${pending.length === 1 ? "" : "s"}?`}
        description="These take effect immediately for everyone in this business."
        confirmLabel="Save"
        confirmVariant="default"
        loading={saving}
        onConfirm={save}
      >
        <div className="max-h-80 overflow-y-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Setting</th>
                <th className="px-3 py-2 text-left font-medium">From</th>
                <th className="px-3 py-2 text-left font-medium">To</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pending.map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-2">
                    <div className="font-medium">{row.settingLabel}</div>
                    <code className="text-xs text-muted-foreground">{row.settingKey}</code>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground line-through">
                    {displayValue(row, row.settingValue ?? "")}
                  </td>
                  <td className="px-3 py-2 font-medium">
                    {displayValue(row, dirty[row.settingKey] ?? "")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Shown as dots on BOTH sides: this dialog is the one moment the
            user is looking away from the field, and printing the new secret
            here would put a live credential on screen. */}
        {pending.some((row) => row.isEncrypted) && (
          <p className="text-xs text-muted-foreground">
            A secret is shown as dots — its value is never displayed, here or anywhere else.
          </p>
        )}
      </ConfirmDialog>

      {saving && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <LoaderCircle className="size-3 animate-spin" />
          Saving…
        </p>
      )}
    </div>
  );
}
