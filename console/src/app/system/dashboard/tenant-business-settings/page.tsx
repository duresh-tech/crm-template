"use client";

import * as React from "react";
import { Lock, LockOpen, LoaderCircle, Save } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingValueInput, type SettingValueType } from "@/components/setting-value-input";
import { useSession } from "@/hooks/use-session";
import { useAppSettings } from "@/hooks/use-app-settings";
import { api, ApiError, uploadFile, type ListResponse } from "@/lib/api";

interface TenantBusinessOption {
  id: string;
  name: string;
}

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

export default function TenantBusinessSettingsPage() {
  const { appName } = useAppSettings();
  const { hasPermission } = useSession();
  const canUpdate = hasPermission("tenant-business-settings:update");

  const [businesses, setBusinesses] = React.useState<TenantBusinessOption[]>([]);
  const [businessId, setBusinessId] = React.useState("");
  const [rows, setRows] = React.useState<SettingRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState<Record<string, string>>({});
  const [savingId, setSavingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    api<ListResponse<TenantBusinessOption>>("/system/tenant-business?limit=100&page=1")
      .then((data) => setBusinesses(data.items))
      .catch(() => setBusinesses([]));
  }, []);

  const load = React.useCallback(async (id: string) => {
    setRows(null);
    setError(null);
    try {
      const data = await api<ListResponse<SettingRow>>(
        `/system/tenant-business-settings?tenantBusinessId=${id}&limit=200&page=1`,
      );
      setRows(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  React.useEffect(() => {
    if (!businessId) {
      setRows(null);
      return;
    }
    // Another business's edits are not this one's.
    setDirty({});
    void load(businessId);
  }, [businessId, load]);

  async function save(row: SettingRow) {
    setSavingId(row.id);
    try {
      const updated = await api<SettingRow>(`/system/tenant-business-settings/${row.id}`, {
        method: "PATCH",
        body: { settingValue: dirty[row.id] ?? "" },
      });
      setRows((current) => current?.map((r) => (r.id === row.id ? updated : r)) ?? null);
      setDirty((current) => {
        const next = { ...current };
        delete next[row.id];
        return next;
      });
      toast.success(`Saved ${row.settingLabel}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setSavingId(null);
    }
  }

  async function toggleLock(row: SettingRow) {
    setSavingId(row.id);
    try {
      const updated = await api<SettingRow>(`/system/tenant-business-settings/${row.id}`, {
        method: "PATCH",
        body: { isReadonly: !row.isReadonly },
      });
      setRows((current) => current?.map((r) => (r.id === row.id ? updated : r)) ?? null);
      toast.success(updated.isReadonly ? "Locked for this business" : "Unlocked");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Update failed");
    } finally {
      setSavingId(null);
    }
  }

  const grouped = React.useMemo(() => {
    const map = new Map<string, SettingRow[]>();
    for (const row of rows ?? []) {
      const key = row.category ?? "Other";
      const existing = map.get(key);
      if (existing) existing.push(row);
      else map.set(key, [row]);
    }
    return Array.from(map.entries());
  }, [rows]);

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {appName}
        </p>
        <h1 className="text-2xl font-semibold">Business Settings</h1>
        <p className="text-sm text-muted-foreground">
          One business&apos;s own values. Hidden settings are shown here — they are kept off the
          tenant&apos;s own screen, not off this one.
        </p>
      </div>

      <div className="grid max-w-md gap-2">
        <Label htmlFor="business">Business</Label>
        <Combobox
          value={businessId}
          onValueChange={setBusinessId}
          options={businesses.map((business) => ({ value: business.id, label: business.name }))}
          placeholder="Select a business"
        />
      </div>

      {!businessId && (
        <p className="text-sm text-muted-foreground">Pick a business to see its settings.</p>
      )}

      {businessId && error && <p className="text-sm text-destructive">{error}</p>}

      {businessId && !error && rows === null && (
        <div className="grid gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      )}

      {rows?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          This business has no settings yet. Run a sync from Setting Definitions.
        </p>
      )}

      {grouped.map(([category, categoryRows]) => (
        <section key={category} className="overflow-hidden rounded-xl border">
          <header className="border-b bg-muted/40 px-4 py-2 text-sm font-semibold">
            {category}
          </header>
          <div className="divide-y">
            {categoryRows.map((row) => {
              const current = dirty[row.id] ?? row.settingValue ?? "";
              const isDirty =
                dirty[row.id] !== undefined && dirty[row.id] !== (row.settingValue ?? "");
              const busy = savingId === row.id;
              return (
                <div key={row.id} className="grid gap-3 p-4 sm:grid-cols-3 sm:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{row.settingLabel}</span>
                      {row.isEncrypted && <Badge variant="secondary">Encrypted</Badge>}
                      {row.isReadonly && <Badge variant="outline">Locked for tenant</Badge>}
                      {!row.isVisible && <Badge variant="outline">Hidden</Badge>}
                    </div>
                    <code className="text-xs text-muted-foreground">{row.settingKey}</code>
                    {row.description && (
                      <p className="mt-1 text-xs text-muted-foreground">{row.description}</p>
                    )}
                  </div>

                  <div className="flex items-start gap-2 sm:col-span-2">
                    <div className="min-w-0 flex-1">
                      <SettingValueInput
                        valueType={row.valueType}
                        // An encrypted value reads back blank, and a blank
                        // submit means unchanged - so an untouched one shows
                        // empty rather than pretending to hold something.
                        value={row.isEncrypted && dirty[row.id] === undefined ? "" : current}
                        validationRules={row.validationRules}
                        disabled={!canUpdate || busy}
                        upload={uploadFile}
                        onChange={(value) =>
                          setDirty((currentDirty) => ({ ...currentDirty, [row.id]: value }))
                        }
                      />
                      {row.isEncrypted && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Hidden — leave blank to keep it, or type a new value to replace it.
                        </p>
                      )}
                    </div>

                    {canUpdate && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          title={row.isReadonly ? "Unlock for this tenant" : "Lock for this tenant"}
                          aria-label={row.isReadonly ? "Unlock" : "Lock"}
                          onClick={() => toggleLock(row)}
                        >
                          {row.isReadonly ? (
                            <Lock className="size-4" />
                          ) : (
                            <LockOpen className="size-4" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={!isDirty || busy}
                          title="Save"
                          aria-label={`Save ${row.settingLabel}`}
                          onClick={() => save(row)}
                        >
                          {busy ? (
                            <LoaderCircle className="size-4 animate-spin" />
                          ) : (
                            <Save className="size-4" />
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
