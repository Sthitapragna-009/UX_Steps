// UX Steps: extract a flow graph from the current Figma page.
// Run through the Figma MCP `use_figma` tool (load the figma-use skill first).
// It is read-only. It returns a flow JSON object in the UX Steps schema (without a profile; add one before analysing).
// Heuristics are intentionally simple; review the output before trusting it.
// Set PAGE_NAME to analyse a page other than the first one (use_figma resets to the first page each call).
const PAGE_NAME = null;
const MAX_BYTES = 180000;

async function uxStepsExtract(page = figma.currentPage) {
  if (typeof page.loadAsync === 'function') await page.loadAsync();
  const topFrames = page.children.filter((n) => ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION'].includes(n.type) && n.visible !== false);
  // Flatten sections into their frames
  const screens = [];
  for (const n of topFrames) {
    if (n.type === 'SECTION') screens.push(...n.children.filter((c) => ['FRAME', 'COMPONENT', 'INSTANCE'].includes(c.type)));
    else screens.push(n);
  }
  const screenOf = new Map();
  const walk = (node, root) => {
    screenOf.set(node.id, root.id);
    if ('children' in node) for (const c of node.children) walk(c, root);
  };
  for (const s of screens) walk(s, s);

  const INPUT_RE = /input|text ?field|textfield|field|select|dropdown|checkbox|toggle|switch|otp|pin ?pad|search ?bar/i;
  const BUTTON_RE = /button|btn|cta|link|chip|tab|menu ?item/i;
  const PRIMARY_RE = /primary|filled|solid|main/i;
  const OVERLAY_RE = /modal|dialog|sheet|overlay|popover|alert|toast|snackbar/i;

  const textOf = (node) => {
    const out = [];
    const rec = (n) => { if (n.type === 'TEXT' && n.visible !== false && n.characters.trim()) out.push(n.characters.trim()); if ('children' in n) n.children.forEach(rec); };
    rec(node);
    return out;
  };
  const kindOf = (name, label) => {
    const s = `${name} ${label}`.toLowerCase();
    if (/otp|one.?time|verification code/.test(s)) return 'otp';
    if (/\bpin\b(?! ?code)/.test(s)) return 'pin';
    if (/e-?mail/.test(s)) return 'email';
    if (/phone|mobile/.test(s)) return 'phone';
    if (/post ?code|zip|pin ?code|postal/.test(s)) return 'postcode';
    if (/card number/.test(s)) return 'card_number';
    if (/amount|price|₹|\$|€|£/.test(s)) return 'amount';
    if (/date|dob|birth/.test(s)) return 'date';
    if (/full name|^name$/.test(s)) return 'full_name';
    if (/select|dropdown|picker/.test(s)) return 'selection';
    if (/checkbox/.test(s)) return 'checkbox';
    if (/toggle|switch/.test(s)) return 'toggle';
    return 'free_text_short';
  };

  const frames = [];
  const edges = [];
  for (const s of screens) {
    const inputs = [];
    const actions = [];
    const components = [];
    const visit = (n) => {
      if (n.visible === false) return;
      const nm = n.name || '';
      if (n.type === 'INSTANCE') components.push(nm);
      if (INPUT_RE.test(nm) && n.type !== 'TEXT') {
        const t = textOf(n);
        inputs.push({ label: t[0] || nm, kind: kindOf(nm, t[0] || ''), figma_node: n.id });
        return;
      }
      const isButton = BUTTON_RE.test(nm) || (n.reactions && n.reactions.length > 0);
      if (isButton && n.type !== 'TEXT' && n !== s) {
        const t = textOf(n);
        actions.push({ label: t[0] || nm, emphasis: PRIMARY_RE.test(nm) ? 'primary' : undefined, bounds: 'absoluteBoundingBox' in n && n.absoluteBoundingBox ? [n.absoluteBoundingBox.x, n.absoluteBoundingBox.y, n.absoluteBoundingBox.width, n.absoluteBoundingBox.height] : undefined, figma_node: n.id });
      }
      if (n.reactions) {
        for (const r of n.reactions) {
          const acts = r.actions || (r.action ? [r.action] : []);
          for (const a of acts) {
            if (!a) continue;
            if (a.type === 'NODE') {
              const dest = a.destinationId ? (screenOf.get(a.destinationId) || a.destinationId) : null;
              edges.push({ from: s.id, to: dest, navigation: a.navigation || 'NAVIGATE', trigger: r.trigger && r.trigger.type, via_label: textOf(n)[0] || n.name });
            } else if (a.type === 'BACK' || a.type === 'CLOSE') {
              edges.push({ from: s.id, navigation: a.type, trigger: r.trigger && r.trigger.type });
            } else if (a.type === 'URL') {
              edges.push({ from: s.id, navigation: 'URL', trigger: r.trigger && r.trigger.type });
            } else if (a.type === 'CONDITIONAL') {
              edges.push({ from: s.id, to: null, navigation: 'CONDITIONAL', note: 'conditional branch: model each branch manually' });
            }
          }
        }
      }
      if ('children' in n) n.children.forEach(visit);
    };
    visit(s);
    frames.push({
      id: s.id,
      name: s.name,
      text: textOf(s).slice(0, 40),
      inputs,
      actions,
      components: [...new Set(components)].slice(0, 40),
      is_overlay: OVERLAY_RE.test(s.name) || undefined,
    });
  }
  // Mark overlay targets
  for (const e of edges) if (e.navigation === 'OVERLAY' && e.to) { const f = frames.find((x) => x.id === e.to); if (f) f.is_overlay = true; }
  const starts = (page.flowStartingPoints || []).map((p) => screenOf.get(p.nodeId) || p.nodeId);
  return {
    source: 'figma_reactions',
    figma: { page: page.name, page_id: page.id, flows: (page.flowStartingPoints || []).map((p) => p.name) },
    frames,
    edges,
    starts,
    goals: [],
    notes: ['Set goals, time_to_value_event, value_release, actors and profile before analysing.', 'CONDITIONAL edges need manual branch modelling.'],
  };
}

// For use_figma: top-level await + return (the tool wraps this in an async context).
let targetPage = figma.currentPage;
if (PAGE_NAME) {
  const found = figma.root.children.find((p) => p.name === PAGE_NAME);
  if (!found) return { error: `No page named "${PAGE_NAME}"`, pages: figma.root.children.map((p) => p.name) };
  await figma.setCurrentPageAsync(found);
  targetPage = found;
}
const result = await uxStepsExtract(targetPage);
let size = JSON.stringify(result).length;
if (size > MAX_BYTES) {
  for (const f of result.frames) { f.text = f.text.slice(0, 8); f.components = f.components.slice(0, 8); }
  result.notes.push('Output trimmed to fit: text and component lists shortened to 8 items per frame.');
  size = JSON.stringify(result).length;
  if (size > MAX_BYTES) return { error: 'Page too large for one call; split it into sections and extract each.', frames: result.frames.length };
}
return result;
