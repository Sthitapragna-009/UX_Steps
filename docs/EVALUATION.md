# Evaluation log

The skill is tested in two ways:

- **Unit and edge-case tests** (`tests/engine.test.mjs`, `tests/figma-extract.test.mjs`)
- **Cold evaluations**: a fresh agent that has only the skill folder applies it end to end to scenarios it has never seen. It then tries to break the proposal check with deliberately bad proposals. Every defect found becomes a regression test in `tests/blind-eval.test.mjs`, using the agent's own flow files from `tests/fixtures/eval/`.

## Round 1 (13 Dec 2026): support console, Hindi D2C checkout, C2C resale listing, clinic booking

| # | Defect found | Fix |
|---|---|---|
| 1 | `compare` let a proposal delete the supervisor approval, or move it after the payout. The agent's own "Send for approval" button made the class look present | Protected steps are now tracked per **class and actor**. Release gates are checked per actor across **every route** to release |
| 2 | A pre-ticked add-on that was kept, or swapped for another pre-ticked box, passed | Any rule violation left in the after-flow now blocks it |
| 3 | PIN text moved onto the "order placed" screen counted as coming before release | Gates count only screens strictly before release |
| 4 | "patient" alone locked a booking form as clinical (REG) and escalated it to safety | Clinical locks now need dosing, medication, allergy or identifier terms. "patient" no longer escalates |
| 5 | A cookware "pan" was read as India's PAN tax ID; "Apr" in dates risked being read as a credit APR | Bare "pan" removed (only PAN card, PAN number and similar now match). APR matches only as a figure ("APR 18%") |
| 6 | Hindi labels with no English silently skipped the field rules | `label_en` and `name_en` added, a warning for untranslated labels, and the City/State rule fixed for bilingual labels |
| 7 | Queue copy "requested by agent" triggered a false self-approval violation | Submitter and approver are now read from action labels only |
| 8 | Sign-up OTP screens got the payment dynamic-linking rule | Now applies only when that screen or the next one moves money |
| 9 | Treating publishing as value release blocked KYC deferred to just before payout (C2C) | `value_release` is now typed as `money` or `publication`. Each guard-rail class gates its own kind |
| 10 | Conditional branches were measured on the cheapest route only, with no warning | Warning added, `worst_case` route reported, and findings collected on alternative routes |
| 11 | Removing buyer receipt confirmation, or AI-filled listings with no review, passed | New `escrow_confirmation` and `dispute_entry` locks. AI pre-fill detected from flags or copy, and publishing it without review is a violation |
| 12 | Re-typing an order ID shown on the ticket wasn't detected | New `swivel_chair` rule, plus `consolidated_console` for system switches |
| 13 | Progress-indicator advice appeared on an expert console | Now applies only to non-expert, non-daily profiles |
| 14 | A yes/no modal with unusual wording escaped the confirm budget; string `wait_seconds` added up wrong; missing actor tags faked handoffs; annual cost and defaults were missing from reports | Confirm-like modals detected by structure; waits coerced to numbers; actors inherited from the previous screen, with a warning; report output extended |

## Round 2 (13 Dec 2026): B2B2B partner portal, India D2C subscription and cancel, SaaS trial, in-vehicle + BNPL, executive dashboard

| # | Defect found | Fix |
|---|---|---|
| 1 | Pre-ticked "offers and updates on WhatsApp", "news" and "I agree to the Terms" boxes went unflagged | Pre-tick lexicon widened (offers, updates, news, WhatsApp, SMS, agree, terms, auto-join and more) |
| 2 | A proposal could add a retention page to a cancel flow and still pass | Proposals may contain no retention, channel-switch, nudge or pre-tick sludge, and no new sludge of any kind (checked by rule and frame) |
| 3 | Full-page "Are you sure?" screens escaped the confirmation budget | Confirm-like *pages* are now counted too |
| 4 | Amount and payee could be removed from the PIN screen; a KYB screen could be gutted while a single keyword survived | `protected_detail_lost` (dynamic linking) and `protected_inputs_preserved` added. Protected fields must stay, be fetched, or be replaced through `meta.replacements` |
| 5 | A proposal could switch preset to change the rules; an unwired after-flow passed silently | The after-flow is analysed with the before-flow's profile. An unwired or goal-less after-flow is blocked |
| 6 | The one neutral cancel confirmation that EU Art 11a requires was blocked | Exit flows are allowed one confirmation |
| 7 | A consumer approving their own UPI AutoPay mandate was locked as segregation of duties; there was no way to dismiss a lock | The SoD lock now needs more than one actor or a submit-for-approval step. Non-REG locks can be dismissed through `meta.dismissed_locks` by naming a replacement |
| 8 | Typing while driving got no lock or task-budget check, and keyboard shortcuts were suggested in a car | New `in_vehicle` preset: safety escalation, `driving_lockout_missing`, a 12 s `glance_budget` and `voice` input. No ACCELERATE in vehicles |
| 9 | "Pay in 3" BNPL didn't escalate as credit; an APR only in a PDF counted as disclosure | BNPL terms added. `credit_disclosure_missing` fires when the cost isn't shown on screen. `auth_before_money_missing` added |
| 10 | Phone-only cancellation (including `tel:` links) produced no finding | New `exit_channel_switch` sludge (a violation in the EU and India). URL edges kept. `off_channel` frames added |
| 11 | Forced invites, profiling questions and email verification before value went unflagged; trial-billing disclosure wasn't protected; the PLG preset defaulted to KYC-regulated | New `defer_invites`, `defer_profiling_questions` and `defer_email_verification` patterns. New `recurring_charge_consent` lock (required only while a charge remains). Preset fixed |
| 12 | SSO wasn't locked for enterprise customers outside the enterprise preset; repeated entry was priced as one form; several patterns never fired | `enterprise_identity` now follows organisation size. A `repeat` count added, with CSV import or SCIM suggestions. `address_lookup` and `saved_views` now emitted. Payout bank verification added to KYC |
| 13 | A confirm on export got no undo suggestion; a 4-level drill-down got no finding; a "primary region" was suggested on a dashboard | Export and download now count as reversible. New `navigation_excise` rule. `smart_defaults` skips browse screens in daily use |
| 14 | Substring false positives for swivel-chair work; autocomplete suggested for teammates' emails; raw-seconds output | Swivel-chair now needs a shown *value*. Teammate fields exempt. Durations humanised. CLI usage errors fixed |
