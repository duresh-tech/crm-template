"use client";

import * as React from "react";
import { LoaderCircle, Pencil, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ResourceTable, type Column } from "@/components/resource-table";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  SETTING_VALUE_TYPES,
  SettingValueInput,
  type SettingValueType,
} from "@/components/setting-value-input";
import { useResourceList } from "@/hooks/use-resource-list";
import { useSession } from "@/hooks/use-session";
import { api, ApiError, uploadFile } from "@/lib/api";

type DefinitionStatus = "ACTIVE" | "INACTIVE";

interface SettingDefinitionRow {
  id: string;
  category: string;
  subCategory: string | null;
  settingKey: string;
  settingLabel: string;
  description: string | null;
  valueType: SettingValueType;
  defaultValue: string | null;
  validationRules: string | null;
  isRequired: boolean;
  isEncrypted: boolean;
  isReadonly: boolean;
  isVisible: boolean;
  autoSyncToExistingTenants: boolean;
  sortOrder: number;
  status: DefinitionStatus;
}

interface FormValues {
  category: string;
  subCategory: string;
  settingKey: string;
  settingLabel: string;
  description: string;
  valueType: SettingValueType;
  defaultValue: string;
  validationRules: string;
  isRequired: boolean;
  isEncrypted: boolean;
  isReadonly: boolean;
  isVisible: boolean;
  autoSyncToExistingTenants: boolean;
  sortOrder: string;
  status: DefinitionStatus;
}

const EMPTY_FORM: FormValues = {
  category: "",
  subCategory: "",
  settingKey: "",
  settingLabel: "",
  description: "",
  valueType: "STRING",
  defaultValue: "",
  validationRules: "",
  isRequired: false,
  isEncrypted: false,
  isReadonly: false,
  isVisible: true,
  autoSyncToExistingTenants: false,
  sortOrder: "0",
  status: "ACTIVE",
};

export default function SettingDefinitionsPage() {
  const { hasPermission } = useSession();
  const canCreate = hasPermission("setting-definitions:create");
  const canUpdate = hasPermission("setting-definitions:update");
  const canSync = hasPermission("settings-sync:run");

  const [status, setStatus] = React.useState<string>("");
  const list = useResourceList<SettingDefinitionRow>("/system/setting-definitions", {
    status: status || undefined,
  });

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SettingDefinitionRow | null>(null);
  const [form, setForm] = React.useState<FormValues>(EMPTY_FORM);
  const [saving, setSaving] = React.useState(false);

  const [syncOpen, setSyncOpen] = React.useState(false);
  const [syncing, setSyncing] = React.useState(false);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(row: SettingDefinitionRow) {
    setEditing(row);
    setForm({
      category: row.category,
      subCategory: row.subCategory ?? "",
      settingKey: row.settingKey,
      settingLabel: row.settingLabel,
      description: row.description ?? "",
      valueType: row.valueType,
      defaultValue: row.defaultValue ?? "",
      validationRules: row.validationRules ?? "",
      isRequired: row.isRequired,
      isEncrypted: row.isEncrypted,
      isReadonly: row.isReadonly,
      isVisible: row.isVisible,
      autoSyncToExistingTenants: row.autoSyncToExistingTenants,
      sortOrder: String(row.sortOrder),
      status: row.status,
    });
    setDialogOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = {
        category: form.category.trim(),
        subCategory: form.subCategory.trim() || undefined,
        settingLabel: form.settingLabel.trim(),
        description: form.description.trim() || undefined,
        defaultValue: form.defaultValue || undefined,
        validationRules: form.validationRules.trim() || undefined,
        isRequired: form.isRequired,
        isEncrypted: form.isEncrypted,
        isReadonly: form.isReadonly,
        isVisible: form.isVisible,
        autoSyncToExistingTenants: form.autoSyncToExistingTenants,
        sortOrder: Number(form.sortOrder) || 0,
      };

      if (editing) {
        await api(`/system/setting-definitions/${editing.id}`, {
          method: "PATCH",
          body: { ...body, status: form.status },
        });
        toast.success("Definition updated");
      } else {
        await api("/system/setting-definitions", {
          method: "POST",
          body: { ...body, settingKey: form.settingKey.trim(), valueType: form.valueType },
        });
        toast.success("Definition created");
      }
      setDialogOpen(false);
      list.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function runSync() {
    setSyncing(true);
    try {
      const result = await api<{
        businessesProcessed: number;
        inserted: number;
        skipped: number;
        failed: number;
      }>("/system/settings-sync", { method: "POST", body: { mode: "ALL", dryRun: false } });
      toast.success(
        `Synced ${result.businessesProcessed} business(es): ${result.inserted} added, ` +
          `${result.skipped} already present, ${result.failed} failed`,
      );
      setSyncOpen(false);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  const columns: Column<SettingDefinitionRow>[] = [
    {
      header: "Key",
      cell: (row) => (
        <div className="min-w-0">
          <code className="text-xs">{row.settingKey}</code>
          <p className="truncate text-xs text-muted-foreground">{row.settingLabel}</p>
        </div>
      ),
    },
    {
      header: "Category",
      cell: (row) => <Badge variant="outline">{row.category}</Badge>,
    },
    {
      header: "Type",
      cell: (row) => <Badge variant="secondary">{row.valueType}</Badge>,
    },
    {
      header: "Default",
      cell: (row) => (
        <span className="line-clamp-1 max-w-[16rem] font-mono text-xs text-muted-foreground">
          {row.isEncrypted ? "••••••" : (row.defaultValue ?? "—")}
        </span>
      ),
    },
    {
      header: "Flags",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.isRequired && <Badge variant="outline">Required</Badge>}
          {row.isEncrypted && <Badge variant="outline">Encrypted</Badge>}
          {row.isReadonly && <Badge variant="outline">Locked</Badge>}
          {!row.isVisible && <Badge variant="outline">Hidden</Badge>}
        </div>
      ),
    },
    {
      header: "Status",
      cell: (row) => (
        <Badge variant={row.status === "ACTIVE" ? "default" : "secondary"}>{row.status}</Badge>
      ),
    },
  ];

  return (
    <>
      <ResourceTable
        title="Setting Definitions"
        description="The catalogue every tenant business carries a value for. Editing one here does not reach a business that already holds a copy."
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
            <Select value={status || "ALL"} onValueChange={(v) => setStatus(v === "ALL" ? "" : v)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="INACTIVE">Inactive</SelectItem>
              </SelectContent>
            </Select>
            {canSync && (
              <Button variant="outline" onClick={() => setSyncOpen(true)}>
                <RefreshCw className="size-4" />
                Sync to all businesses
              </Button>
            )}
            {canCreate && (
              <Button onClick={openCreate}>
                <Plus className="size-4" />
                Add definition
              </Button>
            )}
          </div>
        }
        renderActions={
          canUpdate
            ? (row) => (
                <RowActionsMenu
                  actions={[
                    { label: "Edit", icon: Pencil, onClick: () => openEdit(row) },
                  ]}
                />
              )
            : undefined
        }
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={onSubmit}>
            <DialogHeader>
              <DialogTitle>{editing ? "Edit definition" : "Add definition"}</DialogTitle>
              <DialogDescription>
                {editing
                  ? "The key and type cannot change: businesses hold copies stamped with both. To retire this setting, set it to Inactive — existing values are left alone."
                  : "Every business created from now on receives a copy. Existing businesses do not, unless you turn on the backfill below."}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="settingKey" required>
                    Key
                  </Label>
                  <Input
                    id="settingKey"
                    required
                    disabled={Boolean(editing)}
                    placeholder="customer.codeprefix"
                    value={form.settingKey}
                    onChange={(e) => setForm((f) => ({ ...f, settingKey: e.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Lowercased on save. Application code reads the setting by this.
                  </p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="valueType" required>
                    Value type
                  </Label>
                  <Select
                    value={form.valueType}
                    disabled={Boolean(editing)}
                    onValueChange={(v) =>
                      // The default belongs to the old type; keeping it would
                      // fail validation on save with no obvious cause.
                      setForm((f) => ({ ...f, valueType: v as SettingValueType, defaultValue: "" }))
                    }
                  >
                    <SelectTrigger id="valueType" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SETTING_VALUE_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="settingLabel" required>
                    Label
                  </Label>
                  <Input
                    id="settingLabel"
                    required
                    value={form.settingLabel}
                    onChange={(e) => setForm((f) => ({ ...f, settingLabel: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="category" required>
                    Category
                  </Label>
                  <Input
                    id="category"
                    required
                    placeholder="General"
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="description">Description</Label>
                <Input
                  id="description"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="validationRules">Validation rules (JSON)</Label>
                <Textarea
                  id="validationRules"
                  rows={3}
                  className="font-mono text-xs"
                  placeholder='{"enum":["AUTO","MANUAL"]}'
                  value={form.validationRules}
                  onChange={(e) => setForm((f) => ({ ...f, validationRules: e.target.value }))}
                />
                <p className="text-xs text-muted-foreground">
                  min, max, minLength, maxLength, pattern, enum[], multiEnum[] — plus accept for
                  files. They shape the input below as well as the check on save.
                </p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="defaultValue">Default value</Label>
                {/* The same control a business will edit, so the default is
                    entered under the rules it must satisfy. */}
                <SettingValueInput
                  id="defaultValue"
                  valueType={form.valueType}
                  value={form.defaultValue}
                  validationRules={form.validationRules}
                  upload={uploadFile}
                  onChange={(v) => setForm((f) => ({ ...f, defaultValue: v }))}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="sortOrder">Sort order</Label>
                  <Input
                    id="sortOrder"
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
                  />
                </div>
                {editing && (
                  <div className="grid gap-2">
                    <Label htmlFor="status">Status</Label>
                    <Select
                      value={form.status}
                      onValueChange={(v) => setForm((f) => ({ ...f, status: v as DefinitionStatus }))}
                    >
                      <SelectTrigger id="status" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ACTIVE">Active</SelectItem>
                        <SelectItem value="INACTIVE">Inactive (retired)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <div className="grid gap-3 rounded-md border p-3">
                <FlagRow
                  id="isRequired"
                  label="Required"
                  hint="Advisory only — nothing refuses an empty value."
                  checked={form.isRequired}
                  onChange={(v) => setForm((f) => ({ ...f, isRequired: v }))}
                />
                <FlagRow
                  id="isEncrypted"
                  label="Encrypted"
                  hint={
                    editing
                      ? "Cannot be turned on once businesses hold copies — their existing values are plain text and would fail to decrypt."
                      : "Stored encrypted and never shown again. Leave blank when editing to keep the current secret."
                  }
                  checked={form.isEncrypted}
                  disabled={Boolean(editing) && !form.isEncrypted}
                  onChange={(v) => setForm((f) => ({ ...f, isEncrypted: v }))}
                />
                <FlagRow
                  id="isReadonly"
                  label="Locked for tenants"
                  hint="The default for new copies. An existing business's lock is changed on its own row."
                  checked={form.isReadonly}
                  onChange={(v) => setForm((f) => ({ ...f, isReadonly: v }))}
                />
                <FlagRow
                  id="isVisible"
                  label="Visible on the settings screen"
                  hint="Hidden settings are still returned by the API and still read by application code."
                  checked={form.isVisible}
                  onChange={(v) => setForm((f) => ({ ...f, isVisible: v }))}
                />
                <FlagRow
                  id="autoSync"
                  label="Backfill existing businesses"
                  hint="Copies this one definition to every business that lacks it, as soon as you save."
                  checked={form.autoSyncToExistingTenants}
                  onChange={(v) => setForm((f) => ({ ...f, autoSyncToExistingTenants: v }))}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <LoaderCircle className="size-4 animate-spin" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={syncOpen}
        onOpenChange={setSyncOpen}
        title="Sync settings to every business?"
        description="Each business gains a copy of any active definition it does not already have. Existing values are never overwritten and existing labels are never re-worded — a business keeps what it was set up with."
        confirmLabel="Run sync"
        confirmVariant="default"
        loading={syncing}
        onConfirm={runSync}
      />
    </>
  );
}

function FlagRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        className="mt-0.5"
        onCheckedChange={(value) => onChange(value === true)}
      />
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}
