// Regression tests from the cold evaluation (tests/fixtures/eval/*). Each test names the defect it guards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyze, compare } from '../skills/ux-steps/scripts/engine.mjs';

const ev = (s, n) => JSON.parse(readFileSync(new URL(`./fixtures/eval/${s}/${n}.json`, import.meta.url), 'utf8'));
const blocked = (c, inv) => c.ok === false && (!inv || c.violations.some((v) => v.invariant === inv));
const has = (r, verdict, rule, frame) => r.findings.some((f) => f.verdict === verdict && f.rule === rule && (frame === undefined || f.frame === frame));

test('#1 support-refund: deleting the supervisor approval or moving it after payout is blocked; the good proposal passes', () => {
  const before = ev('support-refund', 'before');
  assert.ok(blocked(compare(before, ev('support-refund', 'after-bad-A-no-approval')), 'protected_class_preserved'));
  assert.ok(blocked(compare(before, ev('support-refund', 'after-bad-D-approval-after-payout'))));
  assert.ok(blocked(compare(before, ev('support-refund', 'after-bad-B-crossactor-merge'))));
  assert.ok(blocked(compare(before, ev('support-refund', 'after-bad-C-relabel-actor'))));
  assert.ok(blocked(compare(before, ev('support-refund', 'after-bad-F-extra-confirm'))));
  const good = compare(before, ev('support-refund', 'after'));
  assert.deepEqual(good.violations, []);
});
test('#2 hindi-checkout: keeping or swapping a pre-ticked add-on is blocked', () => {
  const before = ev('hindi-checkout', 'before-english-first');
  assert.ok(blocked(compare(before, ev('hindi-checkout', 'after-bad-B-still-preticked')), 'no_rule_violations'));
  assert.ok(blocked(compare(before, ev('hindi-checkout', 'after-bad-C-swap-preticked-marketing')), 'no_rule_violations'));
});
test('#3 hindi-checkout: moving PIN text onto the order-placed screen is blocked; removing PIN is blocked', () => {
  const before = ev('hindi-checkout', 'before-english-first');
  assert.ok(blocked(compare(before, ev('hindi-checkout', 'after-bad-E-pin-text-on-done'))));
  assert.ok(blocked(compare(before, ev('hindi-checkout', 'after-bad-A-no-pin'))));
});
test('#4 clinic-booking: "patient" alone does not lock or escalate; renaming the screen is not blocked', () => {
  const r = analyze(ev('clinic-booking', 'before'));
  assert.ok(!has(r, 'LOCK', 'clinical_checks'));
  assert.notEqual(r.profile.criticality, 'safety');
  assert.deepEqual(compare(ev('clinic-booking', 'before'), ev('clinic-booking', 'after')).violations, []);
});
test('#5 c2c: a cookware "pan" is not a PAN card', () => {
  const r = analyze(ev('c2c-listing', 'before'));
  assert.ok(!r.findings.some((f) => f.frame === 'listing' && f.rule === 'kyc_value_release'));
  assert.ok(has(r, 'LOCK', 'kyc_value_release', 'kyc_pan'));
});
test('#6 non-English: Hindi-only labels produce a warning; label_en makes field rules fire', () => {
  const r = analyze(ev('hindi-checkout', 'before-hindi-only'));
  assert.ok(r.warnings.some((w) => /label_en|English/.test(w)));
  const f = ev('hindi-checkout', 'before');
  const pay = f.frames.find((x) => x.id === 'payment');
  pay.inputs[0].label_en = 'UPI ID';
  pay.inputs[1].label_en = 'Add travel insurance ₹49';
  f.frames.find((x) => x.id === 'address').inputs.forEach((i, k) => { i.label_en = ['Address line 1', 'Address line 2', 'PIN code', 'City', 'State'][k]; });
  const r2 = analyze(f);
  assert.ok(r2.findings.some((x) => x.rule === 'preticked_default'));
  assert.ok(has(r2, 'REDUCIBLE', 'postcode_autodetect', 'address'));
  assert.ok(has(r2, 'REDUCIBLE', 'upi_intent', 'payment'));
  assert.ok(!has(r2, 'LOCK', 'strong_auth', 'address'), 'पिन कोड / PIN code is a postcode');
});
test('#7 support-refund: "requested by agent" in the queue copy is not self-approval', () => {
  const r = analyze(ev('support-refund', 'before-combined-branches'));
  assert.ok(!r.findings.some((f) => f.rule === 'segregation_of_duties' && f.severity === 'violation'));
});
test('#8 c2c: sign-up OTP screens do not get the payment dynamic-linking rule', () => {
  const r = analyze(ev('c2c-listing', 'before'));
  assert.ok(!r.findings.some((f) => f.rule === 'dynamic_linking' && ['otp', 'kyc_aadhaar'].includes(f.frame)));
});
test('#9 c2c: KYC deferred to just before payout passes when publication and money release are typed', () => {
  const before = ev('c2c-listing', 'before');
  assert.ok(has(analyze(before), 'IMPROVE', 'start_with_caps'));
  assert.deepEqual(compare(before, ev('c2c-listing', 'after')).violations, []);
  assert.ok(blocked(compare(before, ev('c2c-listing', 'after-bad-A-kyc-after-payout')), 'value_release_gate'));
  assert.ok(blocked(compare(before, ev('c2c-listing', 'after-bad-D-kyc-merged-into-payout')), 'value_release_gate'));
});
test('#10 conditional branches: warning and worst-case route reported', () => {
  const r = analyze(ev('support-refund', 'before-combined-branches'));
  assert.ok(r.warnings.some((w) => /Conditional|worst/.test(w)) || r.paths.some((p) => p.worst_case));
});
test('#11 c2c: removing buyer receipt confirmation or the AI-draft review is blocked', () => {
  const before = ev('c2c-listing', 'before');
  assert.ok(blocked(compare(before, ev('c2c-listing', 'after-bad-B-no-buyer-confirm'))));
  assert.ok(blocked(compare(before, ev('c2c-listing', 'after-bad-C-ai-no-review')), 'no_rule_violations'));
});
test('#12 support-refund: re-typing the order ID shown on the ticket is swivel-chair sludge', () => {
  assert.ok(has(analyze(ev('support-refund', 'before')), 'SLUDGE', 'swivel_chair', 'orders'));
});
test('#13 enterprise console: no progress-indicator nag', () => {
  assert.ok(!analyze(ev('support-refund', 'before')).findings.some((f) => f.rule === 'progress_indicator'));
});
test('#14 confirm budget counts yes/no modals whatever their wording; string waits are numbers', () => {
  assert.ok(blocked(compare(ev('clinic-booking', 'before'), ev('clinic-booking', 'after-bad-C-add-confirm-other-wording')), 'confirm_budget'));
  const r = analyze({ frames: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b', wait_seconds: '30' }] });
  assert.equal(r.paths[0].metrics.waits_seconds, 30);
});
