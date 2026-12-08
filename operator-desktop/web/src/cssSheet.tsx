/*
 * CssSheet: a component's own CSS, applied without inline style text.
 *
 * The window's CSP (style-src 'self') refuses <style> elements with text in
 * them. It allows exactly one inline style, the empty one (its hash is in
 * the CSP), and it does not police the CSSOM, which is how the add-on already
 * sets its CSS variables. So CssSheet adds an empty <style> to the head and
 * writes the CSS into it rule by rule with insertRule.
 *
 * vite.config.mts points voice-glow's own <style> element here (see
 * voiceGlowCss there); nothing else in the add-on needs it.
 */
import { useLayoutEffect, useRef } from "react";

/** Top-level rules of a stylesheet, comments dropped; at-rules keep their nested blocks. */
export function splitRules(css: string): string[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: string[] = [];
  let depth = 0;
  let start = 0;
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        rules.push(text.slice(start, i + 1).trim());
        start = i + 1;
      }
    } else if (c === ";" && depth === 0) {
      // A statement at-rule, such as @import: not wanted here, and skipped.
      start = i + 1;
    }
  }
  return rules.filter(Boolean);
}

export function CssSheet({ children }: { children?: string | string[] }) {
  const css = Array.isArray(children) ? children.join("") : children ?? "";
  const el = useRef<HTMLStyleElement | null>(null);

  useLayoutEffect(() => {
    const s = document.createElement("style");
    s.dataset.cssSheet = "";
    document.head.appendChild(s);
    el.current = s;
    return () => {
      s.remove();
      el.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const sheet = el.current?.sheet;
    if (!sheet) return;
    while (sheet.cssRules.length) sheet.deleteRule(0);
    for (const rule of splitRules(css)) {
      try {
        sheet.insertRule(rule, sheet.cssRules.length);
      } catch {
        // A rule this engine does not understand; the rest still apply.
      }
    }
  }, [css]);

  return null;
}
