---
name: ux-steps
description: Measure and cut unnecessary steps in app and web flows (taps, screens, fields, decisions, handoffs) without removing friction that protects people. Use when auditing or redesigning a flow, an AI-generated app, a Figma prototype, onboarding, checkout, sign-up, cancel, approval, admin, dashboard or support-console journey; when asked to "reduce steps", "simplify this flow", "remove friction" or "why does this take so long"; or when proposing a before/after flow. Works across B2C, D2C, C2C, C2B, B2B, B2B2B, B2B2C, SaaS, marketplaces and platforms, and adapts to context. Never strips authentication, payee checks, KYC before payout, consent, approvals or safety locks.
---

# UX Steps

UX Steps prices every step in a flow, sorts it into a verdict and proposes a shorter flow. The proposal must pass safety invariants before it is shown. A deterministic engine does the counting. You do the judgement and the explanation, inside guard-rails you cannot override.

**Core stance:** reduce effort, not taps. A step is worth keeping when it protects the user, a third party or the law. It also stays when it builds the trust needed to act. Everything else is excise (Cooper). The excise should go, be automated, or move behind progressive disclosure.

## The seven verdicts

| Verdict | Meaning | You may |
|---|---|---|
| 🔒 LOCK | Protected step (law, standard, safety, segregation of duties, value-release gate) | Only apply its listed *safe reductions*. Never remove, merge across actors, or move past value release |
| 🛠 IMPROVE | Protection needed, but weakly built | Keep the protection, make it stronger and cheaper |
| 🧹 SLUDGE | Friction that serves the business against the user, or a gate with no value | Remove, or make optional and one-tap skippable |
| ✂️ REDUCIBLE | A proven pattern removes effort here | Propose the pattern, with its evidence grade |
| ⚡ ACCELERATE | Frequent or expert use | Add a fast path *beside* the guided path |
| 🔍 VERIFY | Depends on users or strategy | Present it as "check with research", never auto-apply |
| ✓ OK | Nothing to change | — |

[REG] locks are never dismissable. [STD]/[RES] locks can be dismissed only by naming an equal-or-stronger replacement. Tags follow [Critical_UX](https://github.com/Sthitapragna-009/Critical_UX).

## Procedure

Follow these steps in order. Skip a step only where it says so.

### 1. Establish context

Pick a **preset** from the table and note any overrides (full list: `references/profiles.md`).

| Touchpoint / model | Preset |
|---|---|
| Consumer app, website, checkout, sign-up (B2C, D2C) | `consumer_checkout` |
| Payments, payouts, transfers, lending, wallets | `regulated_money` (+ `regions`) |
| Seller/merchant/partner onboarding, KYC/KYB, payouts (marketplace, C2C, B2B2C, platform) | `marketplace_onboarding` |
| Dashboards, admin panels, internal tools, ops, support consoles, employee tools, partner portals in daily use (B2B, B2B2B) | `enterprise_ops_console` |
| Partner or merchant *onboarding* (KYB, first payout) | `marketplace_onboarding` |
| In-car screens, anything used while driving | `in_vehicle` |
| SaaS trial or product-led onboarding | `saas_plg_onboarding` |
| Public service, clinical, safety-critical | `civic_public_service` / `clinical_safety` (not calibrated yet: say so) |

Also settle:
- **Goal frame(s):** where the task is complete.
- **Time-to-value event:** the first moment the user gets value.
- **Value-release frames:** set `value_release: "money"` where money leaves (payment, payout, settlement, refund sent), and `"publication"` where content goes live (a listing is published). Use the right kind. KYC gates *money*, so a C2C seller can publish before KYC but cannot be paid before it.
- **Actors:** who does each screen.
- **Regions:** for regulated flows.
- **Usage:** for frequent tools, `occurrences_per_user_per_day` and `users`, so the engine can compute annual cost.

Infer what you can. Ask the person **at most two questions**, and only when the answer changes the verdicts. Example: "Is this the merchant's onboarding or the shopper's checkout?" A blank dimension takes its protective default, so a wrong guess fails safe.

### 2. Build the flow file

Convert whatever the person gave you into the flow format (`schema/flow.schema.json`). Worked examples are in `references/flow-format.md`.
- **Figma prototype.** Run `references/figma-extract.js` through the Figma MCP `use_figma` tool (load the `figma-use` skill first). It reads `reactions` and `flowStartingPoints`. Set `source: "figma_reactions"`.
- **Screenshots, frames without links, or an AI-generated app.** List the frames in the user's task order and infer the links from button labels. Set `source: "inferred_vision"`.
- **Code.** Read the routes (React Router, Next.js `app/`, Expo Router) and the links between them. Set `source: "code_routes"`.
- **Description only.** Set `source: "manual"`, and say the numbers are estimates.

For each screen, record:
- the visible text that carries meaning: headings, amounts, warnings, legal copy;
- inputs, with their `kind`, plus `optional`, `autofill`, `prefilled` and `default`;
- actions, with their `emphasis`;
- `actor`;
- `is_overlay`;
- `irreversible`;
- `value_release`.

The lexicon is English. **For a UI in another language, add English translations:**
- meaningful copy goes in `text`;
- input and action labels get `label_en`;
- screen names get `name_en`.

Without these the locks and field rules will not fire. The engine warns when labels have no English.

Also mark:
- `ai_prefilled: true` on fields filled by AI or OCR;
- `system` on screens in a separate tool, which is how swivel-chair work is detected;
- `repeat: N` on a screen that is filled N times in one task (adding 300 vehicles one by one). Don't model it as a self-loop;
- `off_channel: true` on steps that happen outside the product (phone call, email, store visit, chat with an agent), and `kind: "voice"` for spoken input;
- for exit flows, `task.entry_reference_steps` = the screens plus overlays of the matching sign-up path.

### 3. Run the engine

```bash
node <skill-dir>/scripts/uxsteps.mjs analyze flow.json          # markdown report
node <skill-dir>/scripts/uxsteps.mjs analyze flow.json --json   # full result
```

The engine needs Node 18+ and has no dependencies. If you cannot run code, follow `references/manual-method.md`, and tell the person the numbers were worked out by hand.

Read the whole result:
- `warnings`
- `escalation.notes`
- `defects`
- `paths[].metrics`
- `findings`
- `cautions`

If the engine **raised criticality** (escalation), the flow touches money, identity, health, credit, safety or approvals. Say so, even if the person called it simple.

### 4. Add judgement the engine cannot see

The engine matches text and structure. Review each screen through the lenses in `references/holistic-lenses.md`:
- **Excise type:** cognitive, memory, visual or physical.
- **Slips vs mistakes:** constraints and defaults prevent slips. Clearer models prevent mistakes.
- **Product posture:** sovereign, transient or daemonic.
- **States:** empty, loading, error and success states, plus feedback.
- **Peak and end:** whether the flow builds to a payoff.
- **Trust:** whether the user has enough assurance to act (HFI PET).
- **ISO 9241-110 dialogue principles.**

Tag anything you add as `[judgement]`. Never downgrade an engine LOCK. If you think a LOCK is a false positive, say why, and leave it for the person to decide.

### 5. Propose the shorter flow

Write `after.json`:
- Apply moves from `references/patterns.md`.
- On every merged screen, set `merged_from: [...]`.
- Keep every LOCK class, at or before its value-release point.
- Prefer **relocation and substitution** to deletion. Examples: review merged into the auth screen, a passkey instead of OTP typing, KYC fetched instead of typed, KYC deferred up to payout but not past it.

Then check the proposal:

```bash
node <skill-dir>/scripts/uxsteps.mjs compare before.json after.json
```

The check blocks a proposal that does any of these:
- drops a protected step for any actor;
- moves a protected step past its release point, or leaves any route to release without it;
- merges steps across actors;
- adds a confirmation;
- adds a handoff;
- still contains a rule violation (a pre-ticked add-on, self-approval, cancel-parity breach or unreviewed AI content).

**Substitutions and dismissals.**
- A protected field may be fetched (`prefilled: true`), moved, or replaced. When you replace it, declare `meta.replacements` (for example `{"OTP": "passkey"}`).
- A non-REG lock can be dismissed only through `meta.dismissed_locks` (`rule`, `replacement`, `reason`). REG locks cannot be dismissed.
- The after-flow is always judged with the before-flow's profile.
- It must stay wired and keep its goals.
- It may not contain any retention, channel-switch or pre-ticked sludge.
- On an exit flow, one neutral confirmation is allowed.

If a new handoff is deliberate (for example, the seller does KYC later while the buyer isn't blocked), set `meta.accepts_new_handoff: true` with a `meta.handoff_note`, and explain it in the report.

**If the check fails, fix the proposal and run it again.** Never show a proposal that fails, and never weaken an invariant to make one pass. If no passing version exists, say what blocks it.

### 6. Report

Use `references/output-template.md`. In this order:
1. A one-line verdict: effort before → after, and what stayed protected.
2. Path metrics (screens, fields, effort, handoffs, elapsed time, annual cost).
3. Defects.
4. Findings by verdict, each with its evidence grade.
5. The before/after proposal and its delta.
6. Two metrics to watch after launch: one for efficiency, one for harm. Measure after the learning period.

Evidence grades are I (independent), V (vendor-reported, directional only), R (regulation), D (design-system convention) and H (hypothesis). Never present a V number as a benchmark, and state business impact only qualitatively.

### 7. Apply in Figma (only on explicit approval)

Change the design only after the person approves the proposal. Use the Figma MCP (`figma-use` skill):
- Duplicate the page as `<page> – UX Steps after`.
- Make every change on the duplicate.
- Rewire reactions with `setReactionsAsync`.

Never edit the original page. The duplicate keeps the before/after comparison and makes rollback possible.

## Rules that never bend

- Every step in a protected class stays: authentication, payee checks, review of irreversible money movement, cooling periods, KYC/KYB before value release, credit disclosure, consent, segregation of duties, audit fields, re-auth, AI-agent mandates, approval of AI-written content, clinical checks and driving lockouts. Autofill, biometrics and merging make these cheaper without removing them.
- **Collapse steps within one actor, never across actors.** Self-approval is always a violation.
- **Friction gates value release, not entry.** A check may move later, be fetched, be tiered, or start with caps. It may never move past the payout, settlement or publish step.
- **Exit is never harder than entry.** Retention offers and confirmshaming are sludge. One neutral confirmation for cancelling is fine, and EU Art 11a requires one.
- **Never pre-select** consent, marketing, paid add-ons, insurance or donations.
- **Reductions in credit or upsell flows are suspicious.** Check that repayment and exit got at least as easy.
- **Experts get accelerators beside the guided path.** Don't remove guidance that learners and occasional users need.
- **A click saved is not a win if it adds a handoff or a wait.** The compare check blocks it.

## When the skill itself can go wrong

| Situation | What to do |
|---|---|
| No prototype links (common in AI-generated files) | The engine says the screens are unwired and estimates the path in the order given. Wire it, or infer edges, before claiming path numbers |
| Conditional or variable-driven branches | The engine warns and reports `worst_case` next to the cheapest route. Give the range, and model the risky branch explicitly |
| No goal declared | The engine guesses and warns. Declare goals |
| Non-English UI | Add English to `text`, plus `label_en` and `name_en`. Locks and field rules match English |
| A step only works because of copy ("filled from your photos") | The engine reads copy too. Still set `ai_prefilled` on the fields so the review rule is certain |
| A screen shows an approval but has no buttons drawn | The engine still locks it as the checker's step and asks for Approve/Reject actions |
| A LOCK looks like a false positive (e.g., "PIN code" as postcode is already excluded; others may slip through) | Explain why. Let the person dismiss it only if its tag allows |
| Profile unclear | The engine uses protective defaults and lists them in `profile.defaulted`. Mention which defaults shaped the result |
| Vendor-only evidence | Present it as directional, never as a benchmark |
| Civic or clinical flows | The presets are not calibrated yet. Lean protective and recommend expert review |

## Files

- `scripts/engine.mjs`: graph, KLM cost, escalation, classifier, invariants. `scripts/uxsteps.mjs`: the CLI.
- `data/*.json`: profiles, patterns, guard-rails, lexicon, KLM operators, failure modes, business models, heuristics map.
- `schema/flow.schema.json`: the input format.
- `references/`: profiles, flow format, Figma extraction, patterns, holistic lenses, output template, manual method.
