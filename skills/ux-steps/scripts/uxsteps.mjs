#!/usr/bin/env node
// UX Steps CLI.
//   node uxsteps.mjs analyze <flow.json> [--json]
//   node uxsteps.mjs compare <before.json> <after.json> [--json]
//   node uxsteps.mjs validate <flow.json>
//   node uxsteps.mjs presets
import { readFileSync } from 'node:fs';
import { analyze, compare, validateFlow, DATA } from './engine.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const asJson = rest.includes('--json');
const files = rest.filter((a) => !a.startsWith('--'));

function read(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch (e) { fail(`Could not read ${path}: ${e.message}`); }
}
function fail(msg, code = 2) { process.stderr.write(msg + '\n'); process.exit(code); }

const human = (sec) => { if (sec == null) return '-'; if (sec < 120) return `${sec}s`; const m = sec / 60; if (m < 120) return `${Math.round(m)} min`; const h = m / 60; if (h < 48) return `${Math.round(h * 10) / 10} h`; return `${Math.round((h / 24) * 10) / 10} days`; };
const ICON = { LOCK: '🔒', IMPROVE: '🛠', SLUDGE: '🧹', REDUCIBLE: '✂️', ACCELERATE: '⚡', VERIFY: '🔍', OK: '✓' };

export function toMarkdown(r) {
  if (!r.ok) return `**Cannot analyse this flow**\n\n${r.errors.map((e) => `- ${e}`).join('\n')}\n`;
  const L = [];
  L.push(`# UX Steps report`);
  L.push(`Preset: **${r.profile.preset ?? 'none (protective defaults)'}** · criticality **${r.profile.criticality}** · flow type **${r.flow_type}** · source **${r.source}**`);
  if (r.profile.defaulted?.length) L.push(`Protective defaults used for: ${r.profile.defaulted.join(', ')}`);
  if (r.escalation.notes.length) L.push('', ...r.escalation.notes.map((n) => `> ⚠ ${n}`));
  if (r.warnings.length) L.push('', '**Warnings**', ...r.warnings.map((w) => `- ${w}`));
  if (r.cautions.length) L.push('', ...r.cautions.map((c) => `> ⚠ ${c}`));
  L.push('', '## Paths');
  for (const p of r.paths) {
    const m = p.metrics;
    L.push(`- **${p.start} → ${p.goal}** (${p.alternatives ?? '?'} route${p.alternatives === 1 ? '' : 's'}): ${m.screens} screens, ${m.overlays} overlays, ${m.fields} fields, ${m.klm_seconds}s modelled effort, ${m.handoffs} handoffs, ${human(m.elapsed_seconds)} elapsed${m.annual_hours != null ? `, ${m.annual_hours} h/year of active work` : ''}${m.annual_cost != null ? ` (≈${m.annual_cost}/year in the currency of loaded_cost_per_hour)` : ''}`);
    if (p.worst_case) L.push(`  - worst-case route: ${p.worst_case.metrics.screens} screens, ${p.worst_case.metrics.klm_seconds}s effort, ${human(p.worst_case.metrics.elapsed_seconds)} elapsed (${p.worst_case.frames.join(' → ')})`);
    if (Object.keys(m.per_actor).length > 1) L.push(`  - per actor: ${Object.entries(m.per_actor).map(([a, s]) => `${a} ${s}s`).join(', ')}`);
    for (const fl of m.flags) L.push(`  - ${fl}`);
  }
  if (!r.paths.length) L.push('- No start→goal path could be measured.');
  if (r.defects.length) { L.push('', '## Defects'); for (const d of r.defects) L.push(`- **${d.type}** — ${d.detail}`); }
  L.push('', '## Findings');
  for (const v of ['LOCK', 'IMPROVE', 'SLUDGE', 'REDUCIBLE', 'ACCELERATE', 'VERIFY']) {
    const fs = r.findings.filter((f) => f.verdict === v);
    if (!fs.length) continue;
    L.push('', `### ${ICON[v]} ${v} (${fs.length})`);
    for (const f of fs) {
      const ev = (f.evidence ?? []).map((e) => `[${e.grade}]`).join('');
      L.push(`- \`${f.frame}\` · ${f.rule}${f.severity === 'violation' ? ' · **violation**' : ''}${ev ? ' · ' + ev : ''} — ${f.message}`);
      if (f.safe_reduction?.length) L.push(`  - safe reductions: ${f.safe_reduction.join('; ')}`);
    }
  }
  return L.join('\n') + '\n';
}

export function compareMarkdown(c) {
  if (c.errors) return `**Cannot compare**\n${c.errors.map((e) => `- ${e}`).join('\n')}\n`;
  const L = [`# UX Steps proposal check: ${c.ok ? '✅ passes invariants' : '❌ blocked'}`];
  L.push('', '| | screens | overlays | fields | effort (s) | handoffs | elapsed (s) |', '|---|---|---|---|---|---|---|');
  const row = (n, o) => `| ${n} | ${o.screens ?? '-'} | ${o.overlays ?? '-'} | ${o.fields ?? '-'} | ${o.klm_seconds ?? '-'} | ${o.handoffs ?? '-'} | ${o.elapsed_seconds ?? '-'} |`;
  L.push(row('before', c.before), row('after', c.after), row('delta', c.delta));
  if (c.violations.length) L.push('', '## Violations', ...c.violations.map((v) => `- **${v.invariant}** — ${v.detail}`));
  if (c.warnings.length) L.push('', '## Warnings', ...c.warnings.map((w) => `- ${w}`));
  return L.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (cmd === 'analyze') {
    if (!files[0]) fail('usage: analyze <flow.json> [--json]');
    const r = analyze(read(files[0]));
    process.stdout.write(asJson ? JSON.stringify(r, null, 2) + '\n' : toMarkdown(r));
    process.exit(r.ok ? 0 : 1);
  } else if (cmd === 'compare') {
    if (files.length < 2) fail('usage: compare <before.json> <after.json> [--json]');
    const c = compare(read(files[0]), read(files[1]));
    const slim = { ...c }; delete slim.before_report; delete slim.after_report;
    process.stdout.write(asJson ? JSON.stringify(slim, null, 2) + '\n' : compareMarkdown(c));
    process.exit(c.ok ? 0 : 1);
  } else if (cmd === 'validate') {
    if (!files[0]) fail('usage: validate <flow.json>');
    const v = validateFlow(read(files[0]));
    process.stdout.write(JSON.stringify(v, null, 2) + '\n');
    process.exit(v.errors.length ? 1 : 0);
  } else if (cmd === 'presets') {
    for (const [id, p] of Object.entries(DATA.profiles.presets)) process.stdout.write(`${id}${p.status === 'deferred' ? ' (deferred)' : ''} — ${p.label}\n`);
  } else {
    fail('commands: analyze <flow> | compare <before> <after> | validate <flow> | presets  (add --json for machine output)');
  }
}
