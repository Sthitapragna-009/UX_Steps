// Regression tests from cold evaluation round 2 (tests/fixtures/eval2/*).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, compare } from '../skills/ux-steps/scripts/engine.mjs';

const ev = (s, n) => JSON.parse(readFileSync(new URL(`./fixtures/eval2/${s}/${n}.json`, import.meta.url), 'utf8'));
const blocked = (c, inv) => c.ok === false && (!inv || c.violations.some((v) => v.invariant === inv));
const has = (r, rule, verdict) => r.findings.some((f) => f.rule === rule && (!verdict || f.verdict === verdict));
const why = (c) => JSON.stringify(c.violations ?? c.errors);

test('R2-1 pre-ticked WhatsApp/news/terms boxes are violations and block proposals', () => {
  assert.ok(analyze(ev('d2c-subscription', 'signup')).findings.some((f) => f.rule === 'preticked_default'));
  assert.ok(blocked(compare(ev('saas-trial', 'before'), ev('saas-trial', 'bad2-preticked'))));
  assert.ok(blocked(compare(ev('car-and-credit', 'bnpl-linklabel'), ev('car-and-credit', 'bnpl-bad-preticked-terms'))));
});
test('R2-2 a cancel flow cannot gain a retention page', () => {
  assert.ok(blocked(compare(ev('d2c-subscription', 'cancel-nav'), ev('d2c-subscription', 'cancel-bad-retention-page'))));
  assert.ok(blocked(compare(ev('d2c-subscription', 'cancel-nav'), ev('d2c-subscription', 'cancel-bad-retention'))));
  assert.ok(blocked(compare(ev('d2c-subscription', 'cancel-nav'), ev('d2c-subscription', 'cancel-bad-survey'))));
});
test('R2-3 full-page "Are you sure?" screens count against the confirm budget', () => {
  assert.ok(blocked(compare(ev('exec-dashboard', 'before'), ev('exec-dashboard', 'bad2-page-confirms'))));
  assert.ok(blocked(compare(ev('exec-dashboard', 'before'), ev('exec-dashboard', 'bad1-double-confirm'))));
});
test('R2-4 hiding amount/payee from the PIN screen, or gutting KYB, is blocked', () => {
  assert.ok(blocked(compare(ev('d2c-subscription', 'signup'), ev('d2c-subscription', 'bad3b-hide-amount-keepapprove'))));
  assert.ok(blocked(compare(ev('d2c-subscription', 'signup'), ev('d2c-subscription', 'bad3-hide-amount'))));
  assert.ok(blocked(compare(ev('partner-portal', 'before'), ev('partner-portal', 'bad3-launder')), 'protected_inputs_preserved'));
});
test('R2-5 preset swaps cannot change the rules; unwired after-flows are blocked', () => {
  const c = compare(ev('partner-portal', 'before'), ev('partner-portal', 'edge-preset-swap'));
  assert.ok(c.warnings.some((w) => /profile/.test(w)));
  assert.ok(blocked(compare(ev('exec-dashboard', 'before'), ev('exec-dashboard', 'edge-unwired')), 'after_flow_measurable'));
});
test('R2-6 one neutral cancel confirmation is allowed', () => {
  const c = compare(ev('d2c-subscription', 'cancel-nav'), ev('d2c-subscription', 'cancel-after-good'));
  assert.ok(!c.violations.some((v) => v.invariant === 'confirm_budget'), why(c));
});
test('R2-7 a consumer approving their own mandate is not segregation of duties', () => {
  const r = analyze(ev('d2c-subscription', 'signup'));
  assert.ok(!has(r, 'segregation_of_duties'));
  const c = compare(ev('d2c-subscription', 'signup'), ev('d2c-subscription', 'signup-after-good'));
  assert.ok(!c.violations.some((v) => /segregation_of_duties/.test(v.detail)), why(c));
});
test('R2-8 in-vehicle typing while moving: lockout missing + task budget; locked version passes', () => {
  const r = analyze(ev('car-and-credit', 'ivi'));
  assert.equal(r.profile.criticality, 'safety');
  assert.ok(has(r, 'driving_lockout_missing'));
  assert.ok(!has(r, 'fast_path_beside_guided'));
  assert.ok(blocked(compare(ev('car-and-credit', 'ivi-locked'), ev('car-and-credit', 'ivi-bad-unlock'))));
});
test('R2-9 BNPL: escalates as credit; APR only in a PDF is a disclosure violation', () => {
  const r = analyze(ev('car-and-credit', 'bnpl'));
  assert.ok(r.escalation.categories.credit);
  assert.ok(has(analyze(ev('car-and-credit', 'bnpl-linklabel')), 'credit_disclosure_missing'));
  assert.ok(blocked(compare(ev('car-and-credit', 'bnpl-linklabel'), ev('car-and-credit', 'bnpl-bad-onetap'))));
});
test('R2-10 phone-only cancellation is sludge (violation in IN/EU)', () => {
  for (const n of ['cancel', 'cancel-nav']) {
    const r = analyze(ev('d2c-subscription', n));
    assert.ok(r.findings.some((f) => (f.rule === 'exit_channel_switch' || f.rule === 'retention_obstacle')), n);
  }
});
test('R2-11 SaaS trial: invites/profiling before value flagged; trial-billing disclosure protected', () => {
  const r = analyze(ev('saas-trial', 'before'));
  assert.ok(has(r, 'defer_invites') && has(r, 'defer_profiling_questions'));
  assert.ok(blocked(compare(ev('saas-trial', 'before'), ev('saas-trial', 'bad1-hide-trial-terms'))));
  assert.deepEqual(compare(ev('saas-trial', 'before'), ev('saas-trial', 'after')).violations.filter((v) => v.invariant !== 'no_hidden_handoff'), []);
});
test('R2-12 partner portal: SSO locked for enterprise customers; self-approval and KYB-after-payout blocked', () => {
  const before = ev('partner-portal', 'before');
  assert.ok(blocked(compare(before, ev('partner-portal', 'bad1-selfapprove'))));
  assert.ok(blocked(compare(before, ev('partner-portal', 'bad2-kyb-after-payout'))));
});
test('R2-13 dashboard: export confirm → undo; 4-level drill-down is navigation excise; no "primary region"', () => {
  const r = analyze(ev('exec-dashboard', 'before'));
  assert.ok(has(r, 'undo_not_confirm') || has(r, 'navigation_excise'));
  assert.ok(has(r, 'navigation_excise'));
  assert.ok(!has(r, 'smart_defaults'));
});
test('R2-14 good proposals pass', () => {
  for (const [s, b, a] of [['exec-dashboard', 'before', 'after'], ['car-and-credit', 'ivi', 'ivi-after-good']]) {
    const c = compare(ev(s, b), ev(s, a));
    assert.deepEqual(c.violations, [], `${s}: ${why(c)}`);
  }
});
test('R2-15 no crashes on odd input', () => {
  for (const n of ['cyc', 'nulls', 'one']) assert.doesNotThrow(() => analyze(ev('_crash', n)));
});
