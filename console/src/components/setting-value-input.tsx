"use client";

import * as React from "react";
import { LoaderCircle, Upload, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { uploadUrl } from "@/lib/api";

/** The 15 members of the backend's SettingValueType enum. */
export type SettingValueType =
  | "STRING"
  | "INTEGER"
  | "DECIMAL"
  | "BOOLEAN"
  | "JSON"
  | "ARRAY"
  | "OBJECT"
  | "DATE"
  | "DATETIME"
  | "TIME"
  | "COLOR"
  | "FILE"
  | "URL"
  | "EMAIL"
  | "PHONE";

export const SETTING_VALUE_TYPES: SettingValueType[] = [
  "STRING",
  "INTEGER",
  "DECIMAL",
  "BOOLEAN",
  "JSON",
  "ARRAY",
  "OBJECT",
  "DATE",
  "DATETIME",
  "TIME",
  "COLOR",
  "FILE",
  "URL",
  "EMAIL",
  "PHONE",
];

interface ValidationRules {
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  enum?: string[];
  multiEnum?: string[];
  accept?: string;
  ref?: string;
}

/** Bad JSON degrades to the plain widget rather than taking the page down. */
function parseRules(json?: string | null): ValidationRules | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export interface SettingValueInputProps {
  valueType: SettingValueType;
  /** Always a string, even for numbers and booleans - that is how they are stored. */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  /** Raw JSON from the API. */
  validationRules?: string | null;
  /** Supplying this turns a FILE setting into an upload control. */
  upload?: (file: File) => Promise<{ path: string }>;
  /** Choices for a `ref` rule. The component cannot fetch these itself. */
  options?: { value: string; label: string }[];
}

/**
 * One widget per setting value type.
 *
 * Shared by the app settings screen, the setting definitions form (where it
 * renders a definition's own default value, so the default obeys the type and
 * rules being declared for it) and both business settings screens.
 */
export function SettingValueInput({
  valueType,
  value,
  onChange,
  id,
  disabled,
  required,
  validationRules,
  upload,
  options,
}: SettingValueInputProps) {
  const rules = parseRules(validationRules);

  switch (valueType) {
    case "JSON":
    case "ARRAY":
    case "OBJECT":
      return (
        <Textarea
          id={id}
          required={required}
          disabled={disabled}
          className="font-mono text-xs"
          rows={5}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "INTEGER":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="number"
          step={1}
          min={rules?.min}
          max={rules?.max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "DECIMAL":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="number"
          step="any"
          min={rules?.min}
          max={rules?.max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "BOOLEAN":
      // A Select, not a Switch: there is no Switch primitive here, and a
      // tri-state (true / false / never set) is honest about a value that may
      // not have been chosen yet.
      return (
        <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue placeholder="Select a value" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="true">True</SelectItem>
            <SelectItem value="false">False</SelectItem>
          </SelectContent>
        </Select>
      );

    case "DATE":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "DATETIME":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="datetime-local"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "TIME":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="time"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "COLOR":
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label="Colour picker"
            // The swatch cannot show an invalid or empty value, so it falls
            // back to black while the text box keeps what was actually typed.
            value={/^#([0-9a-fA-F]{6})$/.test(value) ? value : "#000000"}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-12 shrink-0 rounded border"
          />
          <Input
            id={id}
            disabled={disabled}
            value={value}
            placeholder="#RRGGBB"
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      );

    case "URL":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="url"
          placeholder="https://example.com"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "EMAIL":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="email"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "PHONE":
      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          type="tel"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );

    case "FILE":
      // Without an uploader this is read-only by construction, which is what
      // a locked file setting wants: no picker to open.
      if (!upload) {
        return (
          <Input
            id={id}
            disabled
            value={value}
            placeholder="Stored file path"
            onChange={() => undefined}
          />
        );
      }
      return (
        <FileValueInput
          value={value}
          onChange={onChange}
          disabled={disabled}
          upload={upload}
          accept={rules?.accept}
        />
      );

    case "STRING":
    default:
      if (rules?.ref && options) {
        const missing = value !== "" && !options.some((option) => option.value === value);
        return (
          <div className="grid gap-1">
            <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue
                  placeholder={options.length ? "Select one" : "Nothing to choose yet"}
                />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Said out loud rather than shown as "unset", so saving the form
                does not quietly drop a reference that merely went stale. */}
            {missing && (
              <p className="text-xs text-destructive">
                The saved choice is no longer available. Pick another.
              </p>
            )}
          </div>
        );
      }

      if (rules?.multiEnum?.length) {
        const chosen = value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        const toggle = (option: string, on: boolean) =>
          // Rebuilt in the declared order, not click order, so the stored
          // string is stable and a diff of it means something.
          onChange(
            rules
              .multiEnum!.filter((item) =>
                item === option ? on : chosen.includes(item),
              )
              .join(","),
          );
        return (
          <div className="grid gap-2 rounded-md border p-3">
            {rules.multiEnum.map((option) => (
              <label key={option} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={chosen.includes(option)}
                  disabled={disabled}
                  onCheckedChange={(checked) => toggle(option, checked === true)}
                />
                {option}
              </label>
            ))}
            {chosen.length === 0 && (
              <p className="text-xs text-muted-foreground">None selected.</p>
            )}
          </div>
        );
      }

      if (rules?.enum?.length) {
        return (
          <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Select a value" />
            </SelectTrigger>
            <SelectContent>
              {rules.enum.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      }

      return (
        <Input
          id={id}
          required={required}
          disabled={disabled}
          maxLength={rules?.maxLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

function FileValueInput({
  value,
  onChange,
  disabled,
  upload,
  accept,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  upload: (file: File) => Promise<{ path: string }>;
  accept?: string;
}) {
  const [uploading, setUploading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Cleared first, so picking the same file again still fires a change.
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const { path } = await upload(file);
      onChange(path);
      toast.success("File uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={onFileSelected}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || uploading}
        onClick={() => fileInputRef.current?.click()}
      >
        {uploading ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <Upload className="size-4" />
        )}
        {value ? "Replace file" : "Upload file"}
      </Button>
      {value && (
        <>
          <a
            href={uploadUrl(value)}
            target="_blank"
            rel="noreferrer"
            className="max-w-[16rem] truncate text-xs text-muted-foreground underline"
          >
            {value.split("/").pop()}
          </a>
          {!disabled && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
              <X className="size-4" />
              Remove
            </Button>
          )}
        </>
      )}
    </div>
  );
}
