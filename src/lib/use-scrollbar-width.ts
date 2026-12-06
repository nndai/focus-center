"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Measures the live vertical scrollbar width (`offsetWidth - clientWidth`) of a
 * scrollable element so layouts can compensate without shifting content when the
 * scrollbar appears or disappears (and remain untouched on 0px overlay scrollbars).
 */
export function useScrollbarWidth(
  ref: RefObject<HTMLElement | null>,
  active = true
): number {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!active) {
      setWidth(0);
      return;
    }
    const el = ref.current;
    if (!el) return;

    const measure = () => {
      const next = Math.max(0, el.offsetWidth - el.clientWidth);
      setWidth((prev) => (prev === next ? prev : next));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true, characterData: true });

    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [ref, active]);

  return width;
}
