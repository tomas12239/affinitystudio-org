"use client";
import { useEffect, useRef } from "react";

// Annual promotion is lowest priority: never interrupt an existing task or dialog.
export function annualPromotionBlocked() {
  if (document.visibilityState !== "visible") return true;
  return Array.from(document.querySelectorAll<HTMLElement>(
    '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-annual-blocking="true"]',
  )).some((node) => !node.closest('[data-annual-dialog="true"]') && node.getClientRects().length > 0);
}

export function useAnnualPromotionPriority({
  owner, eligible, blocked, opened, busy, onOpen, onSuspend,
}: {
  owner: string; eligible: boolean; blocked: boolean; opened: boolean; busy: boolean;
  onOpen: () => void; onSuspend: () => void;
}) {
  const current = useRef({ eligible, blocked, opened, busy, onOpen, onSuspend });
  current.current = { eligible, blocked, opened, busy, onOpen, onSuspend };
  useEffect(() => {
    if (!owner) return;
    let resolved = false;
    let lastActivity = Date.now();
    const draftStarted = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-annual-dialog="true"]')) return;
      lastActivity = Date.now();
      // A draft, uploaded file or selected tool belongs to the user for this visit.
      if (event.type === "input" || event.type === "change" ||
          (event.type === "pointerdown" && event.target instanceof Element && event.target.closest('[role="tab"]'))) resolved = true;
    };
    const check = () => {
      const c = current.current;
      if (document.querySelector('[data-entry-campaign="true"][data-state="open"]')) resolved = true;
      const obstructed = c.blocked || annualPromotionBlocked();
      if (obstructed) {
        lastActivity = Date.now();
        if (c.opened && !c.busy) { resolved = true; c.onSuspend(); }
        return;
      }
      if (c.opened) { resolved = true; return; }
      if (resolved || !c.eligible || Date.now() - lastActivity < 12000 ||
          document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return;
      try {
        const dismissed = Number(localStorage.getItem(`annual-upsell-dismissed:v1:${owner}`) || 0);
        if (Date.now() - dismissed < 7 * 86400000) { resolved = true; return; }
      } catch { resolved = true; return; }
      resolved = true;
      c.onOpen();
    };
    const events = ["pointerdown", "keydown", "input", "change", "scroll"];
    events.forEach((name) => document.addEventListener(name, draftStarted, { capture: true, passive: true }));
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "data-annual-blocking", "hidden"] });
    const timer = window.setInterval(check, 500);
    return () => {
      window.clearInterval(timer); observer.disconnect();
      events.forEach((name) => document.removeEventListener(name, draftStarted, true));
    };
  }, [owner]);
}
