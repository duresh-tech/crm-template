# Business settings

A system administrator declares a setting once; every tenant business carries
its own editable value for it.

Before this, a business's configuration was eight fixed tables — branches, tax
types, payment modes and so on — each with its own columns, its own screens and
its own migration. Adding "what date format does this business use?" meant
writing code. Now it means creating a definition.

```
SettingDefinition          the catalogue. System-authored, one row per setting.
        │
        │  copied, in full, when a business is created
        ▼
TenantBusinessSetting      the business's own value, and its own copy of the
                           label, type and rules it was set up with.
        ▲
        │  businesses that predate a definition are backfilled by
TenantBusinessSettingSyncLog                            POST /system/settings-sync
```

## The copy is the point

The per-business row **duplicates** `settingLabel`, `valueType`,
`validationRules`, `isEncrypted`, `isReadonly`, `isVisible` and `sortOrder`
from the definition rather than joining to it.

That looks like denormalization and is deliberate. A definition may later be
re-worded, re-scoped or retired. A business that has already configured itself
must keep rendering and validating against the terms it was set up with — not
silently acquire a new meaning for a value someone chose a year ago under a
different label.

Two consequences follow, and both are load-bearing:

- **Every read path queries only `tenant_business_settings`.**
  `settingDefinitionId` exists for provenance and sync bookkeeping. Nothing
  reads through it to display a value.
- **A sync never re-words an existing row.** See below.

## What a sync does

`POST /system/settings-sync` is **insert-only, matched by `settingKey`**. For
each targeted business it inserts the ACTIVE definitions that business has no
row for, and touches nothing else:

| | |
| --- | --- |
| A definition the business lacks | inserted, with the definition's default |
| A definition it already has | left completely alone |
| A value the tenant has edited | never overwritten |
| A re-worded label, changed rule, flipped flag | **not** propagated |
| A definition that went `INACTIVE` | existing rows stay; it stops being copied |

`dryRun` reports what it would insert and writes no setting rows.

Each business is its own statement, so one failure does not abort the run — it
is recorded as `FAILED` rows with the error, and the next business proceeds.

::: tip Why skips are not logged
A definition a business already held is counted in the response, not written to
the log. Logging them costs `definitions × businesses` rows on *every* run and
buries the insertions and failures, which are the entries anyone actually reads.
:::

`autoSyncToExistingTenants` on a definition backfills **that one definition**
when it is created, or when the flag is turned on — not the whole catalogue,
and with the acting user recorded in the log.

## Copy-down runs inside business creation

`copyDefaultsForBusiness()` takes the caller's transaction client and runs
inside the transaction that creates the business.

If it ran afterwards, a failure would leave a business with no settings rows:
an empty settings screen, and any code reading a setting by key breaking with
nothing to explain why. Rolling the business back is the honest failure.

## Values

Everything is stored as a string, whatever its declared type.
`validateSettingValue()` in `backend/src/common/utils/setting-value.util.ts` is
the single checker — used by the definition DTOs (so a default obeys its own
type) and by every value write on both surfaces. It returns a message or
`null`; it never throws.

Rules are JSON on the definition and are copied down with it:

```json
{ "min": 1, "max": 100, "minLength": 2, "maxLength": 50,
  "pattern": "^[A-Z]+$", "enum": ["AUTO", "MANUAL"],
  "multiEnum": ["card", "cash"], "accept": ".png,.webp", "ref": "plan" }
```

`accept` and `ref` are read by the console only. A malformed rules blob, or a
malformed `pattern` inside one, is **ignored rather than failing the write** —
the rules were authored elsewhere, and refusing to save a perfectly good value
because of them helps nobody.

### File values

A `FILE` setting holds a path this installation stored. The path check lives
**inside** `validateSettingValue`, not beside its callers, so every write path
gets it by construction. The implementation this was ported from guards its
single-row update and not its batch update — which is the path tenants actually
save file settings through, so `../` or another business's path went straight
into the column.

### Encrypted values

`isEncrypted` values are AES-256-GCM at rest, using the same
`SETTINGS_ENCRYPTION_KEY` (or its derived fallback) as
[the console's API key](../guide/api-keys#the-console-s-key). They are masked
to `''` in every response.

**A blank submitted value means unchanged, not cleared.** An encrypted setting
reads back blank, so treating a blank submit as a new value would encrypt `''`
and destroy a working credential — surfacing later as a failure somewhere
unrelated. The consequence, accepted deliberately: an encrypted setting cannot
be cleared through the API.

Turning `isEncrypted` **on** is refused once businesses hold copies. Their
values are plain text, and the read path would hand them to `decryptValue`, so
the setting would stop loading for every business at once. Retire the
definition and create an encrypted one.

## Two flags that are easy to confuse

**`isReadonly`** is a lock on the *tenant portal*. `SettingDefinition.isReadonly`
is only the default stamped into new copies; the live lock is the per-business
row's own flag, so one business can be granted an exception without the
catalogue overriding it. A system administrator may always write a locked
value — that is the surface that sets the lock.

A tenant batch containing any locked setting is refused **whole**, inside the
transaction, so the screen is never half-saved.

**`isVisible`** is a UI filter and nothing more. The API returns hidden
settings on both surfaces, and application code still reads them; the tenant
settings *screen* is what leaves them out. The system screen shows them,
because support needs to see what a business actually holds.

## Which business a tenant call acts for

Both the tenant GET and the tenant batch PATCH resolve the business through the
same helper, which **refuses to guess**: mapped to one business, it is implied;
mapped to several, the caller must name one with `tenantBusinessId`.

The reference splits this — its GET accepts a business while its PATCH picks
one with `findFirst` — so a multi-business user reads one business's settings
and saves them onto whichever row the database returned first.

## Permissions

| Key | Surface |
| --- | --- |
| `setting-definitions:list\|view\|create\|update` | the catalogue. System only; there is no delete |
| `tenant-business-settings:list` | any business's values, system console |
| `tenant-business-settings:view\|update` | a business's own values. **The only two tenant roles receive** |
| `settings-sync:run` / `:logs` | the backfill, and reading what it did |

A tenant edits values, never the catalogue — a definition is a decision about
every business at once.

## Retiring a setting

There is no delete. `status: INACTIVE` stops a definition being copied into new
businesses and leaves every existing value alone. Deleting one would orphan
rows that are still being read.
