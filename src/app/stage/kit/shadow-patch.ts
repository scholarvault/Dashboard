/**
 * Adds CSS inside the shadow roots of RealtimeKit UI Kit components, for the
 * few rules its design tokens can't express (theme.ts, STAGE_PATCHES).
 *
 * The UI Kit is Stencil web components with open shadow roots, nested inside
 * each other, so a page stylesheet can't reach in. This walks every shadow
 * root under `root`, adopts the stylesheet into the ones whose host matches,
 * and watches each shadow root for components added later (a new tile when
 * someone joins, the sidebar when it opens). Returns a cleanup that stops
 * watching and takes the CSS out again, so a patch can be switched off
 * (e.g. chat off for attendees). `tune` runs once per matching component
 * (with its shadow root), for fixes CSS can't make; it may return a cleanup.
 */
export function patchShadows(root: Element, patches: Record<string, string>, tune: Record<string, (el: Element) => void | (() => void)> = {}): () => void {
  const tuners = new Map(Object.entries(tune).map(([tag, f]) => [tag.toUpperCase(), f] as const));
  const sheets = new Map(
    Object.entries(patches).map(([tag, css]) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      return [tag.toUpperCase(), sheet] as const;
    }),
  );
  const seen = new WeakSet<ShadowRoot>();
  const observers: MutationObserver[] = [];
  const patched: [ShadowRoot, CSSStyleSheet][] = [];
  const untune: (() => void)[] = [];

  const visit = (node: Node) => {
    if (!(node instanceof Element || node instanceof ShadowRoot || node instanceof DocumentFragment)) return;
    const els = node instanceof Element ? [node, ...node.querySelectorAll("*")] : [...node.querySelectorAll("*")];
    for (const el of els) {
      const sr = el.shadowRoot;
      if (!sr || seen.has(sr)) continue;
      const undo = tuners.get(el.tagName)?.(el);
      if (undo) untune.push(undo);
      seen.add(sr);
      const sheet = sheets.get(el.tagName);
      if (sheet) {
        sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, sheet];
        patched.push([sr, sheet]);
      }
      const mo = new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(visit)));
      mo.observe(sr, { childList: true, subtree: true });
      observers.push(mo);
      visit(sr);
    }
  };

  const top = new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(visit)));
  top.observe(root, { childList: true, subtree: true });
  visit(root);
  return () => {
    top.disconnect();
    observers.forEach((o) => o.disconnect());
    untune.forEach((f) => f());
    patched.forEach(([sr, sheet]) => (sr.adoptedStyleSheets = sr.adoptedStyleSheets.filter((s) => s !== sheet)));
  };
}
