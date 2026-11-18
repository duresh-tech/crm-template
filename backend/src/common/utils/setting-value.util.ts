/**
 * Validation for setting values, shared by the three stores that hold them:
 * `setting_definitions` (a default), `tenant_business_settings` (a business's
 * own value) and `app_settings` (the platform's own).
 *
 * Every value is stored as a string whatever its declared type, so this is
 * where "is this actually an integer" lives. Nothing here throws - callers
 * wrap the returned message in whatever exception suits them.
 */

/** The 15 members of the Prisma `SettingValueType` enum, as plain strings. */
export type SettingValueTypeName =
  | 'STRING'
  | 'INTEGER'
  | 'DECIMAL'
  | 'BOOLEAN'
  | 'JSON'
  | 'ARRAY'
  | 'OBJECT'
  | 'DATE'
  | 'DATETIME'
  | 'TIME'
  | 'COLOR'
  | 'FILE'
  | 'URL'
  | 'EMAIL'
  | 'PHONE';

export interface ValidationRules {
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  enum?: string[];
  /**
   * Like `enum`, but the value is a comma-separated subset: every item must be
   * in the list and duplicates are rejected. An empty value means "none
   * selected".
   */
  multiEnum?: string[];
  /** FILE picker filter, e.g. ".png,.webp". The console reads it; ignored here. */
  accept?: string;
  /** Record picker hint. The console resolves it; ignored here. */
  ref?: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}(:\d{2})?$/;
const COLOR_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+]?[\d\s()-]{6,20}$/;

/**
 * A path as StorageService.upload() hands it back: `<folder>/<name>`, forward
 * slashes, relative. Anything else is rejected rather than interpreted.
 */
const STORED_PATH_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)+$/;

/**
 * Parse a stored rules blob. A malformed one disables rule checking rather
 * than failing the write: the rules were authored elsewhere, possibly long
 * ago, and refusing to save a perfectly good value because of them helps
 * nobody.
 */
export function parseValidationRules(json?: string | null): ValidationRules | null {
  if (!json) return null;
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as ValidationRules)
      : null;
  } catch {
    return null;
  }
}

/** The selected items of a multiEnum value. */
export function parseMultiValue(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Type check only - no rules, no path checking.
 *
 * Exported so `app_settings` can share these nine checks instead of keeping a
 * second copy that drifts. It maps its own `TEXT` onto `STRING`.
 */
export function checkValueType(valueType: string, value: string): string | null {
  switch (valueType) {
    case 'INTEGER':
      return /^-?\d+$/.test(value) ? null : 'value must be an integer';
    case 'DECIMAL':
      return value !== '' && !Number.isNaN(Number(value))
        ? null
        : 'value must be a decimal number';
    case 'BOOLEAN':
      return value === 'true' || value === 'false' ? null : 'value must be "true" or "false"';
    case 'JSON':
      try {
        JSON.parse(value);
        return null;
      } catch {
        return 'value must be valid JSON';
      }
    case 'ARRAY':
      try {
        return Array.isArray(JSON.parse(value)) ? null : 'value must be a JSON array';
      } catch {
        return 'value must be a JSON array';
      }
    case 'OBJECT':
      try {
        const parsed: unknown = JSON.parse(value);
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
          ? null
          : 'value must be a JSON object';
      } catch {
        return 'value must be a JSON object';
      }
    case 'DATE':
      return DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(value))
        ? null
        : 'value must be a date in YYYY-MM-DD format';
    case 'DATETIME':
      return !Number.isNaN(Date.parse(value)) ? null : 'value must be a valid ISO datetime';
    case 'TIME':
      return TIME_PATTERN.test(value) ? null : 'value must be a time in HH:mm or HH:mm:ss format';
    case 'COLOR':
      return COLOR_PATTERN.test(value) ? null : 'value must be a hex color (#RGB or #RRGGBB)';
    case 'URL':
      try {
        new URL(value);
        return null;
      } catch {
        return 'value must be a valid URL';
      }
    case 'EMAIL':
      return EMAIL_PATTERN.test(value) ? null : 'value must be a valid email address';
    case 'PHONE':
      return PHONE_PATTERN.test(value) ? null : 'value must be a valid phone number';
    case 'STRING':
    case 'TEXT':
    case 'FILE':
    default:
      return null;
  }
}

/**
 * A FILE value names a file this installation stored, nothing else.
 *
 * This lives INSIDE the validator rather than beside a caller deliberately.
 * The implementation this was ported from guards the single-row update and
 * forgets the tenant batch update - which is the path tenants actually save
 * file settings through, so a traversal or another business's path went
 * straight into the column. One checker reached from one place per write path
 * cannot develop that gap.
 *
 * `currentValue` is accepted unchanged, so a row that already holds something
 * unusual can still be saved without being rewritten.
 */
function checkFilePath(value: string, currentValue?: string | null): string | null {
  if (value === '') return null;
  if (currentValue != null && value === currentValue) return null;
  if (value.includes('..')) return 'value must not contain ".."';
  if (value.startsWith('/') || value.startsWith('\\')) {
    return 'value must be a relative stored path';
  }
  if (value.includes('\\') || value.includes(':')) {
    return 'value must be a relative stored path';
  }
  return STORED_PATH_PATTERN.test(value)
    ? null
    : 'value must be a stored file path, as returned by an upload';
}

/**
 * Full check: type, then the declared rules, then the FILE path guard.
 *
 * Returns a message describing the first failure, or null. Rules are applied
 * in a fixed order so the message a user sees for a given bad value is stable.
 */
export function validateSettingValue(
  valueType: SettingValueTypeName,
  value: string,
  validationRulesJson?: string | null,
  options?: { currentValue?: string | null },
): string | null {
  const typeError = checkValueType(valueType, value);
  if (typeError) return typeError;

  if (valueType === 'FILE') {
    const pathError = checkFilePath(value, options?.currentValue);
    if (pathError) return pathError;
  }

  const rules = parseValidationRules(validationRulesJson);
  if (!rules) return null;

  if (rules.enum?.length && value !== '' && !rules.enum.includes(value)) {
    return `value must be one of: ${rules.enum.join(', ')}`;
  }

  if (rules.multiEnum?.length) {
    const chosen = parseMultiValue(value);
    const unknown = chosen.filter((item) => !rules.multiEnum!.includes(item));
    if (unknown.length) {
      return `value may only contain: ${rules.multiEnum.join(', ')} (got ${unknown.join(', ')})`;
    }
    if (new Set(chosen).size !== chosen.length) {
      return 'value must not repeat the same option';
    }
  }

  if (valueType === 'INTEGER' || valueType === 'DECIMAL') {
    const numeric = Number(value);
    if (rules.min !== undefined && numeric < rules.min) return `value must be >= ${rules.min}`;
    if (rules.max !== undefined && numeric > rules.max) return `value must be <= ${rules.max}`;
  }

  if (rules.minLength !== undefined && value.length < rules.minLength) {
    return `value must be at least ${rules.minLength} characters`;
  }
  if (rules.maxLength !== undefined && value.length > rules.maxLength) {
    return `value must be at most ${rules.maxLength} characters`;
  }

  if (rules.pattern) {
    try {
      if (!new RegExp(rules.pattern).test(value)) {
        return 'value does not match the required pattern';
      }
    } catch {
      // Malformed pattern stored in validationRules - ignore rather than
      // hard-fail writes, same reasoning as malformed JSON above.
    }
  }

  return null;
}
