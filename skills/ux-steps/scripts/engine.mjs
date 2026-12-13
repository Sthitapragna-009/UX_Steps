// UX Steps engine: deterministic flow measurement, guard-rail classification and proposal checks.
// No dependencies. Node >= 18. All rule content lives in ../data/*.json.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(HERE, '..', 'data');
const load = (f) => JSON.parse(readFileSync(join(DATA_DIR, f), 'utf8'));

export const DATA = {
  profiles: load('profiles.json'),
  klm: load('klm-operators.json'),
  patterns: load('patterns.json'),
  guardrails: load('guardrails.json'),
  lexicon: load('lexicon.json'),
  classifier: load('classifier.json'),
  failures: load('failure-modes.json'),
  models: load('business-models.json'),
};

const VERDICT_ORDER = ['LOCK', 'IMPROVE', 'SLUDGE', 'REDUCIBLE', 'ACCELERATE', 'VERIFY', 'OK'];
const CRIT_ORDER = ['reversible', 'financial', 'irreversible', 'safety'];
const NAV_SCREEN = new Set(['NAVIGATE', 'OVERLAY', 'SWAP', 'INFERRED', 'CONDITIONAL']);
const NAV_INSCREEN = new Set(['SCROLL_TO', 'CHANGE_TO']);
const NAV_RETURN = new Set(['BACK', 'CLOSE']);
const PATH_LIMIT = 2000; // frames above which path enumeration is skipped in favour of Dijkstra only

// ---------- text matching ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SUFFIX = '(?:s|es|d|ed|ing|ment|ments)?';
const reCache = new Map();
function termRegex(term) {
  if (reCache.has(term)) return reCache.get(term);
  const t = term.toLowerCase();
  const startsLetter = /^[\p{L}\p{N}]/u.test(t);
  const endsLetter = /[\p{L}\p{N}]$/u.test(t);
  const body = esc(t).replace(/\\ /g, '\\s+');
  const re = new RegExp(
    (startsLetter ? '(?<![\\p{L}\\p{N}])' : '') + body + (endsLetter ? SUFFIX + '(?![\\p{L}\\p{N}])' : ''),
    'iu'
  );
  reCache.set(term, re);
  return re;
}
export function normalise(s) {
  return String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
}
function stripExcluded(text, extra = []) {
  let t = text;
  for (const ex of [...(DATA.lexicon.matching?.exclude ?? []), ...extra]) t = t.replace(termRegex(ex), ' ');
  return t;
}
export function matchAny(text, terms, exclude = []) {
  const t = stripExcluded(normalise(text), exclude);
  const hits = [];
  for (const term of terms ?? []) if (termRegex(normalise(term)).test(t)) hits.push(term);
  return hits;
}
const regexAny = (text, patterns) => (patterns ?? []).some((p) => new RegExp(p, 'iu').test(normalise(text)));

// ---------- profile ----------
export function resolveProfile(input = {}) {
  const warnings = [];
  const dims = DATA.profiles.dimensions;
  const presets = DATA.profiles.presets;
  let presetId = input.preset;
  let preset = presets[presetId];
  if (!presetId) warnings.push('No preset given: every dimension uses its most protective default.');
  else if (!preset) {
    warnings.push(`Unknown preset "${presetId}": every dimension uses its most protective default. Known presets: ${Object.keys(presets).join(', ')}.`);
    preset = undefined;
    presetId = null;
  } else if (preset.status === 'deferred') {
    warnings.push(`Preset "${presetId}" is not calibrated yet (later milestone): results lean protective and need expert review.`);
  }
  const profile = { preset: presetId, thresholds: { ...(preset?.thresholds ?? {}) }, enforce: [...(preset?.enforce ?? [])], prioritisation: preset?.prioritisation ?? 'conversion_with_harm_guard', defaulted: [] };
  const overrides = input.overrides ?? {};
  for (const [key, def] of Object.entries(dims)) {
    let v = overrides[key] ?? preset?.[key];
    if (v !== undefined && def.values && !def.multi && !def.values.includes(v)) {
      warnings.push(`Invalid value "${v}" for ${key}; using protective default "${def.protective_default}".`);
      v = undefined;
    }
    if (v !== undefined && def.multi) {
      const arr = Array.isArray(v) ? v : [v];
      const bad = arr.filter((x) => !def.values.includes(x));
      if (bad.length) warnings.push(`Unknown ${key} value(s) ${bad.join(', ')} ignored.`);
      v = arr.filter((x) => def.values.includes(x));
      if (!v.length) v = undefined;
    }
    if (v === undefined) {
      v = def.protective_default;
      if (key !== 'time_to_value_event') profile.defaulted.push(key);
    }
    profile[key] = v;
  }
  for (const k of Object.keys(overrides)) if (!dims[k]) warnings.push(`Unknown profile dimension "${k}" ignored.`);
  profile.usage = input.usage ?? null;
  return { profile, warnings };
}

// ---------- validation ----------
export function validateFlow(flow) {
  const errors = [];
  const warnings = [];
  if (!flow || typeof flow !== 'object') return { errors: ['Flow must be a JSON object.'], warnings };
  if (!Array.isArray(flow.frames) || flow.frames.length === 0) errors.push('Flow needs at least one frame in "frames".');
  if (flow.edges !== undefined && !Array.isArray(flow.edges)) errors.push('"edges" must be an array.');
  const ids = new Set();
  for (const f of flow.frames ?? []) {
    if (!f || typeof f.id !== 'string' || !f.id) { errors.push('Every frame needs a string "id".'); continue; }
    if (ids.has(f.id)) errors.push(`Duplicate frame id "${f.id}".`);
    ids.add(f.id);
    if (f.inputs && !Array.isArray(f.inputs)) errors.push(`Frame "${f.id}": "inputs" must be an array.`);
    if (f.actions && !Array.isArray(f.actions)) errors.push(`Frame "${f.id}": "actions" must be an array.`);
  }
  for (const e of flow.edges ?? []) {
    if (!e || typeof e.from !== 'string') { errors.push('Every edge needs a "from" frame id.'); continue; }
    if (!ids.has(e.from)) warnings.push(`Edge from unknown frame "${e.from}" ignored.`);
  }
  for (const s of flow.starts ?? []) if (!ids.has(s)) warnings.push(`Start "${s}" is not a frame id.`);
  for (const g of flow.goals ?? []) if (!ids.has(g)) warnings.push(`Goal "${g}" is not a frame id.`);
  return { errors, warnings };
}

// ---------- frame helpers ----------
function frameText(f) {
  const parts = [f.name, ...(f.text ?? []), ...(f.components ?? [])];
  for (const i of f.inputs ?? []) parts.push(i.label);
  for (const a of f.actions ?? []) parts.push(a.label);
  return normalise(parts.filter(Boolean).join(' | '));
}
const inputText = (f) => normalise((f.inputs ?? []).map((i) => i.label).join(' | '));
const lex = (k) => DATA.lexicon.flow_patterns[k] ?? [];
function frameHasMoney(f) {
  const t = frameText(f);
  return matchAny(t, DATA.lexicon.critical_terms.money).length > 0 || new RegExp(DATA.lexicon.currency_regex, 'iu').test(t);
}
export function releaseKind(f) {
  if (!f || !f.value_release) return null;
  if (f.value_release === true) return 'any';
  return String(f.value_release).toLowerCase() === 'publication' ? 'publication' : 'money';
}
function frameIrreversible(f) {
  return !!f.irreversible || matchAny(frameText(f), DATA.lexicon.critical_terms.irreversible).length > 0;
}
const isOverlay = (f, incoming) => !!f.is_overlay || incoming.some((e) => e.navigation === 'OVERLAY');

function fieldSeconds(input, ops, device) {
  const K = ops.K.seconds, M = ops.M.seconds, PB = ops.P.seconds + ops.B.seconds;
  if (input.prefilled) return { seconds: 0, mental: 0 };
  if (input.autofill) return { seconds: PB, mental: 0 };
  const kind = input.kind ?? 'free_text_short';
  if (kind === 'voice' || /\b(voice|dictat)/.test(normalise(input.label))) return { seconds: 0, mental: 1 };
  if (kind === 'selection') return { seconds: PB * 2 + M, mental: 1 };
  if (kind === 'toggle') return { seconds: PB, mental: 0 };
  const est = DATA.klm.field_entry_estimates;
  const chars = est[kind] ?? est.free_text_short;
  const homing = device === 'desktop' ? ops.H.seconds : 0;
  return { seconds: PB + homing + M + chars * K, mental: 1 };
}

function frameCost(f, profile) {
  const ops = DATA.klm.operators;
  const M = ops.M.seconds;
  let seconds = 0, mentals = 0, fields = 0, optionalFields = 0;
  for (const i of f.inputs ?? []) {
    const c = fieldSeconds(i, ops, profile.device);
    seconds += c.seconds; mentals += c.mental;
    if (!i.prefilled) fields += 1;
    if (i.optional) optionalFields += 1;
  }
  const decisions = decisionCount(f);
  if (decisions >= 2) { seconds += M; mentals += 1; } // one M per genuine decision
  const rep = Math.max(1, Math.floor(Number(f.repeat) || 1));
  if (rep > 1) { seconds = seconds * rep + (rep - 1) * (DATA.klm.operators.P.seconds + DATA.klm.operators.B.seconds); fields *= rep; }
  return { seconds, mentals, fields, optionalFields, decisions };
}
function decisionCount(f) {
  const acts = (f.actions ?? []).filter((a) => !/^(back|close|cancel|skip|×|x)$/i.test(normalise(a.label)));
  return acts.length;
}
function isConfirmLike(f, inc) {
  if (!isOverlay(f, inc ?? [])) {
    const n = (f.actions ?? []).length;
    return (f.inputs ?? []).length === 0 && n >= 1 && n <= 3 && matchAny(frameText(f), lex('confirm_page')).length > 0;
  }
  if (matchAny(frameText(f), lex('confirm')).length) return true;
  const n = (f.actions ?? []).length;
  return (f.inputs ?? []).length === 0 && n >= 2 && n <= 3; // a yes/no modal is a confirmation whatever its wording
}
const tapSeconds = () => DATA.klm.operators.P.seconds + DATA.klm.operators.B.seconds;

// ---------- graph ----------
function buildGraph(flow, profile) {
  const frames = new Map(flow.frames.map((f) => [f.id, f]));
  const out = new Map(), inc = new Map();
  for (const id of frames.keys()) { out.set(id, []); inc.set(id, []); }
  const defects = [];
  const inScreenTaps = new Map();
  const g_url = {};
  for (const e of flow.edges ?? []) {
    if (!frames.has(e.from)) continue;
    const nav = e.navigation ?? 'NAVIGATE';
    if (nav === 'URL') { (g_url[e.from] ??= []).push(e); continue; }
    if (NAV_RETURN.has(nav)) continue;
    if (NAV_INSCREEN.has(nav)) { inScreenTaps.set(e.from, (inScreenTaps.get(e.from) ?? 0) + 1); continue; }
    if (e.to === null || e.to === undefined || !frames.has(e.to)) {
      defects.push({ type: 'null_destination', frame: e.from, detail: `"${e.via_label ?? nav}" on "${frames.get(e.from).name ?? e.from}" points to ${e.to == null ? 'nothing' : `missing frame "${e.to}"`}.` });
      continue;
    }
    if (e.to === e.from) { inScreenTaps.set(e.from, (inScreenTaps.get(e.from) ?? 0) + 1); continue; }
    const edge = { ...e, navigation: nav };
    out.get(e.from).push(edge);
    inc.get(e.to).push(edge);
  }
  return { frames, out, inc, defects, inScreenTaps, urlEdges: g_url };
}

function resolveEnds(flow, g, warnings) {
  let starts = (flow.starts ?? []).filter((s) => g.frames.has(s));
  let goals = (flow.goals ?? []).filter((s) => g.frames.has(s));
  const ids = [...g.frames.keys()];
  if (!starts.length) {
    starts = ids.filter((id) => g.inc.get(id).length === 0);
    if (!starts.length) starts = [ids[0]];
    warnings.push(`No valid start declared; assumed ${starts.map((s) => `"${s}"`).join(', ')}.`);
  }
  if (!goals.length) {
    goals = ids.filter((id) => g.out.get(id).length === 0 && !starts.includes(id));
    if (!goals.length) goals = [ids[ids.length - 1]];
    warnings.push(`No valid goal declared; assumed ${goals.map((s) => `"${s}"`).join(', ')}. Declare goals for reliable results.`);
  }
  return { starts, goals };
}

// Dijkstra over frames; weight = tap into frame + frame cost + edge wait.
function shortestPath(g, costs, start, goal) {
  const dist = new Map([[start, costs.get(start).seconds]]);
  const prev = new Map();
  const done = new Set();
  const queue = [[dist.get(start), start]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, u] = queue.shift();
    if (done.has(u)) continue;
    done.add(u);
    if (u === goal) break;
    for (const e of g.out.get(u)) {
      const w = tapSeconds() + costs.get(e.to).seconds + (e.wait_seconds ?? 0);
      const nd = d + w;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { from: u, edge: e }); queue.push([nd, e.to]); }
    }
  }
  if (!dist.has(goal)) return null;
  const frames = [goal]; const edges = [];
  let cur = goal;
  while (cur !== start) { const p = prev.get(cur); edges.unshift(p.edge); frames.unshift(p.from); cur = p.from; }
  return { frames, edges };
}
function reachable(g, starts) {
  const seen = new Set(starts); const stack = [...starts];
  while (stack.length) { const u = stack.pop(); for (const e of g.out.get(u)) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); } }
  return seen;
}
function countSimplePaths(g, start, goal, cap = 50) {
  let n = 0; const onPath = new Set();
  const dfs = (u, depth) => {
    if (n >= cap || depth > 40) return;
    if (u === goal) { n++; return; }
    onPath.add(u);
    for (const e of g.out.get(u)) if (!onPath.has(e.to)) dfs(e.to, depth + 1);
    onPath.delete(u);
  };
  dfs(start, 0);
  return n;
}
function enumeratePaths(g, start, goal, cap = 300, maxDepth = 60) {
  const out = []; const frames = [start]; const edges = []; const on = new Set([start]);
  const dfs = (u) => {
    if (out.length >= cap) return;
    if (u === goal) { out.push({ frames: [...frames], edges: [...edges] }); return; }
    if (frames.length > maxDepth) return;
    for (const e of g.out.get(u)) {
      if (on.has(e.to)) continue;
      on.add(e.to); frames.push(e.to); edges.push(e);
      dfs(e.to);
      on.delete(e.to); frames.pop(); edges.pop();
    }
  };
  dfs(start);
  return out;
}
function findLoops(g) {
  const loops = [];
  for (const [u, es] of g.out) for (const e of es) if (g.out.get(e.to).some((b) => b.to === u) && u < e.to) loops.push([u, e.to]);
  return loops;
}

// ---------- escalation ----------
function escalate(flow, profile) {
  const corpus = flow.frames.map(frameText).join(' | ');
  const hits = {};
  for (const [cat, terms] of Object.entries(DATA.lexicon.critical_terms)) {
    const h = matchAny(corpus, terms);
    if (cat === 'money' && new RegExp(DATA.lexicon.currency_regex, 'iu').test(corpus)) h.push('currency amount');
    if (cat === 'credit' && new RegExp(DATA.lexicon.credit_regex, 'iu').test(corpus)) h.push('APR figure');
    if (h.length) hits[cat] = [...new Set(h)];
  }
  const notes = [];
  let crit = profile.criticality;
  for (const cat of Object.keys(hits)) {
    const min = DATA.lexicon.escalation_map[cat]?.criticality_min;
    if (min && CRIT_ORDER.indexOf(min) > CRIT_ORDER.indexOf(crit)) {
      notes.push(`Criticality raised from "${crit}" to "${min}" because the flow mentions ${cat} terms (${hits[cat].slice(0, 4).join(', ')}).`);
      crit = min;
    }
  }
  if (profile.device === 'in_vehicle' && crit !== 'safety') { notes.push(`Criticality raised from "${crit}" to "safety" because the device is in-vehicle.`); crit = 'safety'; }
  profile.criticality = crit;
  return { categories: hits, notes };
}

// ---------- classification ----------
function finding(verdict, rule, frameId, message, extra = {}) {
  return { verdict, rule, frame: frameId, message, ...extra };
}
function patternById(id) {
  const all = [...DATA.patterns.patterns, ...DATA.patterns.expert_patterns, ...DATA.patterns.verify_only];
  return all.find((p) => p.id === id);
}
function evidenceOf(id) {
  return (patternById(id)?.evidence ?? []).map((e) => ({ grade: e.grade, claim: e.claim, source: e.source }));
}

function guardMatches(f, ctx) {
  const out = [];
  const text = frameText(f);
  const inText = inputText(f);
  for (const c of DATA.guardrails.classes) {
    if (c.profile_only && !c.profile_only.includes(ctx.profile.preset)) continue;
    if (c.requires_org && !c.requires_org.includes(ctx.profile.customer_org_size) && !(c.allowed_presets ?? []).includes(ctx.profile.preset)) continue;
    if (c.requires_multi_actor && !ctx.multiActor && !(ctx.submitters?.size)) continue;
    if (c.requires_context && !c.requires_context.some((k) => ctx.escalation.categories[k]) && ctx.profile.preset !== 'enterprise_ops_console') continue;
    const hay = c.scope === 'inputs' ? inText : c.scope === 'actions' ? normalise((f.actions ?? []).map((a) => a.label).join(' | ')) : c.scope === 'actions_or_name' ? normalise([f.name, ...(f.actions ?? []).map((a) => a.label)].join(' | ')) : text;
    let hits = matchAny(hay, c.match, c.exclude);
    for (const rx of c.match_regex ?? []) if (new RegExp(rx, 'iu').test(hay)) hits.push(`/${rx}/`);
    if (hits.length && c.and_any && !matchAny(text, c.and_any).length) hits = [];
    if (hits.length) out.push({ cls: c, hits });
  }
  if (releaseKind(f) && !out.some((m) => m.cls.id === 'kyc_value_release' || m.cls.id === 'review_before_money')) {
    // value release itself is a protected moment
    out.push({ cls: { id: 'value_release_point', verdict: 'LOCK', tag: 'GATE', why: 'Money, payout, settlement or publication happens here: protected checks must happen before this point', safe_reduction: [] }, hits: ['value_release flag'] });
  }
  return out;
}

function classifyFrames(ctx) {
  const { flow, g, profile, path } = ctx;
  const findings = [];
  const onPath = new Set(path.frames);
  const pathIndex = new Map(path.frames.map((id, i) => [id, i]));
  const ttv = flow.time_to_value_event ?? profile.time_to_value_event ?? null;
  const ttvIndex = ttv && pathIndex.has(ttv) ? pathIndex.get(ttv) : path.frames.length - 1;
  const isExit = ctx.flowType === 'exit';
  const daily = profile.frequency === 'daily' || ['expert', 'admin'].includes(profile.expertise);
  const consumerish = ['consumer_checkout', 'saas_plg_onboarding'].includes(profile.preset);
  const identityRegulated = profile.money_regulation === 'kyc_regulated' || !!ctx.escalation.categories.identity;

  const frameSet = ctx.frameSet ?? path.frames;
  for (const id of frameSet) {
    const f = g.frames.get(id);
    const idx = pathIndex.has(id) ? pathIndex.get(id) : Infinity;
    const onBest = pathIndex.has(id);
    const text = frameText(f);
    const inc = g.inc.get(id);
    const overlay = isOverlay(f, inc);
    const labels = (f.inputs ?? []).map((i) => normalise(i.label));
    let guards = guardMatches(f, ctx);
    const retentionFrame = isExit && matchAny(text, lex('retention')).length > 0;
    if (isExit) guards = guards.filter((m) => !retentionFrame || ['REG', 'GATE'].includes(m.cls.tag));
    const locked = guards.filter((m) => m.cls.verdict === 'LOCK');
    const improve = guards.filter((m) => m.cls.verdict === 'IMPROVE');

    // 1. LOCK
    for (const m of locked) {
      findings.push(finding('LOCK', m.cls.id, id, `Protected step (${m.cls.id.replace(/_/g, ' ')}, ${m.cls.tag}) — keep it.${m.cls.why ? ' ' + m.cls.why + '.' : ''}`, {
        tag: m.cls.tag, dismissable: DATA.guardrails.tag_strength[m.cls.tag]?.dismissable ?? false, cues: m.hits, safe_reduction: m.cls.safe_reduction ?? [], must_keep: m.cls.must_keep ?? [],
      }));
    }
    // approval step drawn without Approve/Reject buttons: still the checker's step
    if (!locked.some((m) => m.cls.id === 'segregation_of_duties') && matchAny(text, lex('awaiting_approval')).length && !matchAny(f.name ?? '', lex('notification')).length && ctx.submitters?.size && !ctx.submitters.has(f.actor ?? 'user') && f.actor) {
      const cls = DATA.guardrails.classes.find((c) => c.id === 'segregation_of_duties');
      locked.push({ cls, hits: ['awaiting approval'] });
      findings.push(finding('LOCK', 'segregation_of_duties', id, 'Approval step (checker) — keep it. The screen shows no Approve/Reject actions: add them, ideally with batch approve (count + total) for low-risk items.', { tag: cls.tag, dismissable: false, cues: ['awaiting approval'], safe_reduction: cls.safe_reduction }));
    }
    // self-approval check
    if (locked.some((m) => m.cls.id === 'segregation_of_duties') && ctx.selfApproval) {
      findings.push(finding('LOCK', 'segregation_of_duties', id, 'The same actor both submits and approves on this path. Self-approval breaks segregation of duties: assign the approval step to a different role.', { severity: 'violation', tag: 'PRAC' }));
    }
    // SCA dynamic linking: amount and payee must be visible while authenticating a money movement
    const movesMoney = frameHasMoney(f) || releaseKind(f) === 'money' || (g.out.get(id) ?? []).some((e) => { const n = g.frames.get(e.to); return frameHasMoney(n) || releaseKind(n) === 'money'; });
    if (locked.some((m) => m.cls.id === 'strong_auth') && movesMoney && !isExit) {
      const showsAmount = new RegExp(DATA.lexicon.currency_regex, 'iu').test(text) || /amount/.test(text);
      const showsPayee = /\bto\b|payee|recipient|registered name|merchant|beneficiary/.test(text);
      if (!(showsAmount && showsPayee)) findings.push(finding('IMPROVE', 'dynamic_linking', id, `Show the ${!showsAmount && !showsPayee ? 'amount and payee' : !showsAmount ? 'amount' : 'payee'} on this authentication screen. EU/UK SCA dynamic linking requires the payer to see them while authenticating; it also lets you merge the separate review step into this one.`));
    }
    // safe reductions inside locked steps
    for (const i of f.inputs ?? []) {
      if (i.kind === 'otp' && !i.autofill && locked.some((m) => m.cls.id === 'strong_auth')) {
        findings.push(finding('IMPROVE', 'otp_autofill', id, 'Keep the OTP factor but add OS one-time-code autofill (WebOTP / SMS Retriever / iOS one-time-code) so the user does not retype it.', { evidence: evidenceOf('otp_autofill') }));
      }
    }
    // 2. IMPROVE classes
    for (const m of improve) {
      let msg = `Protected but improvable (${m.cls.id.replace(/_/g, ' ')}).`;
      if (m.cls.id === 'review_before_money') msg = 'Keep the review of the money movement, but merge it into the authentication screen (amount and payee visible while authenticating), use a verb + amount button ("Send ₹2,000") and inline Edit links instead of a separate step.';
      if (m.cls.id === 'scam_warning') msg = 'Keep scam friction but show it only when risk signals fire, vary its form, and escalate to a hold or a human — never to a self-attestation checkbox.';
      findings.push(finding('IMPROVE', m.cls.id, id, msg, { tag: m.cls.tag, safe_reduction: m.cls.safe_reduction ?? [] }));
    }
    // generic confirm on a money / irreversible path
    const confirmish = overlay && matchAny(text, lex('confirm')).length;
    if (confirmish && !locked.length && !isExit && (frameHasMoney(f) || frameIrreversible(f))) {
      {
        findings.push(finding('IMPROVE', 'generic_confirm_on_risky_action', id, 'A generic "Are you sure?" is the second-weakest control (Critical_UX). Name the item and consequence, use a verb + object button, and for the top severity tier use type-to-confirm; otherwise prefer undo.'));
      }
    }
    // KYC that could be fetched / tiered
    if (locked.some((m) => m.cls.id === 'kyc_value_release')) {
      if (profile.data_availability !== 'must_ask' && (f.inputs ?? []).some((i) => !i.prefilled)) findings.push(finding('IMPROVE', 'fetch_dont_ask', id, 'The profile says this data is already held or fetchable (CKYC, DigiLocker, platform prefill). Prefill it and turn entry into review.', { evidence: evidenceOf('fetch_dont_ask') }));
      const releaseIdx = path.frames.findIndex((fid) => releaseKind(g.frames.get(fid)) === 'money' || releaseKind(g.frames.get(fid)) === 'any');
      if (idx < ttvIndex && (releaseIdx === -1 || releaseIdx > ttvIndex) && ['marketplace_onboarding', null].includes(profile.preset)) {
        findings.push(finding('IMPROVE', 'start_with_caps', id, 'KYC/KYB sits before first use. Friction should gate value release, not entry: let the user start with caps or test mode and require this check before payout/settlement/publication — never after it.', { evidence: evidenceOf('start_with_caps') }));
      }
    }

    if (locked.length && !isExit) {
      // A locked step still gets data-entry suggestions below, but no removal suggestions.
    }

    // 3. SLUDGE
    if (isExit && !ctx.starts.includes(id)) {
      if (matchAny(text, lex('retention')).length) findings.push(finding('SLUDGE', 'retention_obstacle', id, 'Retention offers, guilt copy or "tell us why" gates on an exit path are never protected friction. Make them optional and skippable in one tap, or remove them.', { test: 'direction' }));
    }
    if (isExit && confirmish) {
      const primary = (f.actions ?? []).find((a) => a.emphasis === 'primary');
      if (primary && matchAny(primary.label, lex('stay_labels')).length) findings.push(finding('SLUDGE', 'exit_confirm_nudges_stay', id, `The exit confirmation makes "${primary.label}" the primary button. One neutral confirmation is fine (EU Art 11a even requires one), but the user's chosen action — cancelling — must be the primary, clearly labelled button.`, { test: 'direction' }));
    }
    const isSplash = matchAny(f.name ?? '', lex('splash')).length || (idx === 0 && (g.out.get(id) ?? []).some((e) => (e.trigger ?? '').toUpperCase() === 'AFTER_TIMEOUT'));
    if (isSplash && !locked.length) findings.push(finding('SLUDGE', 'gate_before_value', id, 'Timed splash / launch screen adds a wait with no user value. Remove it or show content immediately (skeleton) instead.', { failure_mode: 'gate_before_value' }));
    const authWall = matchAny(text, lex('auth_wall')).length && (f.inputs ?? []).some((i) => /email|password|phone/.test(normalise(i.label)));
    if (authWall && idx < ttvIndex && !locked.length && !isExit) {
      const hasGuest = matchAny(text, lex('guest')).length;
      if (consumerish && !identityRegulated && !hasGuest) findings.push(finding('SLUDGE', 'gate_before_value', id, 'Sign-up/sign-in wall before the user gets any value. Offer guest use or delay account creation until after the value moment.', { evidence: [...evidenceOf('guest_checkout'), ...evidenceOf('delay_account_creation')] }));
      else if (!consumerish) findings.push(finding('VERIFY', 'auth_before_value', id, 'Account creation sits before the value moment. Check whether value really needs identity here; if not, move it later.'));
    }
    // preticked risky defaults
    for (const i of f.inputs ?? []) {
      if (['toggle', 'checkbox'].includes(i.kind) && i.default === true && matchAny(i.label, lex('preticked_risky')).length) {
        findings.push(finding('SLUDGE', 'preticked_default', id, `"${i.label}" is pre-selected. Consent, marketing, paid add-ons, insurance and donations must default to off (GDPR Art 7, India CCPA dark-patterns guidelines, IRDAI).`, { severity: 'violation' }));
      }
    }
    // re-asking data already given on the path
    for (const lbl of labels) {
      const earlier = !onBest ? null : path.frames.slice(0, idx).find((pid) => (g.frames.get(pid).inputs ?? []).some((i) => normalise(i.label) === lbl && !i.prefilled));
      const thisInput = (f.inputs ?? []).find((i) => normalise(i.label) === lbl);
      if (earlier && thisInput && !thisInput.prefilled && !/password|pin|otp|code/.test(lbl)) {
        findings.push(finding('SLUDGE', 'reentry', id, `"${thisInput.label}" was already asked on "${g.frames.get(earlier).name ?? earlier}". Carry it forward (recognition over recall; swivel-chair excise).`, { evidence: evidenceOf('swivel_chair_removal') }));
      }
    }
    // swivel chair: typing a value that an earlier screen already shows
    if (onBest) {
      for (const i of f.inputs ?? []) {
        const lbl = normalise(i.label_original ?? i.label).replace(/[#:*]/g, '').trim();
        if (lbl.length < 4 || i.prefilled || /password|pin|otp|code|amount|reason|note|comment/.test(lbl)) continue;
        const valueRe = new RegExp(`(?<![\\p{L}\\p{N}])${esc(lbl)}(?![\\p{L}\\p{N}])\\s*[:#]?\\s*#?[\\p{L}\\p{N}-]*\\d`, 'iu');
        const shownAt = path.frames.slice(0, idx).find((pid) => valueRe.test(normalise((g.frames.get(pid).text ?? []).join(' | '))));
        if (shownAt) findings.push(finding('SLUDGE', 'swivel_chair', id, `"${i.label}" is typed here although "${g.frames.get(shownAt).name ?? shownAt}" already shows it. Pass it through (deep link, integration, prefill) instead of re-keying it.`, { evidence: evidenceOf('swivel_chair_removal') }));
      }
      const prev = idx > 0 ? g.frames.get(path.frames[idx - 1]) : null;
      if (prev && prev.system && f.system && prev.system !== f.system && daily) findings.push(finding('REDUCIBLE', 'consolidated_console', id, `The user switches from "${prev.system}" to "${f.system}" mid-task. Bring the needed data and action into one console view.`, { evidence: evidenceOf('consolidated_console') }));
    }
    // AI-filled content must be reviewed before publication
    if ((f.inputs ?? []).some((i) => i.ai_prefilled) || matchAny(text, lex('ai_prefill')).length) {
      const later = onBest ? path.frames.slice(idx) : [id];
      const reviewed = later.some((pid) => guardMatches(g.frames.get(pid), ctx).some((m) => m.cls.id === 'ai_content_approval'));
      if (!reviewed) findings.push(finding('IMPROVE', 'ai_content_review_missing', id, 'AI-filled fields reach publication without a review step. Show the filled content for approval ("Review listing" / "Approve draft") before it goes live — typing becomes review, not nothing.', { severity: 'violation' }));
    }
    // notification that lands on home
    if (matchAny(f.name ?? '', lex('notification')).length) {
      for (const e of g.out.get(id)) {
        const to = g.frames.get(e.to);
        if (matchAny(to.name ?? '', lex('home')).length) findings.push(finding('SLUDGE', 'deep_linked_notifications', id, 'This notification opens the home/dashboard instead of the item it is about. Deep-link to the item, and offer the action in place when it is low-risk.', { evidence: evidenceOf('deep_linked_notifications') }));
      }
    }

    // 4. REDUCIBLE (never removes a locked element)
    const has = (re) => labels.some((l) => re.test(l));
    if (has(/first name/) && has(/last name|surname/)) {
      if (identityRegulated) findings.push(finding('OK', 'single_full_name', id, 'Separate first/last name kept: identity matching (KYC, passport, account holder) needs them.'));
      else findings.push(finding('REDUCIBLE', 'single_full_name', id, 'Merge First name + Last name into one "Full name" field.', { evidence: evidenceOf('single_full_name') }));
    }
    const typedLabels = (f.inputs ?? []).filter((i) => !i.prefilled && !i.autofill).map((i) => normalise(i.label));
    if (has(/post ?code|\bzip\b|zip code|pin ?code|postal/) && typedLabels.some((l) => /\b(city|town|state|province|district)\b/.test(l))) findings.push(finding('REDUCIBLE', 'postcode_autodetect', id, 'Fill City/State from the postcode, with a picker when the code maps to several places and a manual fallback.', { evidence: evidenceOf('postcode_autodetect') }));
    if (has(/billing/) && profile.business_model !== 'B2B' && profile.preset === 'consumer_checkout') findings.push(finding('REDUCIBLE', 'billing_equals_shipping', id, 'Default billing address to the shipping address and hide the block behind "Use a different billing address" (keep it visible for gifting and B2B).', { evidence: evidenceOf('billing_equals_shipping') }));
    const b2b = ['B2B', 'B2B2B', 'SaaS_sales_led'].includes(profile.business_model) || profile.customer_org_size === 'enterprise';
    for (const i of f.inputs ?? []) {
      if (b2b && /company/.test(normalise(i.label))) continue;
      if (matchAny(i.label, lex('rare_fields')).length && !i.prefilled) findings.push(finding('REDUCIBLE', 'hide_rare_fields', id, `Hide "${i.label}" behind a link unless most users of this flow need it.`, { evidence: evidenceOf('hide_rare_fields') }));
    }
    const autofillable = (f.inputs ?? []).filter((i) => ['full_name', 'email', 'phone', 'postcode', 'card_number'].includes(i.kind) && !i.autofill && !i.prefilled && !matchAny(i.label, lex('no_autocomplete_labels')).length);
    if (autofillable.length) findings.push(finding('REDUCIBLE', 'autocomplete_tokens', id, `Add autocomplete/autofill hints to ${autofillable.map((i) => `"${i.label}"`).join(', ')}.`, { evidence: evidenceOf('autocomplete_tokens') }));
    if (has(/^password$|password/) && has(/confirm password|repeat password|re-?enter password/) && !locked.some((m) => m.cls.id === 'reauth_privileged')) findings.push(finding('REDUCIBLE', 'remove_confirm_password', id, 'Replace "Confirm password" with a show/hide toggle.', { evidence: evidenceOf('remove_confirm_password') }));
    if (has(/e-?mail/) && has(/confirm e-?mail|repeat e-?mail|re-?enter e-?mail/)) findings.push(finding('VERIFY', 'remove_confirm_email', id, 'Contested: remove "Confirm email" only if the email is verified (code/link) before it becomes the sole recovery or receipt channel.', { evidence: evidenceOf('remove_confirm_email') }));
    if (authWall && has(/password/) && !matchAny(text, lex('passkey')).length && !isExit) findings.push(finding('REDUCIBLE', 'passkeys_default', id, 'Offer passkeys (with a fallback) so returning users skip password typing and resets.', { evidence: evidenceOf('passkeys_default') }));
    if (authWall && (f.inputs ?? []).length >= 4 && !matchAny(text, lex('federated')).length && consumerish && !identityRegulated) findings.push(finding('REDUCIBLE', 'federated_signin', id, 'Add a federated sign-in option (never as the only path).', { evidence: evidenceOf('federated_signin') }));
    if (has(/upi id|vpa/) && profile.device === 'mobile') findings.push(finding('REDUCIBLE', 'upi_intent', id, 'On mobile, use UPI intent (pick the app) instead of a typed UPI ID. The UPI PIN step stays.', { evidence: evidenceOf('upi_intent') }));
    if (confirmish && !locked.length) {
      const triggerLabel = normalise(inc.find((e) => e.via_label)?.via_label ?? '');
      const reversible = matchAny(triggerLabel + ' ' + text, lex('reversible_actions')).length && !frameIrreversible(f) && !frameHasMoney(f) && !isExit;
      if (reversible) findings.push(finding('REDUCIBLE', 'undo_not_confirm', id, 'This confirms a reversible action. Do it immediately and offer Undo (snackbar) instead — routine confirmations get clicked through and weaken the ones that matter.', { evidence: evidenceOf('undo_not_confirm') }));
    }
    if (matchAny(f.name ?? '', lex('edit_screen')).length && (f.inputs ?? []).length === 1) {
      if (matchAny(text, lex('protected_edit')).length) findings.push(finding('OK', 'inline_edit', id, 'Single-value edit screen kept: it changes a protected value (re-authentication applies).'));
      else findings.push(finding('REDUCIBLE', 'inline_edit', id, 'A whole screen to edit one value. Edit inline and save on blur/enter.', { evidence: evidenceOf('inline_edit') }));
    }
    const equalActions = (f.actions ?? []).filter((a) => !a.emphasis || a.emphasis === 'secondary');
    const browseScreen = matchAny(f.name ?? '', [...lex('home'), ...lex('list_like')]).length > 0;
    if ((f.actions ?? []).length >= 5 && !(f.actions ?? []).some((a) => a.emphasis === 'primary') && !(browseScreen && daily)) findings.push(finding('REDUCIBLE', 'smart_defaults', id, `${f.actions.length} equal-weight choices and no recommended option. Mark one as primary or default (never consent, add-ons or "Yes" on destructive actions).`, { evidence: evidenceOf('smart_defaults'), failure_mode: 'too_many_equal_ctas' }));
    void equalActions;
    if (matchAny(text, lex('chat')).length && (f.inputs ?? []).length <= 1 && (flow.meta?.collects_structured_fields ?? false)) findings.push(finding('REDUCIBLE', 'chat_where_form_fits', id, 'A chat collects structured fields one turn at a time. A short form (or direct manipulation) is faster and easier to review.'));
    const freeTexts = (f.inputs ?? []).filter((i) => (i.kind ?? 'free_text_short') === 'free_text_short' && !i.prefilled).length;
    if (freeTexts >= 4 && ['marketplace_onboarding'].includes(profile.preset)) findings.push(finding('REDUCIBLE', 'typing_to_review', id, 'Prefill from a photo/document/source and turn typing into review. Keep an approval step before anything is published.', { evidence: evidenceOf('typing_to_review') }));
    if (ctx.profile.preset === 'saas_plg_onboarding' && matchAny(text, lex('card_entry')).length && idx < ttvIndex) findings.push(finding('VERIFY', 'card_at_signup', id, 'Card details before the trial/value moment is a strategic trade-off (higher trial-to-paid, far fewer sign-ups). Decide deliberately; do not delete on sight.', { evidence: evidenceOf('card_at_signup') }));

    // in-vehicle: manual text entry while moving needs a lockout
    if (profile.device === 'in_vehicle') {
      const typed = (f.inputs ?? []).filter((i) => !['selection', 'toggle', 'checkbox'].includes(i.kind) && !i.prefilled && !/voice|dictat/.test(normalise(i.label)));
      if (typed.length && !matchAny(text, lex('parked')).length) findings.push(finding('IMPROVE', 'driving_lockout_missing', id, `Manual text entry ("${typed[0].label}") is available while driving. Lock it out when the vehicle moves ("Available when parked") and offer voice with a one-turn read-back (NHTSA visual-manual guidelines).`, { severity: 'violation', tag: 'STD' }));
    }
    // exit flows: forcing a channel switch (phone, email, store, human) to leave
    if (isExit && (matchAny(text, lex('off_channel')).length || f.off_channel || (g.urlEdges[id] ?? []).some((e) => /^(tel|mailto):/i.test(e.url ?? '') || /call|phone|email/i.test(e.via_label ?? '')))) {
      const hard = profile.regions.includes('EU') || profile.regions.includes('IN');
      findings.push(finding('SLUDGE', 'exit_channel_switch', id, `Leaving requires switching channel (call, email, store or an agent). Cancellation must be possible in the same channel it was bought${hard ? ' — EU Art 11a withdrawal function / India CCPA "subscription trap" guidelines' : ''}.`, { severity: hard ? 'violation' : 'warning', test: 'asymmetry' }));
    }
    // onboarding deferrals (before value)
    if (idx < ttvIndex && !locked.length && !isExit) {
      if (matchAny(text, lex('invite')).length && ((f.inputs ?? []).length || /at least|required/.test(text))) findings.push(finding('REDUCIBLE', 'defer_invites', id, 'Inviting teammates is required before the user has seen any value. Move invites after the activation event, or make them skippable.', { evidence: evidenceOf('defer_invites') }));
      if ((f.inputs ?? []).some((i) => matchAny(i.label, lex('profiling')).length)) findings.push(finding('REDUCIBLE', 'defer_profiling_questions', id, 'Profiling questions before value. Keep only the ones that change what the user sees first; ask the rest later or infer them.', { evidence: evidenceOf('defer_profiling_questions') }));
      if (matchAny(text, lex('verify_email')).length && !identityRegulated) findings.push(finding('REDUCIBLE', 'defer_email_verification', id, 'An inbox round-trip before value. Let the user continue and verify in the background before anything is sent or shared.', { evidence: evidenceOf('defer_email_verification') }));
    }
    // address lookup
    const addrTyped = (f.inputs ?? []).filter((i) => !i.prefilled && /address|street|house|flat|building|city|town|post ?code|zip|pin ?code/.test(normalise(i.label))).length;
    if (addrTyped >= 3 && ['consumer_checkout', 'marketplace_onboarding'].includes(profile.preset)) findings.push(finding('REDUCIBLE', 'address_lookup', id, 'Offer address lookup (typeahead) in the first address field, keeping every field visible and editable.', { evidence: evidenceOf('address_lookup') }));
    // repeated entry → bulk / import
    const repN = Math.floor(Number(f.repeat) || 1);
    if (repN >= 10 && (f.inputs ?? []).length) findings.push(finding('REDUCIBLE', matchAny(text, lex('add_user')).length ? 'scim_sso' : 'csv_import_templates', id, matchAny(text, lex('add_user')).length ? `Users are added one by one (${repN}×). Provision them with SCIM/SSO from the identity provider; keep access reviews and the deprovisioning trail.` : `This form is filled ${repN} times. Offer CSV import or templates with preview, column mapping, validation and an error-rows report.`, { evidence: evidenceOf(matchAny(text, lex('add_user')).length ? 'scim_sso' : 'csv_import_templates') }));
    else if (matchAny(text, lex('add_user')).length && profile.customer_org_size === 'enterprise') findings.push(finding('REDUCIBLE', 'scim_sso', id, 'Manual user creation in an enterprise context. Provision through SCIM/SSO.', { evidence: evidenceOf('scim_sso') }));
    if (daily && (f.inputs ?? []).some((i) => matchAny(i.label, lex('filters')).length)) findings.push(finding('REDUCIBLE', 'saved_views', id, 'Filters set on every visit. Persist them and offer saved views.', { evidence: evidenceOf('saved_views') }));

    // 5. ACCELERATE
    if (daily && profile.device !== 'in_vehicle' && matchAny(text, lex('list_like')).length) findings.push(finding('ACCELERATE', 'fast_path_beside_guided', id, 'Frequent/expert use: add a fast path beside the guided one — keyboard shortcuts or command palette, bulk actions (with selection scope, partial-failure report and undo), saved views. Do not remove the guided path.', { evidence: [...evidenceOf('fast_path_beside_guided'), ...evidenceOf('bulk_actions')] }));

    // 6. VERIFY handled with sequences below
    void onPath;
  }

  // sequence rules
  const seqFindings = sequenceRules(ctx, pathIndex, ttvIndex);
  return [...findings, ...seqFindings];
}

function sequenceRules(ctx, pathIndex, ttvIndex) {
  const { g, path, profile } = ctx;
  const out = [];
  // onboarding carousel: >=3 consecutive onboarding-like frames with no inputs before the value moment
  let run = [];
  const flush = () => {
    if (run.length >= 3) out.push(finding('SLUDGE', 'gate_before_value', run[0], `${run.length} intro/onboarding screens before the user reaches value. Remove the carousel or make it skippable from the first screen; teach in context instead (NN/g: tutorials did not raise success and made tasks feel harder).`, { frames: [...run], failure_mode: 'gate_before_value', evidence: evidenceOf('skip_onboarding_carousel') }));
    run = [];
  };
  path.frames.forEach((id, i) => {
    const f = g.frames.get(id);
    const isIntro = matchAny(frameText(f), lex('onboarding')).length && (f.inputs ?? []).length === 0 && i <= ttvIndex;
    if (isIntro) run.push(id); else flush();
  });
  flush();

  // one-question-per-page runs
  let q = [];
  const flushQ = () => {
    if (q.length >= 2) {
      const actors = new Set(q.map((id) => g.frames.get(id).actor ?? '_'));
      if (actors.size > 1) { q = []; return; }
      const expertDense = profile.frequency === 'daily' && ['expert', 'admin'].includes(profile.expertise) && profile.data_density === 'dense';
      const locked = q.some((id) => guardMatches(g.frames.get(id), ctx).some((m) => m.cls.verdict === 'LOCK'));
      if (locked) { q = []; return; }
      out.push(finding(expertDense ? 'REDUCIBLE' : 'VERIFY', 'merge_one_question_pages', q[0], expertDense
        ? `${q.length} single-question screens in a row for a frequent expert task. Merge them into one dense form.`
        : `${q.length} single-question screens in a row. One-thing-per-page helps novices and low-confidence users (GOV.UK); merge only if research shows users handle them together.`, { frames: [...q], evidence: evidenceOf('merge_one_question_pages') }));
    }
    q = [];
  };
  for (const id of path.frames) {
    const f = g.frames.get(id);
    if ((f.inputs ?? []).filter((i) => !i.prefilled).length === 1 && decisionCount(f) <= 2) q.push(id); else flushQ();
  }
  flushQ();

  // navigation excise: pages that only lead to pages
  let nav = [];
  const flushNav = () => {
    if (nav.length >= 4) out.push(finding('REDUCIBLE', 'navigation_excise', nav[0], `${nav.length} screens in a row with nothing to enter — they only lead to the next screen. Flatten them: drill in place, filters, breadcrumbs, or a direct link to the target.`, { frames: [...nav], evidence: evidenceOf('navigation_excise') }));
    nav = [];
  };
  path.frames.forEach((id, i) => {
    const f = g.frames.get(id);
    const intro = matchAny(frameText(f), lex('onboarding')).length;
    const locked = guardMatches(f, ctx).some((m) => m.cls.verdict === 'LOCK');
    if (!(f.inputs ?? []).length && !intro && !locked && i < path.frames.length - 1) nav.push(id); else flushNav();
  });
  flushNav();
  // in-vehicle task budget
  const taskMax = profile.thresholds?.task_seconds_max ?? (profile.device === 'in_vehicle' ? 12 : null);
  if (taskMax) {
    const secs = path.frames.reduce((a, id, i) => a + ctx.costs.get(id).seconds + (i ? tapSeconds() : 0), 0);
    if (secs > taskMax) out.push(finding('IMPROVE', 'glance_budget', path.frames[0], `This task takes ~${round(secs)}s of hands-and-eyes effort; in a vehicle the total task budget is ${taskMax}s (NHTSA). Lock it while moving or move it to voice.`, { severity: 'violation', tag: 'STD' }));
  }
  // progress indicator for multi-step forms
  const formFrames = path.frames.filter((id) => (g.frames.get(id).inputs ?? []).length > 0);
  const expertUse = profile.frequency === 'daily' || ['expert', 'admin'].includes(profile.expertise);
  if (!expertUse && formFrames.length >= 3 && !formFrames.some((id) => DATA.lexicon.flow_patterns.progress.some((p) => new RegExp(p, 'iu').test(frameText(g.frames.get(id)))))) {
    out.push(finding('IMPROVE', 'progress_indicator', formFrames[0], `${formFrames.length} form steps with no progress indicator. Show "Step n of N" (Zeigarnik effect; NN/g wizard guidance).`, { frames: formFrames }));
  }
  // too many steps for profile
  const stepsWarn = profile.thresholds?.steps_warn;
  if (stepsWarn && path.frames.length >= stepsWarn) out.push(finding('REDUCIBLE', 'step_budget', path.frames[0], `${path.frames.length} screens on the shortest path (warning at ${stepsWarn} for this preset). Look for merges and deferrable steps.`));
  // handoff without timeout
  for (const e of path.edges) {
    if (e.handoff_to && e.wait_seconds === undefined) out.push(finding('IMPROVE', 'timeout_default', e.from, `Handoff to "${e.handoff_to}" has no expected wait or timeout. Add an SLA, reminders, and a timeout default so an inactive party cannot block the flow.`, { evidence: evidenceOf('timeout_default') }));
  }
  return out;
}

// ---------- states / structural defects ----------
function structuralDefects(ctx, reach) {
  const { g, starts, goals } = ctx;
  const d = [...g.defects];
  for (const id of ctx.unwired ? [] : g.frames.keys()) {
    if (!reach.has(id) && !starts.includes(id)) d.push({ type: 'orphan', frame: id, detail: `"${g.frames.get(id).name ?? id}" cannot be reached from any start.` });
    else if (g.out.get(id).length === 0 && !goals.includes(id)) d.push({ type: 'dead_end', frame: id, detail: `"${g.frames.get(id).name ?? id}" has no way forward and is not a goal.` });
  }
  for (const gl of goals) if (!reach.has(gl)) d.push({ type: 'goal_unreachable', frame: gl, detail: `Goal "${g.frames.get(gl).name ?? gl}" cannot be reached from the start.` });
  // missing states for list-like frames
  const names = [...g.frames.values()].map((f) => normalise(f.name));
  const hasState = (k) => names.some((n) => matchAny(n, lex(k)).length) || [...g.frames.values()].some((f) => (f.states ?? []).some((s) => matchAny(s, lex(k)).length));
  const listy = [...g.frames.values()].filter((f) => matchAny(f.name ?? '', lex('list_like')).length);
  if (listy.length) {
    const missing = ['empty_state', 'error_state', 'loading_state'].filter((k) => !hasState(k));
    if (missing.length) d.push({ type: 'missing_states', frame: listy[0].id, detail: `List/data screens have no ${missing.map((m) => m.replace('_state', '')).join(', ')} state designed. Missing states force retries and dead ends.` });
  }
  return d;
}

// ---------- metrics ----------
function pathMetrics(ctx, path) {
  const { g, costs, profile } = ctx;
  const m = { screens: 0, overlays: 0, taps: 0, fields: 0, optional_fields: 0, decisions_max: 0, klm_seconds: 0, waits_seconds: 0, handoffs: 0, per_actor: {}, confirm_count: 0 };
  path.frames.forEach((id, i) => {
    const f = g.frames.get(id);
    const c = costs.get(id);
    const incOnPath = i > 0 ? [path.edges[i - 1]] : [];
    if (isOverlay(f, incOnPath)) m.overlays += 1; else m.screens += 1;
    m.fields += c.fields; m.optional_fields += c.optionalFields;
    m.decisions_max = Math.max(m.decisions_max, c.decisions);
    const actor = f.actor ?? 'user';
    const tap = i > 0 ? tapSeconds() : 0;
    const inScreen = (g.inScreenTaps.get(id) ?? 0) * tapSeconds();
    m.per_actor[actor] = round((m.per_actor[actor] ?? 0) + c.seconds + tap + inScreen);
    m.klm_seconds += c.seconds + tap + inScreen;
    m.taps += (i > 0 ? 1 : 0) + (g.inScreenTaps.get(id) ?? 0) + (f.inputs ?? []).filter((x) => !x.prefilled).length;
    if (isConfirmLike(f, incOnPath)) m.confirm_count += 1;
  });
  path.edges.forEach((e, i) => {
    m.waits_seconds += e.wait_seconds ?? 0;
    const a = g.frames.get(path.frames[i]).actor ?? 'user';
    const b = g.frames.get(path.frames[i + 1]).actor ?? 'user';
    if (e.handoff_to || a !== b) m.handoffs += 1;
  });
  m.klm_seconds = round(m.klm_seconds);
  m.elapsed_seconds = round(m.klm_seconds + m.waits_seconds);
  const th = profile.thresholds ?? {};
  m.flags = [];
  if (th.fields_alert && m.fields > th.fields_alert) m.flags.push(`Fields ${m.fields} > ${th.fields_alert} (alert, e-commerce checkout benchmark).`);
  else if (th.fields_warn && m.fields > th.fields_warn) m.flags.push(`Fields ${m.fields} > ${th.fields_warn} (warning, e-commerce checkout benchmark).`);
  if (m.decisions_max >= 5) m.flags.push(`A screen offers ${m.decisions_max} choices.`);
  const u = profile.usage;
  if (u && u.occurrences_per_user_per_day && u.users) {
    const days = u.working_days ?? 230;
    const hours = (m.klm_seconds * u.occurrences_per_user_per_day * u.users * days) / 3600;
    m.annual_hours = round(hours);
    if (u.loaded_cost_per_hour) m.annual_cost = round(hours * u.loaded_cost_per_hour);
  }
  return m;
}
const round = (x) => Math.round(x * 100) / 100;

function overlayDepth(g) {
  let max = 0;
  const depth = (id, d, seen) => {
    max = Math.max(max, d);
    if (d > 6) return;
    for (const e of g.out.get(id)) if (e.navigation === 'OVERLAY' && !seen.has(e.to)) depth(e.to, d + 1, new Set([...seen, e.to]));
  };
  for (const id of g.frames.keys()) depth(id, 0, new Set([id]));
  return max;
}

// ---------- input normalisation (LLM-produced flows are often slightly off-schema) ----------
const toArr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
export function normaliseFlow(flow) {
  if (!flow || typeof flow !== 'object' || !Array.isArray(flow.frames)) return flow;
  const f = JSON.parse(JSON.stringify(flow));
  for (const fr of f.frames) {
    if (!fr || typeof fr !== 'object') continue;
    if (typeof fr.id === 'number') fr.id = String(fr.id);
    fr.text = toArr(fr.text).map(String);
    fr.components = toArr(fr.components).map(String);
    fr.states = toArr(fr.states).map(String);
    if (fr.inputs != null && !Array.isArray(fr.inputs)) fr.inputs = typeof fr.inputs === 'object' ? [fr.inputs] : fr.inputs;
    if (fr.actions != null && !Array.isArray(fr.actions)) fr.actions = typeof fr.actions === 'object' ? [fr.actions] : fr.actions;
    const withEn = (x) => (x.label_en ? { ...x, label_original: x.label, label: `${x.label_en} / ${x.label}` } : x);
    if (Array.isArray(fr.inputs)) fr.inputs = fr.inputs.map((i) => withEn(typeof i === 'string' ? { label: i } : { ...i, label: i?.label ?? '' }));
    if (Array.isArray(fr.actions)) fr.actions = fr.actions.map((a) => withEn(typeof a === 'string' ? { label: a } : { ...a, label: a?.label ?? '' }));
    if (fr.name_en) fr.name = `${fr.name_en} / ${fr.name ?? ''}`;
  }
  if (Array.isArray(f.edges)) for (const e of f.edges) {
    if (!e || typeof e !== 'object') continue;
    if (typeof e.from === 'number') e.from = String(e.from);
    if (typeof e.to === 'number') e.to = String(e.to);
    if (e.navigation) e.navigation = String(e.navigation).toUpperCase();
    if (e.trigger) e.trigger = String(e.trigger).toUpperCase();
    if (e.wait_seconds != null) { const w = Number(e.wait_seconds); e.wait_seconds = Number.isFinite(w) && w >= 0 ? w : undefined; }
  }
  if (f.starts != null) f.starts = toArr(f.starts).map(String);
  if (f.goals != null) f.goals = toArr(f.goals).map(String);
  return f;
}

// ---------- main ----------
export function analyze(flowIn, opts = {}) {
  const flow = normaliseFlow(flowIn);
  const { errors, warnings } = validateFlow(flow);
  if (errors.length) return { ok: false, errors, warnings };
  const { profile, warnings: pw } = resolveProfile(flow.profile ?? {});
  warnings.push(...pw);
  const escalation = escalate(flow, profile);
  const corpusAll = flow.frames.map(frameText).join(' ');
  const letters = corpusAll.match(/\p{L}/gu) ?? [];
  const nonLatin = letters.filter((ch) => !/\p{Script=Latin}/u.test(ch)).length;
  if (letters.length && nonLatin / letters.length > 0.3) warnings.push('Mostly non-Latin script. Locks and patterns match English: add English to frame "text", and "label_en" to inputs and actions (or "name_en" to frames), or protected steps and patterns will be missed.');
  const nonLatinLabels = flow.frames.flatMap((f) => [...(f.inputs ?? []), ...(f.actions ?? [])]).filter((x) => !x.label_en && /\p{L}/u.test(x.label) && !/\p{Script=Latin}/u.test(x.label));
  if (nonLatinLabels.length) warnings.push(`${nonLatinLabels.length} input/action label(s) have no English (e.g. "${nonLatinLabels[0].label}"). Add "label_en" so field rules (pre-ticked add-ons, name/address/password patterns, UPI ID) can fire.`);
  const g = buildGraph(flow, profile);
  const costs = new Map([...g.frames].map(([id, f]) => [id, frameCost(f, profile)]));
  const unwired = (flow.edges ?? []).length === 0 && g.frames.size > 1;
  if (unwired) warnings.push('No prototype links: screens are analysed in the order given and every path metric is an estimate. Wire the prototype (or supply code routes) for real path measurement.');
  if (flow.source === 'inferred_vision' || flow.source === 'code_routes') warnings.push(`Edges come from ${flow.source.replace('_', ' ')}: label path metrics "inferred".`);
  if (g.frames.size > PATH_LIMIT) warnings.push(`Large flow (${g.frames.size} frames): alternative-path counting skipped.`);

  let starts, goals;
  if (unwired) {
    const ids = flow.frames.map((f) => f.id);
    const chain = { ...flow, edges: ids.slice(1).map((to, i) => ({ from: ids[i], to, navigation: 'INFERRED' })) };
    const g2 = buildGraph(chain, profile);
    Object.assign(g, { out: g2.out, inc: g2.inc });
    starts = [ids[0]]; goals = (flow.goals ?? []).filter((x) => g.frames.has(x));
    if (!goals.length) goals = [ids[ids.length - 1]];
  } else ({ starts, goals } = resolveEnds(flow, g, warnings));

  const reach = reachable(g, starts);
  // actor inheritance: frames without an actor take their predecessor's, so missing tags do not fake handoffs
  if (flow.frames.some((f) => f.actor) && flow.frames.some((f) => !f.actor)) {
    const order = [...reach];
    let changed = true, guard = 0;
    while (changed && guard++ < g.frames.size + 2) {
      changed = false;
      for (const id of order) {
        const f = g.frames.get(id);
        if (f.actor) continue;
        const from = g.inc.get(id).map((e) => g.frames.get(e.from)).find((x) => x?.actor);
        if (from) { f.actor = from.actor; changed = true; }
      }
    }
    warnings.push('Some frames had no actor; they inherit the actor of the screen before them. Tag actors explicitly for multi-actor flows.');
  }
  const flowType = flow.task?.type ?? (goals.some((id) => matchAny(g.frames.get(id).name ?? '', [...lex('exit'), 'cancelled', 'canceled', 'unsubscribed', 'account closed', 'account deleted', 'consent withdrawn']).length) ? 'exit' : 'entry');

  // self-approval detection across whole flow
  const actLabels = (f) => (f.actions ?? []).map((a) => normalise(a.label));
  const submitters = new Set(flow.frames.filter((f) => actLabels(f).some((l) => /submit for approval|send for approval|request approval/.test(l))).map((f) => g.frames.get(f.id).actor ?? 'user'));
  const approvers = new Set(flow.frames.filter((f) => actLabels(f).some((l) => /^(approve|reject|decline)\b/.test(l) && !/for approval/.test(l))).map((f) => g.frames.get(f.id).actor ?? 'user'));
  const selfApproval = [...submitters].some((a) => approvers.has(a)) && submitters.size > 0 && approvers.size > 0;

  const paths = [];
  for (const s of starts) for (const gl of goals) {
    if (!reach.has(gl)) continue;
    const p = shortestPath(g, costs, s, gl);
    if (p) paths.push({ start: s, goal: gl, ...p, alternatives: g.frames.size <= PATH_LIMIT ? countSimplePaths(g, s, gl) : null });
  }
  if ((flow.edges ?? []).some((e) => e.navigation === 'CONDITIONAL')) warnings.push('Conditional branches present: metrics show the cheapest route; see worst_case for the longest one, and model each branch explicitly if it matters.');
  const multiActor = new Set(flow.frames.map((f) => g.frames.get(f.id).actor).filter(Boolean)).size > 1;
  const ctxBase = { flow, g, profile, costs, escalation, starts, goals, flowType, selfApproval, submitters, multiActor, unwired, frameSet: [...reach] };
  const defects = structuralDefects(ctxBase, reach);
  if (unwired) defects.unshift({ type: 'unwired_navigation', frame: flow.frames[0].id, detail: 'Screens are not linked. AI-generated files often ship like this; navigation must be wired before users can complete the task.' });
  const loops = findLoops(g);

  // analyse every path; findings dedupe by rule+frame
  const allFindings = new Map();
  const pathReports = paths.map((p) => {
    const ctx = { ...ctxBase, path: p };
    const fs = classifyFrames(ctx);
    for (const f of fs) { const k = `${f.rule}|${f.frame}|${f.message}`; if (!allFindings.has(k)) allFindings.set(k, f); }
    const rep = { start: p.start, goal: p.goal, frames: p.frames, alternatives: p.alternatives, metrics: pathMetrics(ctx, p) };
    if ((p.alternatives ?? 0) > 1 && g.frames.size <= 300) {
      const all = enumeratePaths(g, p.start, p.goal);
      const scored = all.map((q) => ({ q, m: pathMetrics(ctx, q) }));
      const worst = scored.reduce((a, b) => (b.m.elapsed_seconds > a.m.elapsed_seconds ? b : a), scored[0]);
      if (worst && worst.m.elapsed_seconds > rep.metrics.elapsed_seconds) rep.worst_case = { frames: worst.q.frames, metrics: worst.m };
      // classify frames that appear only on longer routes too (sequence rules included)
      for (const { q } of scored.slice(0, 20)) for (const f of classifyFrames({ ...ctx, path: q })) { const k = `${f.rule}|${f.frame}|${f.message}`; if (!allFindings.has(k)) allFindings.set(k, f); }
    }
    return rep;
  });
  if (!paths.length) {
    // still classify frames reachable from start so the designer gets something useful
    const p = { frames: [...reach], edges: [] };
    for (const f of classifyFrames({ ...ctxBase, path: p })) { const k = `${f.rule}|${f.frame}|${f.message}`; if (!allFindings.has(k)) allFindings.set(k, f); }
  }

  // exit-path asymmetry (cancel parity)
  const parity = [];
  if (flowType === 'exit') {
    const ref = flow.task?.entry_reference_steps;
    const exitSteps = pathReports.length ? Math.min(...pathReports.map((r) => r.metrics.screens + r.metrics.overlays)) : null;
    const regions = profile.regions;
    const levels = DATA.guardrails.cancel_parity;
    if (ref == null) parity.push(finding('VERIFY', 'cancel_parity', starts[0], 'Exit flow detected. Give task.entry_reference_steps (how many steps sign-up takes) to test that leaving is no harder than joining.'));
    else if (exitSteps != null && exitSteps > ref) {
      const hard = regions.includes('EU') && ['B2C', 'D2C'].includes(profile.business_model);
      const lvl = hard ? 'hard' : regions.includes('UK') ? 'flag' : 'sludge';
      parity.push(finding('SLUDGE', 'cancel_parity', starts[0], `Leaving takes ${exitSteps} steps but joining takes ${ref}. ${hard ? 'For EU B2C contracts this breaches the Art 11a withdrawal-function rule (since 19 Jun 2026).' : lvl === 'flag' ? 'UK DMCCA subscription rules expected from 2027 require easy exit; fix before then.' : 'Asymmetric exit is sludge (direction + asymmetry tests).'}`, { severity: hard ? 'violation' : 'warning', basis: hard ? levels.EU.basis : (levels[regions[0]] ?? levels.other).basis }));
    }
  }

  // flow-level checks
  const flowLevel = [];
  if (escalation.categories.credit) {
    const onScreen = flow.frames.some((f) => { const t = normalise([...(f.text ?? []), f.name].join(' | ')); return new RegExp(DATA.lexicon.credit_regex, 'iu').test(t) || matchAny(t, ['total cost of credit', 'total amount payable', 'interest rate', 'key fact statement', 'annual percentage rate', 'late fee']).length; });
    if (!onScreen) {
      const at = flow.frames.find((f) => matchAny(frameText(f), DATA.lexicon.critical_terms.credit).length)?.id ?? starts[0];
      flowLevel.push(finding('IMPROVE', 'credit_disclosure_missing', at, 'Credit is offered but the cost (APR, total payable, fees, instalment dates) is not shown on screen — a linked PDF or a bare "I agree" is not disclosure. Show a Key Fact Statement–style summary before acceptance.', { severity: 'violation', tag: 'REG' }));
    }
  }
  const moneyRelease = flow.frames.some((f) => ['money', 'any'].includes(releaseKind(f)));
  if (moneyRelease && ['payments', 'lending'].includes(profile.money_regulation) && ![...allFindings.values()].some((f) => f.rule === 'strong_auth')) {
    flowLevel.push(finding('IMPROVE', 'auth_before_money_missing', starts[0], 'Money moves but no authentication step was found (PIN, OTP, biometric, passkey). Most regimes (EU/UK SCA, India AFA) require one; check whether it happens outside this flow.'));
  }
  const findings = [...allFindings.values(), ...parity, ...flowLevel].sort((a, b) => VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict));
  // per-frame verdict = highest precedence finding
  const frameVerdicts = {};
  for (const f of flow.frames) {
    const fs = findings.filter((x) => x.frame === f.id || (x.frames ?? []).includes(f.id));
    const v = fs.map((x) => x.verdict).filter((x) => x !== 'OK').sort((a, b) => VERDICT_ORDER.indexOf(a) - VERDICT_ORDER.indexOf(b))[0] ?? 'OK';
    frameVerdicts[f.id] = v;
  }
  const depth = overlayDepth(g);
  if (depth > 2) findings.push(finding('REDUCIBLE', 'disclosure_depth', starts[0], `Overlays nest ${depth} levels deep (NN/g: more than 2 levels of disclosure loses users).`));

  const credit = !!escalation.categories.credit;
  const result = {
    ok: true,
    engine_version: '0.1.0',
    source: unwired ? 'unwired_estimate' : flow.source ?? 'manual',
    profile,
    escalation,
    flow_type: flowType,
    warnings: [...new Set(warnings)],
    defects,
    loops,
    paths: pathReports,
    findings,
    frame_verdicts: frameVerdicts,
    summary: summarise(findings, defects, pathReports),
    cautions: credit ? ['Credit flow: any step reduction here is treated as suspicious (dark nudge: frictionless credit, sticky repayment).'] : [],
    opts,
  };
  Object.defineProperty(result, '_graph', { value: { g, starts, flow }, enumerable: false });
  return result;
}

function summarise(findings, defects, paths) {
  const counts = Object.fromEntries(VERDICT_ORDER.map((v) => [v, findings.filter((f) => f.verdict === v).length]));
  const best = paths.length ? paths.reduce((a, b) => (a.metrics.elapsed_seconds <= b.metrics.elapsed_seconds ? a : b)) : null;
  return { counts, defects: defects.length, violations: findings.filter((f) => f.severity === 'violation').length, best_path: best ? { goal: best.goal, ...pick(best.metrics, ['screens', 'overlays', 'fields', 'klm_seconds', 'handoffs', 'elapsed_seconds']) } : null };
}
const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]]));

// ---------- proposal check ----------
const isProtected = (f) => f.verdict === 'LOCK' || (f.verdict === 'IMPROVE' && f.tag);
function protectedInstances(R) {
  const { g } = R._graph;
  const set = new Map();
  for (const f of R.findings) {
    if (!isProtected(f) || f.rule === 'value_release_point' || f.severity === 'violation') continue;
    const actor = g.frames.get(f.frame)?.actor ?? 'user';
    set.set(`${f.rule}|${actor}`, { rule: f.rule, actor, frame: f.frame });
  }
  return set;
}
function classGate(rule) {
  return DATA.guardrails.classes.find((c) => c.id === rule)?.gates ?? 'any';
}
// For every release frame: which protected classes precede it on all / some routes, and which appear only after it.
function gateMap(R) {
  const { g, starts } = R._graph;
  const lockedAt = new Map(); // frameId -> Set(rule)
  for (const f of R.findings) if (isProtected(f) && f.rule !== 'value_release_point' && f.severity !== 'violation') { if (!lockedAt.has(f.frame)) lockedAt.set(f.frame, new Set()); lockedAt.get(f.frame).add(`${f.rule}|${g.frames.get(f.frame)?.actor ?? 'user'}`); }
  const res = { money: new Map(), publication: new Map() };
  const releases = [...g.frames.values()].filter((f) => releaseKind(f));
  for (const rel of releases) {
    const kinds = releaseKind(rel) === 'any' ? ['money', 'publication'] : [releaseKind(rel)];
    const routes = starts.flatMap((s) => (s === rel.id ? [{ frames: [s] }] : enumeratePaths(g, s, rel.id, 200)));
    if (!routes.length) continue;
    for (const kind of kinds) {
      const per = res[kind];
      for (const route of routes) {
        const before = new Set();
        route.frames.slice(0, -1).forEach((id) => { for (const r of lockedAt.get(id) ?? []) before.add(r); });
        for (const r of new Set([...before])) {
          const cg = classGate(r.split('|')[0]);
          if (cg !== 'any' && cg !== kind) continue;
          const e = per.get(r) ?? { some: 0, routes: 0 };
          e.some += 1; per.set(r, e);
        }
        for (const [r, e] of per) e.routes = routes.length;
      }
      for (const e of per.values()) e.routes = routes.length;
    }
  }
  return res;
}
function laterOnly(R, key) {
  // protected class (by actor) appears only after a release frame
  const { g } = R._graph;
  const [rule, actor] = key.split('|');
  const frames = R.findings.filter((f) => f.rule === rule && isProtected(f) && (g.frames.get(f.frame)?.actor ?? 'user') === actor).map((f) => f.frame);
  const gate = classGate(rule);
  const releases = [...g.frames.values()].filter((f) => releaseKind(f) && (gate === 'any' || releaseKind(f) === 'any' || releaseKind(f) === gate)).map((f) => f.id);
  for (const rel of releases) {
    const after = reachable(g, [rel]);
    after.delete(rel);
    const beforeRel = new Set();
    for (const s of R._graph.starts) for (const p of enumeratePaths(g, s, rel, 200)) p.frames.slice(0, -1).forEach((x) => beforeRel.add(x));
    if (frames.length && frames.every((fr) => after.has(fr) || fr === rel) && !frames.some((fr) => beforeRel.has(fr))) return true;
  }
  return false;
}

export function compare(before, afterIn) {
  const violations = [];
  const warnings = [];
  // the after-flow is judged in the before-flow's context: a proposal cannot change its own rules
  const after = afterIn && typeof afterIn === 'object' ? { ...afterIn } : afterIn;
  if (after && before && JSON.stringify(after.profile ?? {}) !== JSON.stringify(before.profile ?? {})) {
    warnings.push('The after-flow declared a different profile; it was analysed with the before-flow\'s profile so the rules stay the same.');
    after.profile = before.profile;
  }
  const A = analyze(before);
  const B = analyze(after);
  if (!A.ok || !B.ok) return { ok: false, errors: [...(A.errors ?? []).map((e) => 'before: ' + e), ...(B.errors ?? []).map((e) => 'after: ' + e)] };
  if (A.source !== 'unwired_estimate' && B.source === 'unwired_estimate') violations.push({ invariant: 'after_flow_measurable', detail: 'The after-flow has no links, so its paths cannot be measured or checked. Wire it like the before-flow.' });
  if ((before.goals ?? []).length && !(after.goals ?? []).length) violations.push({ invariant: 'after_flow_measurable', detail: 'The after-flow declares no goal. Declare the same goal(s) as the before-flow.' });
  // dismissed locks (only non-REG, only with a named replacement)
  const dismissed = new Set();
  for (const d of after.meta?.dismissed_locks ?? []) {
    const cls = DATA.guardrails.classes.find((c) => c.id === d.rule);
    const tag = cls?.tag ?? 'REG';
    if (['REG', 'GATE'].includes(tag)) violations.push({ invariant: 'cannot_dismiss', detail: `"${d.rule}" is backed by regulation and cannot be dismissed.` });
    else if (!d.replacement) violations.push({ invariant: 'cannot_dismiss', detail: `Dismissing "${d.rule}" needs a named equal-or-stronger replacement control.` });
    else dismissed.add(d.rule);
  }

  // 1. every protected step, per actor, survives
  const pa = protectedInstances(A), pb = protectedInstances(B);
  const afterCorpus = normalise(after.frames.map((f) => [f.name, ...(Array.isArray(f.text) ? f.text : [f.text]), ...(f.inputs ?? []).map((i) => i?.label ?? i), ...(f.actions ?? []).map((a) => a?.label ?? a)].join(' | ')).join(' | '));
  const notNeeded = new Set(DATA.guardrails.classes.filter((c) => c.required_if_after_has && !matchAny(afterCorpus, c.required_if_after_has).length).map((c) => c.id));
  for (const [k, v] of pa) if (!pb.has(k) && !dismissed.has(v.rule) && !notNeeded.has(v.rule)) violations.push({ invariant: 'protected_class_preserved', detail: `Protected step "${v.rule}" done by "${v.actor}" (frame "${v.frame}") is missing after the change. Improve or move it, never remove it.` });

  // 2. value-release gates: checks may move later, never past release, and never drop off routes
  const ga = gateMap(A), gb = gateMap(B);
  for (const kind of ['money', 'publication']) {
    for (const [rule, e] of ga[kind]) {
      const f = gb[kind].get(rule);
      const allBefore = e.some === e.routes;
      const [rn, ra] = rule.split('|');
      if (!f || f.some === 0) violations.push({ invariant: 'value_release_gate', detail: `"${rn}" by "${ra}" no longer happens before the ${kind === 'money' ? 'money-release' : 'publication'} point on any route. Checks may move later, but must come before release.` });
      else if (allBefore && f.some < f.routes) violations.push({ invariant: 'value_release_gate', detail: `"${rn}" by "${ra}" used to guard every route to ${kind} release; now ${f.routes - f.some} of ${f.routes} route(s) skip it.` });
    }
  }
  for (const key of pa.keys()) if (laterOnly(B, key) && !laterOnly(A, key)) { const [rn, ra] = key.split('|'); violations.push({ invariant: 'value_release_gate', detail: `"${rn}" by "${ra}" now happens only after the release point.` }); }
  if ([...A._graph.g.frames.values()].some((f) => releaseKind(f)) && ![...B._graph.g.frames.values()].some((f) => releaseKind(f))) warnings.push('The before-flow marks a value-release point but the after-flow does not; mark it so the gate check can run.');

  // 2b. protected details: fields on protected screens and must-show details survive (moved, fetched or explicitly replaced)
  const replaced = new Set(Object.keys(after.meta?.replacements ?? {}).map(normalise));
  const lockedInputs = (R) => {
    const { g } = R._graph; const out = new Map();
    for (const f of R.findings) {
      if (f.verdict !== 'LOCK' || !['REG', 'STD', 'RES'].includes(f.tag) || dismissed.has(f.rule) || notNeeded.has(f.rule)) continue;
      for (const i of g.frames.get(f.frame)?.inputs ?? []) { const k = normalise(i.label_original ?? i.label); if (k) out.set(k, f.rule); }
    }
    return out;
  };
  const allAfterInputs = new Set([...B._graph.g.frames.values()].flatMap((f) => (f.inputs ?? []).map((i) => normalise(i.label_original ?? i.label))));
  for (const [lbl, rule] of lockedInputs(A)) if (!allAfterInputs.has(lbl) && !replaced.has(lbl)) violations.push({ invariant: 'protected_inputs_preserved', detail: `"${lbl}" (part of protected "${rule}") is gone. Keep it, fetch it (mark it prefilled), or declare meta.replacements["${lbl}"] with the equal-or-stronger control.` });
  for (const rule of ['dynamic_linking']) {
    if (!A.findings.some((f) => f.rule === rule) && B.findings.some((f) => f.rule === rule)) violations.push({ invariant: 'protected_detail_lost', detail: 'The authentication screen no longer shows the amount and payee (SCA dynamic linking).' });
  }
  // 3. actors
  const beforeActor = new Map([...A._graph.g.frames].map(([id, f]) => [id, f.actor ?? 'user']));
  for (const f of after.frames) {
    if (Array.isArray(f.merged_from) && f.merged_from.length) {
      const actors = new Set(f.merged_from.map((id) => beforeActor.get(String(id)) ?? 'user'));
      if (actors.size > 1) violations.push({ invariant: 'no_cross_actor_merge', detail: `"${f.name ?? f.id}" merges steps from different actors (${[...actors].join(', ')}). Collapse steps within one actor only.` });
    }
  }
  // 4. no unresolved rule violations (pre-ticked defaults, self-approval, cancel parity, unreviewed AI content)
  const vB = B.findings.filter((f) => f.severity === 'violation');
  for (const v of vB) violations.push({ invariant: 'no_rule_violations', detail: `${v.rule} on "${v.frame}": ${v.message}` });

  // 4b. no new sludge
  const sludgeCount = (R) => R.findings.filter((f) => f.verdict === 'SLUDGE').reduce((m, f) => m.set(f.rule, (m.get(f.rule) ?? 0) + 1), new Map());
  const sA = sludgeCount(A), sB = sludgeCount(B);
  for (const [rule, n] of sB) if (n > (sA.get(rule) ?? 0)) violations.push({ invariant: 'no_new_sludge', detail: `The proposal adds "${rule}" sludge (${sA.get(rule) ?? 0} → ${n}).` });
  const keysA = new Set(A.findings.filter((f) => f.verdict === 'SLUDGE').map((f) => `${f.rule}|${f.frame}`));
  for (const f of B.findings.filter((x) => x.verdict === 'SLUDGE')) {
    if (['retention_obstacle', 'exit_channel_switch', 'exit_confirm_nudges_stay', 'cancel_parity', 'preticked_default'].includes(f.rule)) violations.push({ invariant: 'no_new_sludge', detail: `The proposal still contains "${f.rule}" on "${f.frame}" — never acceptable in a proposed flow.` });
    else if (!keysA.has(`${f.rule}|${f.frame}`) && !violations.some((v) => v.detail.includes(`"${f.rule}" sludge`))) violations.push({ invariant: 'no_new_sludge', detail: `New "${f.rule}" sludge on "${f.frame}".` });
  }
  // 5. handoffs, confirmations
  const best = (R) => R.summary.best_path ?? {};
  const a = best(A), b = best(B);
  if ((b.handoffs ?? 0) > (a.handoffs ?? 0) && !after.meta?.accepts_new_handoff) violations.push({ invariant: 'no_hidden_handoff', detail: `Handoffs rise from ${a.handoffs} to ${b.handoffs}. Cutting clicks by adding a handoff is a probable regression; set meta.accepts_new_handoff only if this is deliberate and explained.` });
  if ((b.elapsed_seconds ?? 0) > (a.elapsed_seconds ?? 0) + 0.01) warnings.push(`Elapsed time rises from ${a.elapsed_seconds}s to ${b.elapsed_seconds}s.`);
  const cnt = (R) => Math.max(0, ...R.paths.flatMap((p) => [p.metrics.confirm_count, p.worst_case?.metrics.confirm_count ?? 0]));
  const cA = cnt(A), cB = cnt(B);
  const allowance = B.flow_type === 'exit' ? Math.max(cA, 1) : cA;
  if (cB > allowance) violations.push({ invariant: 'confirm_budget', detail: `Confirmations rise from ${cA} to ${cB}. Each extra confirm weakens the ones that matter.` });
  if (A.escalation.categories.credit && (b.screens ?? 0) < (a.screens ?? 0)) warnings.push('Credit flow got shorter: confirm that disclosure, affordability and cooling-off steps are intact and that repayment/exit got at least as easy.');
  if (after.profile?.preset !== before.profile?.preset) warnings.push('Before and after use different presets; deltas may not be comparable.');
  const delta = {};
  for (const k of ['screens', 'overlays', 'fields', 'klm_seconds', 'handoffs', 'elapsed_seconds']) delta[k] = round((b[k] ?? 0) - (a[k] ?? 0));
  return { ok: violations.length === 0, violations, warnings, before: a, after: b, delta, before_report: A, after_report: B };
}
