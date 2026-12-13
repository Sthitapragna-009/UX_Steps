# UX Steps

**Cut the steps that waste people's time. Keep the ones that protect them.**

AI app builders tend to generate one screen per feature. The result is splash screens, onboarding carousels, sign-up walls before any value, a page for every action and "Are you sure?" on everything. UX Steps is a Claude skill that measures a flow in effort rather than taps. It sorts every step into one of seven verdicts and proposes a shorter flow. A deterministic check must pass before any proposal is shown.

It doesn't remove authentication, payee checks, KYC before payout, consent, approvals or safety locks. Those guard-rails come from [criticalUX](https://github.com/Sthitapragna-009/Critical_UX).

| Verdict | Meaning |
|---|---|
| 🔒 LOCK | Protected step: keep it, make it cheaper only in approved ways |
| 🛠 IMPROVE | Needed, but weakly built |
| 🧹 SLUDGE | Friction that works against the user |
| ✂️ REDUCIBLE | A proven pattern shortens it |
| ⚡ ACCELERATE | Add a fast path for frequent or expert users beside the guided one |
| 🔍 VERIFY | Depends on research or strategy |
| ✓ OK | Fine as is |

## Works across contexts

A **context profile** sets the thresholds, the patterns that may apply and the steps that are protected. It covers business model, actors, frequency, expertise, criticality, regulation and region, organisation size, data availability, data density, device and the time-to-value event. Five presets are calibrated:

- consumer checkout and sign-up
- regulated money (India and EU/UK packs)
- marketplace and embedded onboarding
- enterprise ops and admin consoles
- SaaS product-led onboarding

Civic and clinical presets are drafted but not calibrated yet. If a flow mentions money, identity, credit, health, safety or approvals, the profile escalates automatically, so a mis-tagged payment flow can't lose its locks.

## Measures what matters

- **Modelled effort.** Keystroke-Level Model seconds, counted per actor.
- **Elapsed time and handoffs**, for flows that pass between people.
- **Annual time cost** for frequently used tools.
- **Fields, decisions and disclosure depth.**
- **Structural defects:** missing links, dead ends, orphan screens, unwired AI-generated prototypes and missing states.

Consumer-checkout field benchmarks apply only to consumer checkout.

## Install

As a Claude Code plugin:

```
/plugin marketplace add Sthitapragna-009/UX_Steps
/plugin install ux-steps@uxsteps
```

To use it elsewhere, copy `skills/ux-steps/` into your skills folder. The engine needs Node 18 or later and has no dependencies.

## Use

Ask Claude to "reduce the steps in this flow" and share a Figma prototype, screenshots, code routes or a description. You can also run the engine directly:

```bash
node skills/ux-steps/scripts/uxsteps.mjs analyze tests/fixtures/upi-payment.json
node skills/ux-steps/scripts/uxsteps.mjs compare tests/fixtures/upi-payment.json tests/fixtures/upi-payment-after-good.json
npm test
```

## Repo

| Path | Contents |
|---|---|
| `skills/ux-steps/SKILL.md` | The procedure Claude follows |
| `skills/ux-steps/scripts/` | Engine (graph, KLM cost, escalation, classifier, invariants) and CLI |
| `skills/ux-steps/data/` | Profiles, patterns, guard-rails, lexicon, KLM operators, failure modes, business models |
| `skills/ux-steps/references/` | Profiles, patterns, guard-rails (generated from data), holistic lenses (NN/g, IxDF, HFI, Cooper, Saffer, ISO 9241-110), flow format, Figma extractor, output template |
| `tests/` | Engine, Figma-extractor and CLI tests, plus fixtures |
| `context/` | Project brief and the sourced research report |

Coming next: a Figma plugin that reads the prototype graph, puts verdict badges on the canvas and, once you approve, writes the "after" flow to a duplicate page.

## Licence

Code is MIT. The written guidance and rule data are CC BY 4.0. See `LICENSE` and `LICENSE-docs`.
