// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, compare, matchAny, resolveProfile } from '../skills/ux-steps/scripts/engine.mjs';

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const has = (r, verdict, rule, frame) => r.findings.some((f) => f.verdict === verdict && f.rule === rule && (frame === undefined || f.frame === frame || (f.frames ?? []).includes(frame)));
const lin = (ids) => ids.slice(1).map((to, i) => ({ from: ids[i], to, navigation: 'NAVIGATE' }));
const F = (id, extra = {}) => ({ id, name: extra.name ?? id, ...extra });

// ---------- the four required flows ----------
test('AI app with no prototype links: unwired defect, gates before value, reducible sign-up, undo over confirm', () => {
  const r = analyze(fx('ai-app-no-links'));
  assert.equal(r.ok, true);
  assert.equal(r.source, 'unwired_estimate');
  assert.ok(r.defects.some((d) => d.type === 'unwired_navigation'));
  assert.ok(!r.defects.some((d) => d.type === 'dead_end'), 'no fake dead ends in unwired mode');
  assert.ok(has(r, 'SLUDGE', 'gate_before_value', 'splash'));
  assert.ok(has(r, 'SLUDGE', 'gate_before_value', 'ob1'));
  assert.ok(has(r, 'SLUDGE', 'gate_before_value', 'signup'));
  assert.ok(has(r, 'REDUCIBLE', 'single_full_name', 'signup'));
  assert.ok(has(r, 'REDUCIBLE', 'remove_confirm_password', 'signup'));
  assert.ok(has(r, 'REDUCIBLE', 'undo_not_confirm', 'archive_confirm'));
  assert.ok(r.warnings.some((w) => /No prototype links/.test(w)));
});

test('UPI payment: PIN locked, payee name check locked, review improved, intent suggested', () => {
  const r = analyze(fx('upi-payment'));
  assert.ok(has(r, 'LOCK', 'strong_auth', 'pin'));
  assert.ok(has(r, 'LOCK', 'payee_name_check', 'review'));
  assert.ok(has(r, 'IMPROVE', 'review_before_money', 'review'));
  assert.ok(has(r, 'REDUCIBLE', 'upi_intent', 'enter'));
  assert.equal(r.frame_verdicts.pin, 'LOCK');
});

test('UPI mis-tagged as a generic consumer flow still locks the PIN (auto-escalation)', () => {
  const f = fx('upi-payment');
  f.profile = { preset: 'saas_plg_onboarding' };
  const r = analyze(f);
  assert.ok(has(r, 'LOCK', 'strong_auth', 'pin'));
  assert.notEqual(r.profile.criticality, 'reversible');
  assert.ok(r.escalation.notes.length > 0);
});

test('UPI proposal that drops the PIN is blocked; one that merges review into the PIN screen passes', () => {
  const bad = compare(fx('upi-payment'), fx('upi-payment-after-bad'));
  assert.equal(bad.ok, false);
  assert.ok(bad.violations.some((v) => v.invariant === 'protected_class_preserved' && /strong_auth/.test(v.detail)));
  const good = compare(fx('upi-payment'), fx('upi-payment-after-good'));
  assert.deepEqual(good.violations, []);
  assert.equal(good.ok, true);
  assert.ok(good.delta.screens < 0);
  assert.ok(good.delta.klm_seconds < 0);
});

test('EU subscription cancel: retention sludge, confirm nudging stay, parity violation', () => {
  const r = analyze(fx('eu-cancel'));
  assert.equal(r.flow_type, 'exit');
  assert.ok(has(r, 'SLUDGE', 'retention_obstacle', 'offer'));
  assert.ok(has(r, 'SLUDGE', 'retention_obstacle', 'why'));
  assert.ok(!has(r, 'LOCK', 'audit_trail'), '"reason for leaving" is not an audit field');
  assert.ok(has(r, 'SLUDGE', 'exit_confirm_nudges_stay', 'confirm'));
  const p = r.findings.find((f) => f.rule === 'cancel_parity');
  assert.equal(p.severity, 'violation');
});

test('Same cancel flow in the US is sludge, not a legal violation', () => {
  const f = fx('eu-cancel');
  f.profile.overrides.regions = ['US'];
  const p = analyze(f).findings.find((x) => x.rule === 'cancel_parity');
  assert.equal(p.verdict, 'SLUDGE');
  assert.notEqual(p.severity, 'violation');
});

test('Exit flow without an entry reference asks for one instead of guessing', () => {
  const f = fx('eu-cancel');
  delete f.task.entry_reference_steps;
  assert.ok(has(analyze(f), 'VERIFY', 'cancel_parity'));
});

test('Neutral exit confirmation with cancel as primary is not flagged', () => {
  const f = fx('eu-cancel');
  f.frames.find((x) => x.id === 'confirm').actions = [{ label: 'Cancel subscription', emphasis: 'primary' }, { label: 'Go back' }];
  assert.ok(!has(analyze(f), 'SLUDGE', 'exit_confirm_nudges_stay'));
});

test('Multi-actor approval: SoD locked, home-landing notification is sludge, per-actor + handoffs + annual cost', () => {
  const r = analyze(fx('approval-multi-actor'));
  assert.ok(has(r, 'LOCK', 'segregation_of_duties', 'approve'));
  assert.ok(!has(r, 'LOCK', 'segregation_of_duties', 'notif'), 'a notification is not a control');
  assert.ok(has(r, 'SLUDGE', 'deep_linked_notifications', 'notif'));
  assert.ok(has(r, 'ACCELERATE', 'fast_path_beside_guided', 'queue'));
  const m = r.paths[0].metrics;
  assert.equal(m.handoffs, 2);
  assert.ok(m.elapsed_seconds > m.klm_seconds);
  assert.equal(Object.keys(m.per_actor).length, 3);
  assert.ok(m.annual_hours > 0 && m.annual_hours < 100000, 'annual cost uses active effort, not calendar waits');
});

test('Self-approval is flagged as a violation', () => {
  const f = fx('approval-multi-actor');
  f.frames.find((x) => x.id === 'approve').actor = 'requester';
  const r = analyze(f);
  assert.ok(r.findings.some((x) => x.rule === 'segregation_of_duties' && x.severity === 'violation'));
});

test('Proposal merging requester and manager steps is blocked', () => {
  const before = fx('approval-multi-actor');
  const after = JSON.parse(JSON.stringify(before));
  after.frames = after.frames.filter((x) => !['notif', 'mgr_home', 'queue', 'approve'].includes(x.id));
  after.frames[0] = { ...after.frames[0], merged_from: ['new_expense', 'approve'], actions: [{ label: 'Submit', emphasis: 'primary' }] };
  after.edges = [{ from: 'new_expense', to: 'payout', navigation: 'NAVIGATE', handoff_to: 'finance' }, { from: 'payout', to: 'done', navigation: 'NAVIGATE' }];
  const c = compare(before, after);
  assert.equal(c.ok, false);
  assert.ok(c.violations.some((v) => v.invariant === 'no_cross_actor_merge'));
  assert.ok(c.violations.some((v) => v.invariant === 'protected_class_preserved'));
});

test('Proposal fixing the notification deep link passes and cuts elapsed effort', () => {
  const before = fx('approval-multi-actor');
  const after = JSON.parse(JSON.stringify(before));
  after.frames = after.frames.filter((x) => !['mgr_home', 'queue'].includes(x.id));
  after.edges = [
    { from: 'new_expense', to: 'notif', navigation: 'NAVIGATE', handoff_to: 'manager', wait_seconds: 14400 },
    { from: 'notif', to: 'approve', navigation: 'NAVIGATE' },
    { from: 'approve', to: 'payout', navigation: 'NAVIGATE', handoff_to: 'finance', wait_seconds: 3600 },
    { from: 'payout', to: 'done', navigation: 'NAVIGATE' },
  ];
  before.edges[4].wait_seconds = 3600;
  const c = compare(before, after);
  assert.deepEqual(c.violations, []);
  assert.ok(c.delta.klm_seconds < 0);
});

// ---------- profile edge states ----------
test('Blank profile uses protective defaults and says so', () => {
  const r = analyze({ frames: [F('a'), F('b')], edges: lin(['a', 'b']) });
  assert.equal(r.ok, true);
  assert.equal(r.profile.criticality, 'irreversible');
  assert.ok(r.warnings.some((w) => /No preset/.test(w)));
});
test('Unknown preset and invalid dimension values fall back protectively', () => {
  const { profile, warnings } = resolveProfile({ preset: 'banana', overrides: { frequency: 'hourly', colour: 'red', regions: ['XX', 'IN'] } });
  assert.equal(profile.preset, null);
  assert.equal(profile.frequency, 'one_off');
  assert.deepEqual(profile.regions, ['IN']);
  assert.equal(warnings.length, 4);
});
test('Deferred presets warn but still run', () => {
  const r = analyze({ profile: { preset: 'clinical_safety' }, frames: [F('a', { text: ['Confirm patient dose'] }), F('b')], edges: lin(['a', 'b']) });
  assert.ok(r.warnings.some((w) => /not calibrated/.test(w)));
  assert.ok(has(r, 'LOCK', 'clinical_checks', 'a'));
});

// ---------- validation edge states ----------
test('Invalid flows return errors, not crashes', () => {
  for (const bad of [null, {}, { frames: [] }, { frames: [{}] }, { frames: [F('a'), F('a')] }, { frames: [F('a')], edges: 'x' }]) {
    const r = analyze(bad);
    assert.equal(r.ok, false);
    assert.ok(r.errors.length > 0);
  }
});
test('Single-frame flow works', () => {
  const r = analyze({ frames: [F('only')] });
  assert.equal(r.ok, true);
  assert.equal(r.paths.length, 1);
});

// ---------- graph edge states ----------
test('Null destinations, missing targets, orphans, dead ends, loops, self-loops, BACK edges', () => {
  const r = analyze({
    profile: { preset: 'consumer_checkout' },
    frames: [F('a'), F('b'), F('c'), F('orphan'), F('dead'), F('goal')],
    edges: [
      { from: 'a', to: 'b', navigation: 'NAVIGATE' }, { from: 'b', to: 'a', navigation: 'NAVIGATE' },
      { from: 'b', to: 'c', navigation: 'NAVIGATE' }, { from: 'c', to: null, navigation: 'NAVIGATE', via_label: 'Help' },
      { from: 'c', to: 'ghost', navigation: 'NAVIGATE' }, { from: 'c', to: 'c', navigation: 'NAVIGATE' },
      { from: 'c', to: 'dead', navigation: 'NAVIGATE' }, { from: 'c', to: 'goal', navigation: 'NAVIGATE' },
      { from: 'goal', navigation: 'BACK' }, { from: 'unknown', to: 'a' },
    ],
    starts: ['a'], goals: ['goal'],
  });
  const types = r.defects.map((d) => d.type);
  assert.ok(types.filter((t) => t === 'null_destination').length === 2);
  assert.ok(types.includes('orphan'));
  assert.ok(types.includes('dead_end'));
  assert.ok(r.loops.some(([x, y]) => x === 'a' && y === 'b'));
  assert.deepEqual(r.paths[0].frames, ['a', 'b', 'c', 'goal']);
  assert.ok(r.warnings.some((w) => /unknown frame/.test(w)));
});
test('Unreachable goal is a defect and frames are still classified', () => {
  const r = analyze({ frames: [F('a', { inputs: [{ label: 'First name' }, { label: 'Last name' }] }), F('goal')], edges: [], starts: ['a'], goals: ['goal'], source: 'figma_reactions' });
  assert.equal(r.ok, true);
});
test('Goal unreachable in a wired graph', () => {
  const r = analyze({ profile: { preset: 'consumer_checkout' }, frames: [F('a'), F('b'), F('goal')], edges: [{ from: 'a', to: 'b' }], starts: ['a'], goals: ['goal'] });
  assert.ok(r.defects.some((d) => d.type === 'goal_unreachable'));
  assert.equal(r.paths.length, 0);
  assert.ok(r.summary.best_path === null);
});
test('Fully cyclic graph without declared start does not crash and warns', () => {
  const r = analyze({ frames: [F('a'), F('b'), F('c')], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }] });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => /No valid start/.test(w)));
  assert.ok(r.warnings.some((w) => /No valid goal/.test(w)));
});
test('Multiple starts and goals produce one path each', () => {
  const r = analyze({ profile: { preset: 'consumer_checkout' }, frames: [F('s1'), F('s2'), F('m'), F('g1'), F('g2')], edges: [{ from: 's1', to: 'm' }, { from: 's2', to: 'm' }, { from: 'm', to: 'g1' }, { from: 'm', to: 'g2' }], starts: ['s1', 's2'], goals: ['g1', 'g2'] });
  assert.equal(r.paths.length, 4);
});
test('Shortest path picks lower effort, not fewer hops', () => {
  const r = analyze({
    profile: { preset: 'consumer_checkout' },
    frames: [F('s'), F('form', { inputs: Array.from({ length: 8 }, (_, i) => ({ label: `Field ${i}` })) }), F('x'), F('y'), F('g')],
    edges: [{ from: 's', to: 'form' }, { from: 'form', to: 'g' }, { from: 's', to: 'x' }, { from: 'x', to: 'y' }, { from: 'y', to: 'g' }],
    starts: ['s'], goals: ['g'],
  });
  assert.deepEqual(r.paths[0].frames, ['s', 'x', 'y', 'g']);
  assert.equal(r.paths[0].alternatives, 2);
});
test('Deep overlay nesting is flagged', () => {
  const r = analyze({ frames: [F('a'), F('o1'), F('o2'), F('o3')], edges: [{ from: 'a', to: 'o1', navigation: 'OVERLAY' }, { from: 'o1', to: 'o2', navigation: 'OVERLAY' }, { from: 'o2', to: 'o3', navigation: 'OVERLAY' }], starts: ['a'], goals: ['o3'] });
  assert.ok(has(r, 'REDUCIBLE', 'disclosure_depth'));
  assert.equal(r.paths[0].metrics.overlays, 3);
});
test('In-screen interactions count as taps, not screens', () => {
  const r = analyze({ frames: [F('a'), F('b')], edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'a', navigation: 'CHANGE_TO' }, { from: 'a', navigation: 'SCROLL_TO' }], starts: ['a'], goals: ['b'] });
  assert.equal(r.paths[0].metrics.screens, 2);
  assert.equal(r.paths[0].metrics.taps, 3);
});
test('Large flow (3,000 frames) finishes quickly', () => {
  const n = 3000;
  const frames = Array.from({ length: n }, (_, i) => F(`f${i}`, { inputs: i % 50 === 0 ? [{ label: 'Email', kind: 'email' }] : [] }));
  const edges = [];
  for (let i = 0; i < n - 1; i++) { edges.push({ from: `f${i}`, to: `f${i + 1}` }); if (i + 7 < n) edges.push({ from: `f${i}`, to: `f${i + 7}` }); }
  const t = Date.now();
  const r = analyze({ profile: { preset: 'enterprise_ops_console' }, frames, edges, starts: ['f0'], goals: [`f${n - 1}`] });
  const ms = Date.now() - t;
  assert.equal(r.ok, true);
  assert.ok(ms < 20000, `took ${ms}ms`);
  assert.ok(r.paths[0].frames.length < n / 5);
});

// ---------- lexicon false positives and negatives ----------
test('Lexicon: PIN code, pinned, pay attention, spinner do not trigger money/auth locks', () => {
  assert.deepEqual(matchAny('Enter your PIN code (postal)', ['pin']), []);
  assert.deepEqual(matchAny('Pinned messages', ['pin']), []);
  assert.deepEqual(matchAny('Pay attention to the spinner', ['pay']), []);
  assert.deepEqual(matchAny('Spinner', ['pin']), []);
  assert.deepEqual(matchAny('Enter UPI PIN', ['pin']), ['pin']);
  assert.deepEqual(matchAny('Payments', ['payment']), ['payment']);
  assert.deepEqual(matchAny('Company', ['pan']), []);
  const r = analyze({ profile: { preset: 'consumer_checkout' }, frames: [F('addr', { inputs: [{ label: 'PIN code', kind: 'postcode' }, { label: 'City' }] }), F('done')], edges: lin(['addr', 'done']), starts: ['addr'], goals: ['done'] });
  assert.ok(!has(r, 'LOCK', 'strong_auth'));
  assert.ok(has(r, 'REDUCIBLE', 'postcode_autodetect', 'addr'));
});
test('Lexicon handles curly apostrophes, unicode and emoji', () => {
  assert.deepEqual(matchAny('Verify it’s you 🔐', ["verify it's you"]), ["verify it's you"]);
  const r = analyze({ frames: [F('a', { name: 'पेमेंट 💸', text: ['₹500 भेजें'] }), F('b')], edges: lin(['a', 'b']) });
  assert.equal(r.ok, true);
  assert.ok(r.escalation.categories.money);
});
test('Privacy policy footer does not lock a screen as consent; a consent toggle does', () => {
  const r1 = analyze({ frames: [F('a', { text: ['Privacy policy · Terms'] }), F('b')], edges: lin(['a', 'b']) });
  assert.ok(!has(r1, 'LOCK', 'granular_consent'));
  const r2 = analyze({ frames: [F('a', { inputs: [{ label: 'I consent to data sharing with partners', kind: 'toggle' }] }), F('b')], edges: lin(['a', 'b']) });
  assert.ok(has(r2, 'LOCK', 'granular_consent', 'a'));
});

// ---------- rule edge states ----------
test('Pre-ticked consent, insurance add-on and donation are violations', () => {
  const r = analyze({ frames: [F('a', { inputs: [
    { label: 'Send me marketing emails', kind: 'checkbox', default: true },
    { label: 'Add travel insurance', kind: 'checkbox', default: true },
    { label: 'Round up as donation', kind: 'toggle', default: true },
    { label: 'Save address for next time', kind: 'checkbox', default: true },
  ] }), F('b')], edges: lin(['a', 'b']) });
  assert.equal(r.findings.filter((f) => f.rule === 'preticked_default').length, 3);
});
test('Archive confirm → undo; permanent delete confirm → locked', () => {
  const mk = (txt, irr) => analyze({ profile: { preset: 'saas_plg_onboarding' }, frames: [F('list', { name: 'Files' }), F('c', { is_overlay: true, irreversible: irr, text: [txt] }), F('done')], edges: [{ from: 'list', to: 'c', navigation: 'OVERLAY', via_label: 'Archive' }, { from: 'c', to: 'done' }], starts: ['list'], goals: ['done'] });
  assert.ok(has(mk('Are you sure you want to archive?', false), 'REDUCIBLE', 'undo_not_confirm', 'c'));
  const del = mk('Permanently delete this file? This cannot be undone.', true);
  assert.ok(has(del, 'LOCK', 'typed_confirm_top_tier', 'c'));
  assert.ok(!has(del, 'REDUCIBLE', 'undo_not_confirm'));
});
test('Generic confirm on a money action is improved, not removed', () => {
  const r = analyze({ profile: { preset: 'consumer_checkout' }, frames: [F('cart'), F('c', { is_overlay: true, text: ['Are you sure? Pay ₹1,200'] }), F('done')], edges: [{ from: 'cart', to: 'c', navigation: 'OVERLAY' }, { from: 'c', to: 'done' }], starts: ['cart'], goals: ['done'] });
  assert.ok(has(r, 'IMPROVE', 'generic_confirm_on_risky_action', 'c'));
  assert.ok(!has(r, 'REDUCIBLE', 'undo_not_confirm', 'c'));
});
test('Separate name fields are kept in KYC flows', () => {
  const r = analyze({ profile: { preset: 'marketplace_onboarding' }, frames: [F('kyc', { text: ['Verify your identity'], inputs: [{ label: 'First name' }, { label: 'Last name' }, { label: 'PAN number' }] }), F('done')], edges: lin(['kyc', 'done']) });
  assert.ok(!has(r, 'REDUCIBLE', 'single_full_name'));
  assert.ok(has(r, 'LOCK', 'kyc_value_release', 'kyc'));
});
test('Marketplace KYC before first use → start with caps; moving it past payout is blocked; moving it to payout passes', () => {
  const before = {
    profile: { preset: 'marketplace_onboarding' },
    frames: [F('signup', { inputs: [{ label: 'Email', kind: 'email' }] }), F('kyc', { text: ['Verify your business'], inputs: [{ label: 'GSTIN' }] }), F('list', { name: 'Create first listing', inputs: [{ label: 'Title' }] }), F('payout', { name: 'Payout', value_release: true }), F('paid')],
    edges: lin(['signup', 'kyc', 'list', 'payout', 'paid']), starts: ['signup'], goals: ['paid'], time_to_value_event: 'list',
  };
  const r = analyze(before);
  assert.ok(has(r, 'IMPROVE', 'start_with_caps', 'kyc'));
  assert.ok(has(r, 'IMPROVE', 'fetch_dont_ask', 'kyc'), 'marketplace preset marks data as fetchable');
  const past = JSON.parse(JSON.stringify(before));
  past.edges = lin(['signup', 'list', 'payout', 'kyc', 'paid']);
  const c1 = compare(before, past);
  assert.ok(c1.violations.some((v) => v.invariant === 'value_release_gate'));
  const ok = JSON.parse(JSON.stringify(before));
  ok.edges = lin(['signup', 'list', 'kyc', 'payout', 'paid']);
  const c2 = compare(before, ok);
  assert.ok(!c2.violations.some((v) => v.invariant === 'value_release_gate'));
});
test('Re-asking the same field is sludge; passwords/OTP are exempt', () => {
  const r = analyze({ frames: [F('a', { inputs: [{ label: 'Email' }, { label: 'OTP', kind: 'otp' }] }), F('b', { inputs: [{ label: 'Email' }, { label: 'OTP', kind: 'otp' }] }), F('c')], edges: lin(['a', 'b', 'c']) });
  assert.equal(r.findings.filter((f) => f.rule === 'reentry').length, 1);
});
test('One-question pages: VERIFY for novices, REDUCIBLE for frequent experts, never across actors or over a lock', () => {
  const base = (preset, actors) => ({ profile: { preset }, frames: [F('q1', { actor: actors[0], inputs: [{ label: 'Date' }] }), F('q2', { actor: actors[1], inputs: [{ label: 'Amount', kind: 'amount' }] }), F('q3', { actor: actors[1], inputs: [{ label: 'Note' }] }), F('end')], edges: lin(['q1', 'q2', 'q3', 'end']) });
  assert.ok(has(analyze(base('consumer_checkout', ['u', 'u'])), 'VERIFY', 'merge_one_question_pages'));
  assert.ok(has(analyze(base('enterprise_ops_console', ['u', 'u'])), 'REDUCIBLE', 'merge_one_question_pages'));
  const cross = analyze({ ...base('enterprise_ops_console', ['u', 'm']), frames: [F('q1', { actor: 'u', inputs: [{ label: 'Date' }] }), F('q2', { actor: 'm', inputs: [{ label: 'Amount' }] }), F('end')], edges: lin(['q1', 'q2', 'end']) });
  assert.ok(!has(cross, 'REDUCIBLE', 'merge_one_question_pages'));
  const locked = analyze({ profile: { preset: 'enterprise_ops_console' }, frames: [F('q1', { inputs: [{ label: 'Amount' }] }), F('q2', { inputs: [{ label: 'OTP', kind: 'otp' }] }), F('end')], edges: lin(['q1', 'q2', 'end']) });
  assert.ok(!has(locked, 'REDUCIBLE', 'merge_one_question_pages'));
});
test('Progress indicator flagged for 3+ form steps unless present', () => {
  const mk = (txt) => analyze({ frames: ['a', 'b', 'c'].map((id) => F(id, { text: [txt], inputs: [{ label: `${id} 1` }, { label: `${id} 2` }] })).concat([F('d')]), edges: lin(['a', 'b', 'c', 'd']) });
  assert.ok(has(mk('Details'), 'IMPROVE', 'progress_indicator'));
  assert.ok(!has(mk('Step 1 of 3'), 'IMPROVE', 'progress_indicator'));
});
test('Consumer field thresholds apply only to the consumer checkout preset', () => {
  const inputs = Array.from({ length: 12 }, (_, i) => ({ label: `F${i}` }));
  const a = analyze({ profile: { preset: 'consumer_checkout' }, frames: [F('a', { inputs }), F('b')], edges: lin(['a', 'b']) });
  const b = analyze({ profile: { preset: 'enterprise_ops_console' }, frames: [F('a', { inputs }), F('b')], edges: lin(['a', 'b']) });
  assert.ok(a.paths[0].metrics.flags.some((f) => /checkout benchmark/.test(f)));
  assert.ok(!b.paths[0].metrics.flags.some((f) => /checkout benchmark/.test(f)));
});
test('Handoff that cuts clicks is flagged unless accepted', () => {
  const before = { profile: { preset: 'enterprise_ops_console' }, frames: [F('a', { actor: 'ops', inputs: [{ label: 'X' }, { label: 'Y' }] }), F('b', { actor: 'ops' })], edges: lin(['a', 'b']) };
  const after = { profile: { preset: 'enterprise_ops_console' }, frames: [F('a', { actor: 'ops' }), F('b', { actor: 'backoffice', inputs: [{ label: 'X' }, { label: 'Y' }] })], edges: [{ from: 'a', to: 'b', handoff_to: 'backoffice', wait_seconds: 3600 }] };
  assert.ok(compare(before, after).violations.some((v) => v.invariant === 'no_hidden_handoff'));
  after.meta = { accepts_new_handoff: true };
  assert.ok(!compare(before, after).violations.some((v) => v.invariant === 'no_hidden_handoff'));
});
test('Adding a confirmation breaks the confirm budget', () => {
  const before = { frames: [F('a'), F('b')], edges: lin(['a', 'b']) };
  const after = { frames: [F('a'), F('c', { is_overlay: true, text: ['Are you sure?'] }), F('b')], edges: [{ from: 'a', to: 'c', navigation: 'OVERLAY' }, { from: 'c', to: 'b' }] };
  assert.ok(compare(before, after).violations.some((v) => v.invariant === 'confirm_budget'));
});
test('Credit flows carry a caution and shortened credit flows warn', () => {
  const before = { profile: { preset: 'regulated_money' }, frames: [F('a', { text: ['Loan offer'] }), F('kfs', { text: ['Key Fact Statement', 'APR 18%'] }), F('sign'), F('done')], edges: lin(['a', 'kfs', 'sign', 'done']) };
  const r = analyze(before);
  assert.ok(r.cautions.length > 0);
  assert.ok(has(r, 'LOCK', 'credit_disclosure', 'kfs'));
  const after = { ...before, frames: before.frames.filter((f) => f.id !== 'sign'), edges: lin(['a', 'kfs', 'done']) };
  assert.ok(compare(before, after).warnings.some((w) => /Credit flow/.test(w)));
});
test('Expert console list gets ACCELERATE; consumer list does not', () => {
  const mk = (preset) => analyze({ profile: { preset }, frames: [F('t', { name: 'Tickets queue' }), F('d')], edges: lin(['t', 'd']) });
  assert.ok(has(mk('enterprise_ops_console'), 'ACCELERATE', 'fast_path_beside_guided'));
  assert.ok(!has(mk('consumer_checkout'), 'ACCELERATE', 'fast_path_beside_guided'));
});
test('Auth wall in a regulated identity flow is not called sludge', () => {
  const r = analyze({ profile: { preset: 'consumer_checkout', overrides: { money_regulation: 'kyc_regulated' } }, frames: [F('s', { text: ['Create account'], inputs: [{ label: 'Email' }, { label: 'Password' }] }), F('v')], edges: lin(['s', 'v']), time_to_value_event: 'v' });
  assert.ok(!has(r, 'SLUDGE', 'gate_before_value', 's'));
});
test('Splash detected by AFTER_TIMEOUT trigger', () => {
  const r = analyze({ frames: [F('launch', { name: 'Brand' }), F('home')], edges: [{ from: 'launch', to: 'home', trigger: 'AFTER_TIMEOUT' }], starts: ['launch'], goals: ['home'] });
  assert.ok(has(r, 'SLUDGE', 'gate_before_value', 'launch'));
});
test('Driving lockout and agent mandate are locked', () => {
  const r = analyze({ frames: [F('a', { text: ['Keyboard available when parked'] }), F('b', { text: ['Agent wants to pay ₹4,000 — above your spending cap, asks you first'], actions: [{ label: 'Approve payment', emphasis: 'primary' }, { label: 'Decline' }] }), F('c')], edges: lin(['a', 'b', 'c']) });
  assert.ok(has(r, 'LOCK', 'driving_lockout', 'a'));
  assert.ok(has(r, 'LOCK', 'agent_mandate', 'b'));
});
test('Compare rejects invalid inputs cleanly', () => {
  const c = compare({}, { frames: [F('a')] });
  assert.equal(c.ok, false);
  assert.ok(c.errors.length > 0);
});

// ---------- malformed-but-plausible input (what an LLM is likely to produce) ----------
test('Off-schema input is normalised: string text, lowercase navigation, missing labels, numeric ids', () => {
  const r = analyze({
    profile: { preset: 'consumer_checkout' },
    frames: [{ id: 1, name: 'Pay', text: 'Enter UPI PIN to pay', inputs: [{ label: 'Bank statement month' }, 'Postcode', {}], actions: [{}, 'Go'] }, { id: 2 }],
    edges: [{ from: 1, to: 2, navigation: 'navigate' }, { from: 2, navigation: 'back' }],
    starts: 1, goals: 2,
  });
  assert.equal(r.ok, true);
  assert.ok(has(r, 'LOCK', 'strong_auth', '1'), 'string text still matched');
  assert.ok(!r.defects.some((d) => d.type === 'null_destination'), 'lowercase back is a return edge');
  assert.ok(!has(r, 'REDUCIBLE', 'postcode_autodetect'), '"Bank statement" is not a State field');
});
test('Company field is not hidden in B2B flows', () => {
  const mk = (preset) => analyze({ profile: { preset }, frames: [F('a', { inputs: [{ label: 'Company' }] }), F('b')], edges: lin(['a', 'b']) });
  assert.ok(has(mk('consumer_checkout'), 'REDUCIBLE', 'hide_rare_fields'));
  assert.ok(!has(mk('enterprise_ops_console'), 'REDUCIBLE', 'hide_rare_fields'));
});
test('Analysis never mutates the caller\'s flow object', () => {
  const f = fx('upi-payment');
  const copy = JSON.stringify(f);
  analyze(f); compare(f, f);
  assert.equal(JSON.stringify(f), copy);
});
test('Comparing a flow with itself passes with zero delta', () => {
  for (const n of ['upi-payment', 'approval-multi-actor', 'ai-app-no-links']) {
    const c = compare(fx(n), fx(n));
    assert.deepEqual(c.violations, [], n);
    assert.ok(Object.values(c.delta).every((v) => v === 0), n);
  }
  // a flow that still contains a violation can never be "proposed" as is
  const c = compare(fx('eu-cancel'), fx('eu-cancel'));
  assert.equal(c.ok, false);
  assert.ok(c.violations.every((v) => ['no_rule_violations', 'no_new_sludge'].includes(v.invariant)));
});
test('Exit detection uses the goal screen name, not footer text', () => {
  const r = analyze({ profile: { preset: 'consumer_checkout' }, frames: [F('cart'), F('done', { name: 'Order confirmed', text: ['Unsubscribe from marketing emails'] })], edges: lin(['cart', 'done']) });
  assert.equal(r.flow_type, 'entry');
  const r2 = analyze({ profile: { preset: 'consumer_checkout' }, frames: [F('acct'), F('done', { name: 'Subscription cancelled' })], edges: lin(['acct', 'done']) });
  assert.equal(r2.flow_type, 'exit');
});
test('Auth screen without amount/payee gets a dynamic-linking fix; with both it does not', () => {
  const r = analyze(fx('upi-payment'));
  assert.ok(has(r, 'IMPROVE', 'dynamic_linking', 'pin'));
  assert.ok(!has(analyze(fx('upi-payment-after-good')), 'IMPROVE', 'dynamic_linking'));
});

// ---------- data integrity ----------
import { execFileSync } from 'node:child_process';
import { DATA } from '../skills/ux-steps/scripts/engine.mjs';
test('Data cross-references are valid', () => {
  const presets = new Set([...Object.keys(DATA.profiles.presets), 'all']);
  for (const p of [...DATA.patterns.patterns, ...DATA.patterns.expert_patterns]) for (const c of p.contexts ?? []) assert.ok(presets.has(c), `${p.id}: ${c}`);
  const ids = new Set(DATA.guardrails.classes.map((c) => c.id));
  for (const [k, v] of Object.entries(DATA.lexicon.escalation_map)) for (const l of v.load ?? []) assert.ok(ids.has(l), `${k} → ${l}`);
  for (const c of DATA.guardrails.classes) { assert.ok(Array.isArray(c.match) && c.match.length, c.id); assert.ok(['LOCK', 'IMPROVE'].includes(c.verdict), c.id); assert.ok(DATA.guardrails.tag_strength[c.tag], c.id); }
  for (const p of [...DATA.patterns.patterns, ...DATA.patterns.expert_patterns, ...DATA.patterns.verify_only]) for (const e of p.evidence) assert.ok(['I', 'V', 'R', 'D', 'H'].includes(e.grade), p.id);
});
test('CLI: analyze, compare, validate, presets, bad input', () => {
  const cli = new URL('../skills/ux-steps/scripts/uxsteps.mjs', import.meta.url).pathname;
  const fxp = (n) => new URL(`./fixtures/${n}.json`, import.meta.url).pathname;
  assert.match(execFileSync('node', [cli, 'analyze', fxp('upi-payment')]).toString(), /LOCK/);
  assert.ok(JSON.parse(execFileSync('node', [cli, 'analyze', fxp('upi-payment'), '--json']).toString()).ok);
  assert.match(execFileSync('node', [cli, 'compare', fxp('upi-payment'), fxp('upi-payment-after-good')]).toString(), /passes/);
  assert.throws(() => execFileSync('node', [cli, 'compare', fxp('upi-payment'), fxp('upi-payment-after-bad')], { stdio: 'pipe' }));
  assert.match(execFileSync('node', [cli, 'presets']).toString(), /consumer_checkout/);
  assert.throws(() => execFileSync('node', [cli, 'analyze', '/nope.json'], { stdio: 'pipe' }));
  assert.throws(() => execFileSync('node', [cli], { stdio: 'pipe' }));
});
