# UX Steps — project brief

**Status:** Claude skill v0.1.0 built; 85 tests incl. two cold-evaluation rounds (13 Dec 2026); Figma plugin next
**Owner:** KSP (Sthitapragna-009)
**Sibling of:** [Critical_UX](https://github.com/Sthitapragna-009/Critical_UX) v0.3.0, [liqUI9](https://github.com/Sthitapragna-009/liqUI9)

## Problem

AI app generators build one screen per feature noun. The result is splash screens, carousels, sign-up walls before any value, every action on its own page, confirmation dialogs on reversible actions, and screens that are not linked to each other. NN/g's 2025 review of eight generators found "flat and interchangeable" output that was forced into templates. No existing tool works out the shortest path from the start of a flow to its goal or proposes merges. That includes Figma's agent, Check designs, flow-drawing plugins, Baymard UX-Ray and the user-testing platforms.

Simply cutting steps is dangerous. Some friction is required by law or protects people: SCA and RBI two-factor authentication, payee checks, cooling periods, KYC before payout, consent, maker-checker approval, clinical identifier checks and driving lockouts. UX Steps cuts the sludge and leaves those safeguards in place.

## What it is

UX Steps is a **Claude skill (built first)** and a **Figma plugin (built second)**. Both read the same `skills/ux-steps/data/*.json`. Together they:

1. **Measure** each flow as a graph and price every path in KLM seconds, fields, screens, handoffs, elapsed time and yearly time cost. They don't count taps against a "3-click rule".
2. **Classify** every step as LOCK, IMPROVE, SLUDGE, REDUCIBLE, ACCELERATE, VERIFY or OK.
3. **Flag and explain** each finding, with an evidence grade and source.
4. **Propose a redesign**: the before/after flow with cost deltas, checked against invariants before anything is shown.
5. **Rewrite frames in Figma** once the designer approves (plugin only). Changes go to a duplicate "after" page, so the original stays intact and can be restored.

## Scope

UX Steps covers every product type and business model: consumer apps, websites, mobile apps, onboarding, enterprise dashboards, admin panels, internal tools, partner and merchant portals, employee interfaces and support consoles. It works for B2B, B2B2B, B2C, D2C, B2B2C, C2C, C2B, SaaS, marketplaces and platform ecosystems, from startups to large enterprises.

It adapts through a **context profile**, defined in `skills/ux-steps/data/profiles.json`. The profile has 12 dimensions:

- business model
- actors
- usage frequency
- user expertise
- criticality
- money and regulation
- regions
- entity risk tier
- customer org size
- data availability
- data density
- device

It also records the time-to-value event. The profile chooses the thresholds, patterns, guard-rails and prioritisation lens. Designers pick a preset rather than filling in every dimension. Two safety rules apply:

- Any blank dimension defaults to its most protective value.
- If the text in a flow contains money, auth, identity, credit, health, safety or approval terms, the tool automatically raises the criticality level, whatever preset was chosen.

## Principles (from the research)

- **Price effort, not taps.** Porter found no link between number of clicks and task success. In Project Ernestine, a redesign that saved keystrokes made calls 1.3 s slower, costing about $2M a year.
- **Fields cost more than screens, but only in consumer checkout.** Baymard's 8 and 11.3 field figures come from e-commerce checkout, so they apply only in the `consumer_checkout` preset.
- **Experts get accelerators beside the guided path, not instead of it.**
- **Count multi-person flows per actor, and track handoffs and waits.** A change that cuts clicks but adds a handoff or a wait is flagged as a regression.
- **Friction should gate the release of value, not entry.** A protected check can be moved later, fetched from existing records, tiered by risk or capped, but never pushed past the payout, settlement or publish point.
- **Use the sludge test:** direction, beneficiary, asymmetry. Friction before the user regains control (cancel, withdraw consent, complain) is sludge.
- **Removing trivial confirmations is a safety measure.** It keeps users paying attention to the confirmations that matter.
- **The engine is deterministic; the LLM only proposes and explains.** Its critiques are 50–75% accurate outside narrow domains.

## Decisions taken

| Decision | Choice |
|---|---|
| Name | UX Steps |
| Repo | New sibling repo (proposed `Sthitapragna-009/UX_Steps`), reading Critical_UX guard-rail tags |
| Build order | Claude skill first, then Figma plugin |
| Actions | Flag + explain; propose redesign; rewrite frames in Figma on approval |

## Milestone 1 — Claude skill

**Input:** a flow in the `skills/ux-steps/schema/flow.schema.json` format, built from Figma screenshots and metadata, code routes (React Router, Next.js app dir, Expo Router) or a manual description.

**Ships with:**

- **5 presets:**
  - consumer checkout and sign-up
  - regulated money (India and EU/UK packs)
  - marketplace and embedded onboarding
  - enterprise ops and admin console
  - SaaS PLG onboarding
- **Pattern library:** 25 consumer and protected-cost moves, 10 expert moves and 2 verify-only moves. Each has "do not use when" conditions.
- **Guard-rail classifier:** 21 classes plus the sludge test and the cancel-parity rules for each region.
- **Output:** a findings report and a before/after proposal with KLM, handoff and elapsed-time deltas.

**Done when:** it classifies a labelled test set correctly. The set must include:

- an AI-generated app with no prototype links
- a multi-actor approval flow
- a UPI payment flow (the PIN must stay locked)
- an EU subscription cancel flow (parity must be enforced)

## Milestone 2 — Figma plugin

- Build the graph deterministically from `reactions`, `destinationId`, `navigation` and `flowStartingPoints`.
- Report defects: null destinations, orphans, dead ends.
- Draw verdict badges on the canvas (icon, label and colour together, never colour alone).
- Swimlane annotation for actors.
- Write-back with `setReactionsAsync` to a duplicate page.

## Known risks and open items

- **Profile mis-tagging** is the single point of failure. Auto-escalation and protective defaults reduce the risk.
- **The recognition lexicon** (`skills/ux-steps/data/lexicon.json`) is inferred convention and needs calibrating on real files.
- **Touch KLM operators** (Holleis, TLM) are unverified and marked `verified: false`.
- **Figma API details to check before coding:** the full Trigger enum, especially `AFTER_TIMEOUT` for splash screens, and whether Figma Make output exposes reactions.
- **Figma has no native actors or waits.** These have to come from designer annotation, using sections or named frames.
- **The ui-ux-pro-max search data was not available** in this environment. Its rules in `heuristics-map.json` come from the skill's priority table.
- **Civic and clinical presets** are deferred until the classifier has been tested.

## Files

| File | Contents |
|---|---|
| `context/research-report.md` | Full research report with citations |
| `skills/ux-steps/data/profiles.json` | Dimensions, presets, prioritisation lenses |
| `skills/ux-steps/data/metrics.json` | Cost vector and threshold scoping |
| `skills/ux-steps/data/klm-operators.json` | Editable KLM constants and M-placement rule |
| `skills/ux-steps/data/patterns.json` | Reduction moves with evidence grades and do-not-use conditions |
| `skills/ux-steps/data/guardrails.json` | Protected-friction classes, Critical_UX tag strength, sludge test, cancel parity |
| `skills/ux-steps/data/classifier.json` | Verdict order, invariants, proposal format, apply policy |
| `skills/ux-steps/data/failure-modes.json` | AI-generated flow failures to detect |
| `skills/ux-steps/data/business-models.json` | Model map and touchpoint-to-preset defaults |
| `skills/ux-steps/data/lexicon.json` | Escalation terms and component-name hints |
| `skills/ux-steps/data/heuristics-map.json` | How ux-heuristics, design-guide and ui-ux-pro-max feed the step checks |
| `skills/ux-steps/schema/flow.schema.json` | Shared input format for the skill and the plugin |
