"use client";

import * as React from "react";
import { readStored, writeStored } from "@/lib/storage";

const SECTIONS_KEY = "sidebar.sections";

function parse(raw: string | null): string[] | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === "string") : null;
  } catch {
    return null;
  }
}

/**
 * Which sidebar sections are expanded, remembered per browser.
 *
 * Until the user has toggled anything, `defaultOpen` wins - which is how the
 * section holding the current page opens itself on a first visit. The first
 * toggle writes the whole set, and from then on the stored value is the answer
 * for every section.
 *
 * Like `useSidebarCollapsed`, it renders the default on the server and on the
 * first paint, then adopts storage in an effect: reading storage during render
 * would make the markup disagree with the server's and break hydration.
 */
export function useSidebarSections(
  defaultOpen: string[],
): [(section: string) => boolean, (section: string) => void] {
  const [stored, setStored] = React.useState<string[] | null>(null);

  React.useEffect(() => {
    setStored(parse(readStored(SECTIONS_KEY)));
  }, []);

  const open = stored ?? defaultOpen;

  const isOpen = React.useCallback(
    (section: string) => open.includes(section),
    [open],
  );

  const toggle = React.useCallback(
    (section: string) => {
      const next = open.includes(section)
        ? open.filter((name) => name !== section)
        : [...open, section];
      writeStored(SECTIONS_KEY, JSON.stringify(next));
      setStored(next);
    },
    [open],
  );

  return [isOpen, toggle];
}
