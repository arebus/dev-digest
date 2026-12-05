/* useActiveSection — the section currently in view, from one IntersectionObserver. */
"use client";

import React from "react";
import { SECTION_ORDER, type SectionId } from "./constants";

/** How long an explicit click wins over the observer (the smooth scroll to the anchor). */
const CLICK_LOCK_MS = 1000;

/**
 * The last sections are short and cannot reach the observer's top band, so a click on their
 * link must set the active section itself: `select` holds until the scroll settles.
 */
export function useActiveSection(enabled: boolean): [SectionId, (id: SectionId) => void] {
  const [active, setActive] = React.useState<SectionId>(SECTION_ORDER[0]);
  const lockUntil = React.useRef(0);
  const select = React.useCallback((id: SectionId) => {
    lockUntil.current = Date.now() + CLICK_LOCK_MS;
    setActive(id);
  }, []);
  React.useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as Element).id;
          if (e.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        if (Date.now() < lockUntil.current) return;
        const first = SECTION_ORDER.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "-72px 0px -50% 0px" },
    );
    for (const id of SECTION_ORDER) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [enabled]);
  return [active, select];
}
