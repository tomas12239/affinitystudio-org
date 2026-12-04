"use client";

import { useEffect } from "react";

const GOOGLE_TRANSLATE_DOM_GUARD_KEY = Symbol.for(
  "affinitystudio.google-translate-dom-guard",
);

function isNodeNotFoundError(error: unknown) {
  const domError = error as { code?: number; name?: string } | null;
  const notFoundCode =
    typeof DOMException === "undefined" ? 8 : DOMException.NOT_FOUND_ERR;

  return domError?.name === "NotFoundError" || domError?.code === notFoundCode;
}

/** Keeps React reconciliation safe if a browser translator replaces text nodes. */
export default function GoogleTranslateDomGuard() {
  useEffect(() => {
    if (typeof Node === "undefined") return;

    const guardedPrototype = Node.prototype as typeof Node.prototype &
      Record<PropertyKey, unknown>;
    if (guardedPrototype[GOOGLE_TRANSLATE_DOM_GUARD_KEY]) return;

    const originalRemoveChild = Node.prototype.removeChild;
    const originalInsertBefore = Node.prototype.insertBefore;

    // A module-level boolean is not enough here: the same client module can be
    // evaluated again after HMR, route chunk replacement, or an injected
    // browser translator. Mark the native prototype itself so the wrappers can
    // never wrap one another and recurse until the call stack overflows.
    Object.defineProperty(guardedPrototype, GOOGLE_TRANSLATE_DOM_GUARD_KEY, {
      configurable: false,
      enumerable: false,
      value: true,
      writable: false,
    });

    Node.prototype.removeChild = function <T extends Node>(child: T): T {
      try {
        return originalRemoveChild.call(this, child) as T;
      } catch (error) {
        if (isNodeNotFoundError(error)) {
          return child.parentNode
            ? (originalRemoveChild.call(child.parentNode, child) as T)
            : child;
        }
        throw error;
      }
    };

    Node.prototype.insertBefore = function <T extends Node>(
      newNode: T,
      referenceNode: Node | null
    ): T {
      try {
        return originalInsertBefore.call(this, newNode, referenceNode) as T;
      } catch (error) {
        if (
          isNodeNotFoundError(error) &&
          referenceNode &&
          referenceNode.parentNode !== this
        ) {
          return this.appendChild(newNode) as T;
        }
        throw error;
      }
    };
  }, []);

  return null;
}
