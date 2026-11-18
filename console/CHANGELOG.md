# Changelog

All notable changes to the console (formerly `frontend/`) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.8.0] - 2026-11-18

### Added

- **Business settings screens.** `setting-definitions` (the
  catalogue), `tenant-business-settings` (one business's values, with
  a per-row save and a per-row tenant lock) and `settings-sync` (the
  backfill log, with a dry run) in the system console;
  `tenant/settings/business-settings` in the tenant portal.
- **`src/components/setting-value-input.tsx`**: one widget per value
  type, extracted from the copy that was inline in the app settings
  page and extended from 10 types to 15. That page now uses it, so
  there is one switch rather than two that drift. `validationRules`
  reshapes the control - `enum` becomes a select, `multiEnum` a
  checkbox list rebuilt in declared order so the stored string is
  stable, `ref` a picker that says so when the saved choice has
  vanished instead of looking unset and being cleared on the next save.
- The definition form renders its **Default Value through the same
  component**, so a default is entered under the type and rules being
  declared for it.
- The tenant screen saves everything in one batch behind a **diff
  confirmation** naming each setting and its from/to. Encrypted values
  show as dots on *both* sides: that dialog is the one moment the user
  is looking away from the field, and printing the new secret there
  would put a live credential on screen.
- `ConfirmDialog` gained `children` and `confirmVariant`. A
  consequential save should not be painted as a deletion.

### Changed

- Locked settings pass no uploader to the file input, so a locked file
  setting has no picker to open rather than one that fails on save.
- Hidden settings (`isVisible: false`) are left off the tenant screen
  only. The API returns them and application code still reads them; the
  system screen shows them, because support needs to see what a
  business actually holds.


## [1.7.1] - 2026-11-18

### Changed

- **The system rail's sections collapse.** 17 of 20 entries sat in one
  `Management` section, so the rail scrolled and nothing was findable
  at a glance. They are now seven sections - Main, Tenants, Operations,
  Finance, Access, System - none holding more than five entries.
- **`src/hooks/use-sidebar-sections.ts`**: which sections are open,
  remembered per browser through `readStored`/`writeStored`. It renders
  the default on the server and on first paint and adopts storage in an
  effect, like `use-sidebar-collapsed.ts`, because reading storage
  during render breaks hydration. The section holding the current page
  is unioned in at render time rather than written, so collapsing a
  section and navigating into it cannot hide where you are.
- Sections are built by grouping the permission-filtered list, instead
  of emitting a header whenever `section` changed. The old rule tied a
  header to the first surviving entry, so a section whose every page
  was denied could still render its header.
- The icon rail and the mobile strip stay flat: neither has room for a
  disclosure control. The rail keeps a rule between sections.
- `src/components/tenant-shell.tsx`: the tenant rail is now
  sectionless. Three collapsible headers over four links is more chrome
  than navigation; sections exist to make 23 pages findable.
- `nav-breadcrumb.tsx` names the section, so the trail reads
  `System Console > Operations > Places` instead of jumping from the
  console straight to a leaf.

### Fixed

- **The sidebar scrolled sideways** and clipped "Income & Expense
  Categorie...". Its container set `overflow-y` only, and CSS computes
  the other axis to `auto` when one axis is not `visible`, so nowrap
  labels overflowed into a horizontal scrollbar. Labels truncate now,
  and keep their full text in a `title`.
- **Two nav entries could be active at once.** The match was
  `pathname.startsWith(item.href)`, so opening Business Branches also
  lit Tenant Business, whose href is a prefix of it. It is now the
  longest href matching whole path segments - which also decides which
  section opens itself, so the bug would have shown up twice over.

## [1.7.0] - 2026-11-18

### Added

- **`src/lib/console-key.ts`**: the console sends its own `x-api-key`
  on every call, read from `GET /system/setup/status` - the setup wizard
  issues it. Nothing to configure, one mechanism in Docker and in
  `npm run dev`, and a reissued key is picked up on the next page load
  without a rebuild. It rides on the setup-status request the console
  already makes, so it costs no extra round trip.
- **`src/lib/setup-status.ts`**: the setup-status fetch, its cache and
  its invalidation moved out of `use-setup-status.ts`, because the API
  clients need the console key out of the same response and two caches
  of one endpoint would mean two requests and two things to invalidate.
  `invalidateSetupStatus()` after the wizard therefore also picks up
  the key it just issued.
- **`src/middleware.ts`**, the dev-mode stand-in for the nginx gateway:
  it forwards `/api` and `/uploads` to `API_PROXY_TARGET`. This
  **replaces the `next.config.ts` rewrites**, which is where Next
  expects request-level proxying; production returns immediately, since
  nginx owns those paths in the container.
- **API Keys** (System -> API Keys) and **API Key Scope Templates**
  (System -> API Key Scope Templates) pages, plus a business's own keys
  under Settings -> API Keys.
  - `ApiKeySecretDialog` **refuses to close** until the operator has
    copied the key or confirmed they stored it, and it opens before the
    list refreshes. This is the only moment the secret exists outside
    the caller's memory, so a stray click on the overlay must not
    discard it.
  - `ApiKeyScopePicker` offers only the operator's **own** permissions
    on the key form, since the server refuses to grant a scope the
    issuer does not hold - the rest would just be options that fail on
    save. Template buttons replace the selection and **say** how many
    scopes they could not grant.
  - The tenant form is **templates only**, no raw scope checkboxes: the
    person issuing a key should be choosing "Billing export", not
    assembling a bundle out of permission keys they have no reason to
    understand. A template their role cannot fully grant renders
    disabled with the reason, rather than vanishing.
  - The console's own key is listed as *System Console*, so it is
    recognisable before someone revokes the credential their own
    session depends on.
- **Business Domains** page (System -> Business Domains), and `/` is now
  a client component that asks `public/site/resolve` which portal this
  hostname serves, falling back to the system login. Only the database
  knows which hostnames are tenant domains, so reading `Host`
  server-side could not answer it.
- `Label` accepts `required`, rendering a red asterisk. The asterisk is
  `aria-hidden` and the control keeps its own `required` /
  `aria-required`, so a screen reader announces the requirement from
  the field rather than reading out "star".


## [1.6.0] - 2026-11-17

### Changed

- **Renamed `frontend/` to `console/`**, and the package from
  `crm-template-frontend` to `crm-template-console`.
- **Configuration is now resolved at run time, not build time.**
  `next build` inlines every `process.env.NEXT_PUBLIC_*` read into the
  client bundles, which pinned a built Docker image to whichever API URL
  it was built with — compose `environment:` had no effect on it. The
  server now publishes the real values at `/runtime-config.js`
  (`src/app/runtime-config.js/route.ts`, `force-dynamic`), loaded with
  `beforeInteractive`, and `src/lib/runtime-config.ts` exposes them as
  lazy getters. One image now runs in any environment, and changing the
  API URL is a restart rather than a rebuild.
- `UPLOADS_ORIGIN` is replaced by `uploadUrl(path)`, collapsing 9
  repetitions of `` `${UPLOADS_ORIGIN}/uploads/${x}` `` across 6 files.
- **The app name now comes from the database.** The four visible brand
  sites read `useAppSettings().appName` instead of the build-time
  `APP_NAME` constant, and `use-app-settings.ts` prefers the DB row over
  the env var (it previously did the reverse, so the env value always
  won and the setting was unusable). `src/lib/app-name.ts` is deleted,
  and the root layout uses `generateMetadata()` so the tab title reflects
  the live value.
- `next.config.ts` adds `output: "standalone"` for a lean runtime image.

### Added

- **First-run setup wizard** at `/setup` — a five-step flow (welcome and
  reachability check, administrator account, branding with optional logo
  upload, options, review) that collects everything client-side and
  submits a single request, so a failure cannot half-initialize the
  instance. Built entirely from installed primitives: no new dependency
  and no new shadcn component.
- **Setup gating**: `useSetupStatus()` plus redirects in both session
  providers and both login pages send visitors to `/setup` until the
  instance is initialized, and `/setup` redirects back to sign-in once it
  is. Only a definite `false` redirects — an unreachable backend leaves
  the status unknown and changes nothing, so a hiccup cannot eject
  signed-in users into the installer.
- `setupUploadLogo()` and `setupInitialize()` clients, plus a small
  `Stepper` component.
- **Docker**: multi-stage `Dockerfile` (`dev` and `prod` targets) on
  `node:22-alpine`, its own `docker-compose.yml` stack, `.dockerignore`,
  and the `APP_*` runtime keys in `.env.example`.

### Removed

- **`/system/register`** and the "No account? Register" link on the login
  page. The page existed for unauthenticated first-admin creation, which
  the setup wizard now owns; authenticated creation already lives at
  `/system/dashboard/users`.


## [1.5.0] - 2026-07-13

### Added

- **DQ12 custom QR test screen** (`/tenant/settings/qr-devices`): the
  composer now also passes the receiver name through to
  `renderQrScreen()`, drawn on the generated preview/test canvas beneath
  the amount — previously only the amount and UPI ID were shown.

### Fixed

- **Mail Config** (`/tenant/settings/mail-config`): the "Add Mail Config"
  button now hides once the tenant already has one config, instead of
  just being permission-gated — mirrors the backend's new one-config-
  per-account limit so the button no longer opens a create dialog that's
  guaranteed to fail with a 400.

## [1.4.0] - 2026-07-09

### Added

- **Tenant Customers** pages, both surfaces: `/system/dashboard/tenant-customers`
  (all businesses, with a Business filter) and `/tenant/customers`
  (top-level nav item, like Users — not under Settings). A cascading
  Business → Place → Street `Combobox` chain feeds the map picker's
  reference circle; picture and ID-proof file inputs upload via the new
  generic upload endpoints and store just the returned path. Toolbar adds
  CSV Export/Import buttons (Import shows a results dialog listing
  per-row errors) and a "Change Status" row action separate from Edit/
  Delete/Restore. A "View Deleted" toggle (tenant side) / a "Deleted"
  status-filter option (system side) switches to the dedicated
  soft-deleted list, gated by the new `view_deleted` permission.
- **App Settings** admin page (`/system/dashboard/app-settings`): generic
  list/create/edit/delete/restore for the redesigned key-value config
  store, with a Value input that switches control per selected Data Type
  (text/textarea/number/Yes-No select/date-time pickers) and Key/Data
  Type locked once a row is created.

### Changed

- **Customization page** now reads/writes the `app.name`/`app.logo_path`
  keys through the new App Settings API instead of the old singleton
  endpoint — same UI, same behavior, permission checks moved from
  `system-settings:*` to `app-settings:*`.

## [1.3.0] - 2026-07-08

A tenant-facing portal alongside the existing system console, plus a full
set of tenant self-service settings pages mirroring their system-admin
counterparts.

### Added

- **Tenant portal**: `/tenant/login`, `/tenant/dashboard`, and a
  `TenantShell` layout (sidebar + top navbar + mobile drawer) parallel to
  the system dashboard shell. `useTenantSession()` (Context provider) and
  a namespaced `tenantApi` client keep a tenant session and a system-admin
  session independent in the same browser.
- **Tenant Settings** (`/tenant/settings/*`), permission-gated via a
  dedicated sub-nav: Account Settings (profile/phone/avatar), Business
  Information, Business Branches, Network Providers, Tax Types, Payment
  Modes, Income & Expense Categories, Mail Config, Places, Streets.
- **`/tenant/users`**: tenant admins manage the team members mapped to
  their own business (list/create/edit/delete/view), sidebar-linked from
  the tenant portal.
- **System dashboard admin pages** for every new resource: Tenant
  Business, Tenant Mapped Business, Tenant Tax Types, Tenant Payment
  Modes, Tenant Income & Expense Categories, Tenant Business Branches,
  Tenant Network Providers, Tenant Mail Config, Tenant Places, Tenant
  Streets, plus a Customization page (SaaS branding: app name/logo) under
  a new "Settings" sidebar section.
- **OpenStreetMap/Leaflet location picker** (`location-picker-panel.tsx`,
  `location-picker/leaflet-map.tsx`): address search via Nominatim, a
  draggable marker, and a live radius circle, swapped into the existing
  create/edit dialog instead of a nested `Dialog` (avoids a Radix
  dialog-stacking conflict). Streets additionally frames the parent
  Place's location/radius as a reference circle.
- **Searchable `Combobox`** (Popover + Command): replaces every plain
  scrollable `Select` used for business/tenant-user/role pickers across
  system and tenant-settings pages.
- **`RowActionsMenu`**: collapses per-row action buttons into a single
  "..." dropdown across every resource table (Edit/Delete/Restore/Login
  as/View, filtered to whichever the row and caller's permissions allow).
- **Row-detail "View" modals** (read-only, with an Edit shortcut),
  permission-gated by a dedicated `*:view` key: Tenant Business, Tenant
  Mapped Business, and both Tenant Users pages (system admin + tenant
  self-service).
- Role permission picker now groups permissions by module, with a
  per-module select-all (indeterminate when partially selected) and a
  search filter.
- `useAppSettings()` shows the configured app name as an eyebrow label
  above every `ResourceTable` title.
- System-admin "Login as" action opens the tenant portal in a new tab,
  signed in as the selected tenant user.

### Changed

- `useSession()`/`useTenantSession()` converted to Context providers so
  `/system/me`/`/tenant/me` are fetched once per navigation instead of
  once per consuming component (layout, nav, and page each used to fire
  their own request).
- `useResourceList` accepts an optional fetcher argument, so tenant-facing
  pages can point it at `tenantApi` instead of the system API client.
- Tenant Mapped Business simplified to one business per tenant user: a
  single searchable business picker instead of a multi-select checklist,
  and the admin table is now one row per mapping instead of grouped by
  user.

### Fixed

- Searchable `Combobox` didn't receive clicks or keystrokes while open
  inside a `Dialog` — a Radix Popover/Dialog focus-scope conflict caused
  by two divergent resolved versions of `@radix-ui/react-focus-scope`;
  fixed by setting the Popover's `modal` prop and deduping the package
  version.
- Hydration mismatch warning caused by browser extensions (e.g.
  Colorzilla) injecting attributes onto `<body>` before React hydrates.

## [1.2.0] - 2026-07-06

### Added

- Animated UI throughout via `motion` (Framer Motion): crossfade page
  transitions between dashboard sections, a sliding active-indicator in
  the sidebar nav, staggered dashboard stat cards, animated resource-table
  row enter/exit and loading/error/empty state crossfades, and entrance +
  shake-on-error animations on the login/register cards. Respects the OS
  "reduce motion" preference via `MotionConfig`.
- New `Skeleton` UI primitive (`components/ui/skeleton.tsx`).
  `ResourceTable`'s loading state now renders skeleton rows (desktop) or
  skeleton cards (mobile) matching the real layout instead of a bare
  spinner, and the dashboard's auth-guard loading state is a skeleton of
  the whole shell (sidebar, header, stat cards) instead of a spinner too.
- `ResourceTable` is mobile-responsive: below the `sm` breakpoint, System
  Users, Roles, and Permissions render as stacked cards instead of a
  horizontally-scrolling table.
- New Tenant Business admin page (`/system/dashboard/tenant-business`):
  full create/edit/delete/restore UI with status/country filters and
  column sorting, permission-gated like every other admin page. Includes
  a logo upload control — the first file-upload widget in the frontend,
  backed by the existing `/system/uploads` endpoint.

### Changed

- Default dialog width increased (`sm:max-w-lg` → `sm:max-w-2xl`) for
  create/edit modals; the Roles dialog widened further to `sm:max-w-3xl`
  for its permissions checklist. The delete-confirmation dialog keeps the
  previous compact width.
- Buttons show a subtle press/scale animation on click.
- `useResourceList` now accepts an optional second `filters` argument
  merged into the list query string (used by the Tenant Business page's
  status/country filters and sorting); existing callers are unaffected.

### Fixed

- Two-column form grids in the Users/Roles/Permissions create/edit
  dialogs didn't collapse on mobile (`grid-cols-2` with no `sm:`
  breakpoint), cramping fields on small screens.

## [1.1.0] - 2026-07-06

### Added

- Full create / edit / delete UI for System Users, Roles, and Permissions,
  each gated by the signed-in user's actual permission set (no create
  button, edit action, or delete action renders unless the backend grants
  that permission key).
- Sidebar navigation filters itself to only the sections the user has
  `*:read` access to.
- New shadcn/ui primitives: `Dialog`, `Select`, `Checkbox`, `Textarea`.
- `useSession().hasPermission(key)` helper for permission checks in
  components.
- `useResourceList` hook: pagination, search, and manual refresh for any
  list endpoint.
- Role edit form: scrollable multi-select checklist of all permissions.
- User edit form: role dropdown, optional password field, status control.
- Guardrails mirrored from the backend in the UI: system records
  (`isSystem: true`) lock their key fields and disable delete; a role
  with active users, or your own account, cannot be deleted from the UI.

### Changed

- `ResourceTable` is now a presentational component (rows/pagination/search
  passed in as props) with an optional toolbar action slot and per-row
  actions column, decoupled from data fetching.

## [1.0.0] - 2026-07-06

### Added

- Initial Next.js 15 (App Router) + Tailwind CSS v4 + shadcn/ui scaffold.
- `/system/login` and `/system/register` pages; login redirects to
  `/system/dashboard`.
- Dashboard shell: responsive top navbar + sidebar (mobile slide-out
  `Sheet`) + main content area, with a stats overview page.
- Read-only, paginated, searchable list pages for System Users, Roles,
  and Permissions.
- Light / dark / system theme toggle via `next-themes`.
- API client (`src/lib/api.ts`): attaches the JWT bearer token and the
  mandatory `x-device-type` header, and transparently refreshes the
  access token once on a 401 using the CSRF-protected refresh endpoint.
- Client-side auth guard (`useSession`) that loads `/system/me` and
  redirects unauthenticated visitors to the login page.

[Unreleased]: ../../compare/frontend-v1.5.0...HEAD
[1.5.0]: ../../compare/frontend-v1.4.0...frontend-v1.5.0
[1.4.0]: ../../compare/frontend-v1.3.0...frontend-v1.4.0
[1.3.0]: ../../compare/frontend-v1.2.0...frontend-v1.3.0
[1.2.0]: ../../compare/frontend-v1.1.0...frontend-v1.2.0
[1.1.0]: ../../compare/frontend-v1.0.0...frontend-v1.1.0
[1.0.0]: ../../releases/tag/frontend-v1.0.0
