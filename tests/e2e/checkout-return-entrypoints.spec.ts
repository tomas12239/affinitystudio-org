import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

// Catch new checkout entry points that bypass original-page return tracking.
test("every Stripe checkout entry preserves its source page and tracks the session", () => {
  const failures: string[] = [];
  let entries = 0;
  function scan(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const file = join(directory, entry.name);
      if (entry.isDirectory()) { scan(file); continue; }
      if (!/\.tsx?$/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
      let createsCheckout = false;
      function visit(node: ts.Node) {
        if (ts.isCallExpression(node) && node.expression.getText(source) === "fetch" &&
          node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === "/api/checkout") createsCheckout = true;
        ts.forEachChild(node, visit);
      }
      visit(source);
      if (!createsCheckout) continue;
      entries++;
      if (!/cancel_url\s*:\s*checkoutCancelUrl\(\)/.test(text) &&
          !/const cancelUrl = checkoutCancelUrl\(\)/.test(text)) failures.push(`${file}: missing original-page cancel URL`);
      if (!/redirectToCheckout\([^;]*session_id\)/.test(text)) failures.push(`${file}: missing checkout session tracking`);
    }
  }
  scan("components");
  expect(entries).toBeGreaterThanOrEqual(4);
  expect(failures).toEqual([]);
});
