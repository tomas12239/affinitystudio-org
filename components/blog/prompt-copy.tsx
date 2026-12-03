"use client";
import { useEffect } from "react";

export default function PromptCopy() {
  useEffect(() => {
    const root = document.getElementById("blog-article") || document.getElementById("blog-index");
    if (!root) return;
    const copy = async (event: MouseEvent) => {
      const button = (event.target as Element).closest<HTMLButtonElement>("button.copy");
      if (!button || !root.contains(button)) return;
      const text = button.closest(".prompt")?.querySelector("pre")?.textContent;
      const status = document.getElementById("blog-copy-status");
      if (!text || !status) return;
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = "Prompt copied.";
        const label = button.querySelector("span");
        if (label) label.textContent = "Copied";
      } catch {
        status.textContent = "Copy unavailable. Select the prompt text to copy it.";
      }
    };
    root.addEventListener("click", copy);
    root.dataset.interactive = "ready";
    return () => { root.removeEventListener("click", copy); delete root.dataset.interactive; };
  }, []);
  return <p id="blog-copy-status" role="status" aria-live="polite" className="copy-status" />;
}
