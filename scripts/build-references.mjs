// Regenerates skills/ux-steps/references/{profiles,patterns,guardrails}.md from data/*.json.
// Run: node scripts/build-references.mjs   (CI checks the output is up to date)
import { readFileSync, writeFileSync } from 'node:fs';
const D = (f) => JSON.parse(readFileSync(new URL(`../skills/ux-steps/data/${f}`, import.meta.url), 'utf8'));
const out = (f, s) => writeFileSync(new URL(`../skills/ux-steps/references/${f}`, import.meta.url), s);
const prof = D('profiles.json'), pat = D('patterns.json'), gr = D('guardrails.json'), bm = D('business-models.json');
const HDR = '<!-- Generated from data/*.json by scripts/build-references.mjs. Edit the JSON, not this file. -->\n\n';

let p = HDR + '# Profiles and presets\n\nThe profile decides thresholds, which patterns may apply, which guard-rails load and how fixes are prioritised. Any dimension left blank takes its **protective default**. The engine also raises criticality on its own when it sees money, identity, credit, health, safety or approval terms.\n\n## Dimensions\n\n| Dimension | Values | Protective default | What it shifts |\n|---|---|---|---|\n';
for (const [k, d] of Object.entries(prof.dimensions)) p += `| \`${k}\` | ${(d.values ?? [d.type]).join(', ')} | ${JSON.stringify(d.protective_default)} | ${d.shifts} |\n`;
p += '\n## Presets\n\n';
for (const [id, s] of Object.entries(prof.presets)) {
  p += `### \`${id}\`${s.status === 'deferred' ? ' (not calibrated yet)' : ''}\n${s.label}\n\n`;
  const kv = Object.entries(s).filter(([k]) => !['label', 'status'].includes(k)).map(([k, v]) => `- **${k}**: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
  p += kv.join('\n') + '\n\n';
}
p += '## Touchpoint → default preset\n\n| Touchpoint | Preset |\n|---|---|\n';
for (const [t, v] of Object.entries(bm.touchpoint_default_preset)) p += `| ${t} | \`${v}\` |\n`;
p += '\n## Business models\n\n| Model | Actors | Typical bloat | Protected |\n|---|---|---|---|\n';
for (const [m, v] of Object.entries(bm.models)) p += v.same_as ? `| ${m} | same as ${v.same_as}${v.note ? ` (${v.note})` : ''} | | |\n` : `| ${m}${v.note ? ` (${v.note})` : ''} | ${(v.actors ?? []).join(', ')} | ${(v.bloat ?? []).join('; ')} | ${(v.protected ?? []).join('; ')} |\n`;
p += '\n## Prioritisation lenses\n\n' + Object.entries(prof.prioritisation_lenses).map(([k, v]) => `- **${k}**: ${v}`).join('\n') + '\n';
out('profiles.md', p);

let q = HDR + '# Reduction patterns\n\nEvidence grades: **I** independent research · **V** vendor/consortium-reported (directional only) · **R** regulation · **D** design-system convention · **H** hypothesis. Apply a pattern only when its signature matches **and** no "do not use when" condition holds.\n\n';
const row = (x) => `### \`${x.id}\`${x.verdict ? ` → ${x.verdict}` : ''}\n- **Removes:** ${x.removes ?? '—'}\n- **Detect:** ${x.detect}\n- **Contexts:** ${(x.contexts ?? ['see suggest_only_when']).join(', ')}${x.suggest_only_when ? `\n- **Suggest only when:** ${x.suggest_only_when}` : ''}\n- **Do not use when:** ${(x.do_not_use_when ?? []).length ? x.do_not_use_when.join('; ') : 'no known exclusion'}${x.must_include ? `\n- **Must include:** ${x.must_include.join('; ')}` : ''}${x.replace_with ? `\n- **Replace with:** ${x.replace_with}` : ''}${x.cost_note ? `\n- **Note:** ${x.cost_note}` : ''}${x.note ? `\n- **Note:** ${x.note}` : ''}\n- **Evidence:** ${(x.evidence ?? []).map((e) => `[${e.grade}] ${e.claim} (${e.source})`).join(' · ')}\n`;
q += '## Consumer, one-off and protected-cost moves\n\n' + pat.patterns.map(row).join('\n') + '\n## Expert, frequent and enterprise moves\n\n' + pat.expert_patterns.map(row).join('\n') + '\n## Verify-only\n\n' + pat.verify_only.map(row).join('\n');
out('patterns.md', q);

let g = HDR + '# Guard-rails\n\nTag strength: **REG** cannot be dismissed · **STD/RES** dismiss only by naming an equal-or-stronger replacement · **PRAC/INF** advisory unless promoted (marked ★). Source: Critical_UX ' + gr.critical_ux_source.version + '.\n\n| Class | Verdict | Tag | Matches on | Safe reductions | Must keep |\n|---|---|---|---|---|---|\n';
for (const c of gr.classes) g += `| \`${c.id}\` | ${c.verdict} | ${c.tag}${c.promoted ? ' ★' : ''} | ${c.scope ? `(${c.scope}) ` : ''}${c.match.slice(0, 8).join(', ')}${c.match.length > 8 ? ', …' : ''} | ${(c.safe_reduction ?? []).join('; ') || '—'} | ${(c.must_keep ?? []).join('; ') || '—'} |\n`;
g += `\n## Sludge test\n\n- **Direction:** ${gr.sludge_test.direction}\n- **Beneficiary:** ${gr.sludge_test.beneficiary}\n- **Asymmetry:** ${gr.sludge_test.asymmetry}\n- **Never protected:** ${gr.sludge_test.never_protected.join('; ')}\n- **Suspicious reductions:** ${gr.sludge_test.suspicious_reductions.join('; ')}\n\n## Cancel parity by region\n\n` + Object.entries(gr.cancel_parity).map(([r, v]) => `- **${r}** (${v.level}): ${v.basis ?? 'treat unequal exit as sludge'}`).join('\n') + `\n\n## Value-release principle\n\n${gr.value_release_principle}\n`;
out('guardrails.md', g);
console.log('references rebuilt');
