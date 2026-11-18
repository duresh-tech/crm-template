"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeftRight, Building, Building2, ChevronRight, Contact, CreditCard, Globe, KeyRound, LayoutDashboard, LayoutList, Mail, MapPin, Network, Percent, RefreshCw, Route, Settings2, ShieldCheck, SlidersHorizontal, UserCog, Users, Wifi } from "lucide-react";

import { cn } from "@/lib/utils";
import { useSidebarSections } from "@/hooks/use-sidebar-sections";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: string;
  /** Groups items under a collapsible section header. */
  section?: string;
}

/**
 * The system console's pages, in the order they appear in the rail.
 *
 * Sections are the unit of navigation here, not decoration: each one
 * collapses, and `NAV_ITEMS` is also what the command palette and the
 * breadcrumb read, so an item's section is the name the user sees in all
 * three places. Keep each section small enough to scan - that is the whole
 * point of having them.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/system/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard:view", section: "Main" },

  // The businesses themselves, and the people attached to them.
  { href: "/system/dashboard/tenant-business", label: "Tenant Business", icon: Building2, permission: "tenant-business:list", section: "Tenants" },
  { href: "/system/dashboard/tenant-mapped-business", label: "Tenant Mapped Business", icon: Network, permission: "tenant-mapped-business:list", section: "Tenants" },
  { href: "/system/dashboard/tenant-business-domains", label: "Business Domains", icon: Globe, permission: "tenant-business-domains:list", section: "Tenants" },
  { href: "/system/dashboard/tenant-users", label: "Tenant Users", icon: UserCog, permission: "tenant-users:read", section: "Tenants" },
  { href: "/system/dashboard/tenant-customers", label: "Customers", icon: Contact, permission: "tenant-customers:view", section: "Tenants" },

  // The catalogue of per-business settings, the values themselves, and the
  // backfill that gets a definition onto businesses that predate it.
  { href: "/system/dashboard/setting-definitions", label: "Setting Definitions", icon: Settings2, permission: "setting-definitions:list", section: "Business Settings" },
  { href: "/system/dashboard/tenant-business-settings", label: "Business Settings", icon: SlidersHorizontal, permission: "tenant-business-settings:list", section: "Business Settings" },
  { href: "/system/dashboard/settings-sync", label: "Settings Sync", icon: RefreshCw, permission: "settings-sync:logs", section: "Business Settings" },

  // Day-to-day reference data a business runs on.
  { href: "/system/dashboard/tenant-business-branches", label: "Business Branches", icon: Building, permission: "tenant-business-branches:list", section: "Operations" },
  { href: "/system/dashboard/tenant-network-providers", label: "Network Providers", icon: Wifi, permission: "tenant-network-providers:list", section: "Operations" },
  { href: "/system/dashboard/tenant-mail-config", label: "Mail Config", icon: Mail, permission: "tenant-mail-config:list", section: "Operations" },
  { href: "/system/dashboard/tenant-places", label: "Places", icon: MapPin, permission: "tenant-places:list", section: "Operations" },
  { href: "/system/dashboard/tenant-streets", label: "Streets", icon: Route, permission: "tenant-streets:list", section: "Operations" },

  { href: "/system/dashboard/tenant-tax-types", label: "Tax Types", icon: Percent, permission: "tenant-tax-types:list", section: "Finance" },
  { href: "/system/dashboard/tenant-payment-modes", label: "Payment Modes", icon: CreditCard, permission: "tenant-payment-modes:list", section: "Finance" },
  { href: "/system/dashboard/tenant-in-ex-categories", label: "Income & Expense Categories", icon: ArrowLeftRight, permission: "tenant-in-ex-categories:list", section: "Finance" },

  // Who may do what, and which machines may call the API.
  { href: "/system/dashboard/users", label: "System Users", icon: Users, permission: "system-users:read", section: "Access" },
  { href: "/system/dashboard/roles", label: "Roles", icon: ShieldCheck, permission: "roles:read", section: "Access" },
  { href: "/system/dashboard/permissions", label: "Permissions", icon: KeyRound, permission: "permissions:read", section: "Access" },
  { href: "/system/dashboard/api-keys", label: "API Keys", icon: KeyRound, permission: "api-keys:list", section: "Access" },
  { href: "/system/dashboard/api-key-scope-templates", label: "API Key Scope Templates", icon: LayoutList, permission: "api-key-scope-templates:list", section: "Access" },

  { href: "/system/dashboard/app-settings", label: "App Settings", icon: SlidersHorizontal, permission: "app-settings:view", section: "System" },
];

interface NavSection {
  section: string;
  items: NavItem[];
}

/**
 * The sections, in first-appearance order, holding only the items that
 * survived the permission filter.
 *
 * Grouping properly rather than emitting a header whenever `section` changes
 * means a section whose every item was filtered away disappears with them -
 * the old rule tied the header to the first surviving item, so a header could
 * outlive its contents.
 */
function groupSections(items: NavItem[]): NavSection[] {
  const map = new Map<string, NavItem[]>();
  for (const item of items) {
    const name = item.section ?? "";
    const existing = map.get(name);
    if (existing) existing.push(item);
    else map.set(name, [item]);
  }
  return Array.from(map, ([section, sectionItems]) => ({ section, items: sectionItems }));
}

interface SidebarNavProps {
  onNavigate?: () => void;
  hasPermission?: (permissionKey: string) => boolean;
  instanceId?: string;
  navItems?: NavItem[];
  rootHref?: string;
  /** Icon-only rail - labels and section headers collapse away. */
  collapsed?: boolean;
  /** "horizontal" renders the mobile strip: one sideways-scrolling row. */
  orientation?: "vertical" | "horizontal";
}

export function SidebarNav({
  onNavigate,
  hasPermission,
  instanceId = "default",
  navItems = NAV_ITEMS,
  rootHref = "/system/dashboard",
  collapsed = false,
  orientation = "vertical",
}: SidebarNavProps) {
  const pathname = usePathname();
  const horizontal = orientation === "horizontal";
  const items = React.useMemo(
    () => (hasPermission ? navItems.filter((item) => hasPermission(item.permission)) : navItems),
    [navItems, hasPermission],
  );

  /**
   * The one active item: the longest href that matches whole path segments.
   *
   * A bare `startsWith` lights every item whose href is a prefix of another -
   * /tenant-business would match while /tenant-business-branches is open, so
   * two items, and now two sections, would claim to be current.
   */
  const activeHref = React.useMemo(() => {
    const matches = items
      .map((item) => item.href)
      .filter((href) =>
        href === rootHref
          ? pathname === href
          : pathname === href || pathname.startsWith(`${href}/`),
      );
    return matches.sort((a, b) => b.length - a.length)[0] ?? null;
  }, [items, pathname, rootHref]);

  const sections = React.useMemo(() => groupSections(items), [items]);
  const activeSection = React.useMemo(
    () => sections.find((group) => group.items.some((item) => item.href === activeHref))?.section,
    [sections, activeHref],
  );

  const defaultOpen = React.useMemo(
    () => ["Main", activeSection].filter((name): name is string => Boolean(name)),
    [activeSection],
  );
  const [isOpen, toggleSection] = useSidebarSections(defaultOpen);

  // In the strip the active item can sit off-screen, so pull it into view.
  const activeRef = React.useRef<HTMLAnchorElement>(null);
  React.useEffect(() => {
    if (!horizontal) return;
    activeRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [horizontal, pathname]);

  function renderLink(item: NavItem, indented = false) {
    const active = item.href === activeHref;
    return (
      <Link
        key={item.href}
        ref={active ? activeRef : undefined}
        href={item.href}
        onClick={onNavigate}
        title={item.label}
        className={cn(
          "relative flex min-w-0 items-center rounded-lg py-2 text-sm font-medium transition-colors",
          horizontal ? "shrink-0 gap-2 px-3" : "gap-3 px-3",
          collapsed && !horizontal && "justify-center px-0",
          indented && "pl-9",
          active ? "text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
        )}
      >
        {active && (
          <motion.span
            layoutId={`active-nav-pill-${instanceId}`}
            className={cn(
              "absolute inset-0 rounded-lg bg-[var(--sidebar-active-bg)]",
              !horizontal && "border-l-2 border-[var(--sidebar-active-border)]",
              horizontal && "border-b-2 border-[var(--sidebar-active-border)]",
            )}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
          />
        )}
        <item.icon className="relative z-10 size-4 shrink-0" />
        {!(collapsed && !horizontal) && (
          <span className="relative z-10 truncate whitespace-nowrap">{item.label}</span>
        )}
      </Link>
    );
  }

  // The strip and the icon rail have no room for a header or a disclosure
  // control, so both stay flat; the rail keeps a rule between sections.
  if (horizontal || collapsed) {
    return (
      <nav
        className={cn(
          horizontal
            ? // `scrollbar-none` keeps the strip clean; it stays swipeable/trackpad-scrollable.
              "flex items-center gap-1 overflow-x-auto px-2 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : "grid gap-1 px-2",
        )}
      >
        {sections.map((group, index) => (
          <React.Fragment key={group.section || index}>
            {!horizontal && index > 0 && (
              <div className="mx-3 my-2 border-t border-white/10" />
            )}
            {group.items.map((item) => renderLink(item))}
          </React.Fragment>
        ))}
      </nav>
    );
  }

  return (
    <nav className="grid gap-1 px-2">
      {sections.map((group, index) => {
        // An item with no section at all keeps the old ungrouped behaviour.
        if (!group.section) {
          return (
            <React.Fragment key={index}>{group.items.map((item) => renderLink(item))}</React.Fragment>
          );
        }

        // The section holding the current page is open whatever is stored, so
        // collapsing it and navigating into it cannot hide where you are.
        const open = isOpen(group.section) || group.section === activeSection;
        const holdsActive = group.section === activeSection;
        const panelId = `nav-section-${instanceId}-${group.section.replace(/[^a-z0-9]/gi, "")}`;

        return (
          <div key={group.section} className={cn(index > 0 && "mt-2")}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => toggleSection(group.section)}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold tracking-wide uppercase transition-colors",
                holdsActive
                  ? "text-white/70 hover:bg-white/5"
                  : "text-white/40 hover:bg-white/5 hover:text-white/70",
              )}
            >
              <span className="min-w-0 flex-1 truncate text-left">{group.section}</span>
              <ChevronRight
                aria-hidden="true"
                className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
              />
            </button>
            {open && (
              <div id={panelId} className="mt-1 grid gap-1">
                {group.items.map((item) => renderLink(item))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
