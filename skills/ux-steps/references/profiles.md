<!-- Generated from data/*.json by scripts/build-references.mjs. Edit the JSON, not this file. -->

# Profiles and presets

The profile decides thresholds, which patterns may apply, which guard-rails load and how fixes are prioritised. Any dimension left blank takes its **protective default**. The engine also raises criticality on its own when it sees money, identity, credit, health, safety or approval terms.

## Dimensions

| Dimension | Values | Protective default | What it shifts |
|---|---|---|---|
| `business_model` | B2C, D2C, C2C, C2B, marketplace, B2B, B2B2B, B2B2C_embedded, platform_ecosystem, SaaS_PLG, SaaS_sales_led | "B2B2C_embedded" | Loads protected-step list and default actor set from business-models.json |
| `actors` | single, two, three_plus | "three_plus" | Above single: score active steps per actor, handoff count and elapsed time; enables segregation-of-duties locks |
| `frequency` | one_off, occasional, daily | "one_off" | one_off: guided steps, merges need VERIFY. daily: ACCELERATE verdicts, undo over confirm, annual-time-cost weighting |
| `expertise` | learner, intermittent, legacy, expert, admin | "learner" | Learners keep guided paths; experts get fast paths beside them, never instead of them |
| `criticality` | reversible, financial, irreversible, safety | "irreversible" | Raises the floor of review/confirmation; AI-filled fields need review when errors cost money |
| `money_regulation` | none, payments, payouts, lending, kyc_regulated | "kyc_regulated" | Hard-locks SCA/AFA, KYC/KYB/AML, payout holds, disclosures; enables cancel-parity rule |
| `regions` | EU, UK, US, IN, other | ["EU","UK","US","IN"] | Selects region packs in guardrails.json and cancel-parity enforcement level |
| `entity_risk_tier` | individual_low_volume, small_business, multi_owner_company | "multi_owner_company" | Low tiers allow provisional/capped activation; checks scale with volume |
| `customer_org_size` | consumer, startup_smb, mid_size, enterprise | "enterprise" | Enterprise: SSO/SCIM/RBAC/audit protected, steps counted per role. SMB: buyer/admin/user may merge |
| `data_availability` | already_held, fetchable, must_ask | "must_ask" | Fetch or prefill before asking; entry steps become cheaper review steps |
| `data_density` | sparse, dense | "sparse" | Dense + frequent: fewer screens, more per screen, tables over cards. Sparse + one-off: one-thing-per-page acceptable |
| `device` | mobile, desktop, field, in_vehicle, voice | "mobile" | Changes KLM operators; mobile prefers camera/photo input; in_vehicle applies glance budgets and lockouts |
| `time_to_value_event` | frame_reference | null | Every step before it must justify itself; setup and invites deferred after it unless value is multi-player |

## Presets

### `consumer_checkout`
Consumer brand – checkout and sign-up (B2C/D2C)

- **business_model**: B2C
- **actors**: single
- **frequency**: occasional
- **expertise**: intermittent
- **criticality**: financial
- **money_regulation**: payments
- **customer_org_size**: consumer
- **data_density**: sparse
- **device**: mobile
- **prioritisation**: conversion
- **thresholds**: {"fields_warn":8,"fields_alert":11.3,"steps_warn":8}
- **enforce**: ["cancel_parity","no_preticked_addons"]

### `regulated_money`
Regulated money – payments, payouts, lending

- **business_model**: B2C
- **actors**: single
- **frequency**: occasional
- **expertise**: intermittent
- **criticality**: irreversible
- **money_regulation**: payments
- **customer_org_size**: consumer
- **data_density**: sparse
- **device**: mobile
- **prioritisation**: conversion_with_harm_guard
- **region_packs**: ["IN","EU_UK"]
- **flag_reduction_in**: ["credit","upsell"]

### `marketplace_onboarding`
Marketplace / embedded onboarding (KYC/KYB, payouts)

- **business_model**: B2B2C_embedded
- **actors**: three_plus
- **frequency**: one_off
- **expertise**: learner
- **criticality**: financial
- **money_regulation**: payouts
- **entity_risk_tier**: small_business
- **data_availability**: fetchable
- **device**: mobile
- **prioritisation**: time_to_activation
- **principle**: friction_gates_value_release

### `enterprise_ops_console`
Enterprise ops / admin / support console

- **business_model**: B2B
- **actors**: three_plus
- **frequency**: daily
- **expertise**: expert
- **criticality**: financial
- **customer_org_size**: enterprise
- **data_density**: dense
- **device**: desktop
- **prioritisation**: annual_time_cost
- **thresholds**: {"toolbar_actions_max":5,"mass_edit_fields_max":8}
- **threshold_sources**: {"toolbar_actions_max":"Carbon convention","mass_edit_fields_max":"SAP Fiori convention"}

### `saas_plg_onboarding`
SaaS product-led onboarding

- **business_model**: SaaS_PLG
- **actors**: two
- **frequency**: one_off
- **expertise**: learner
- **criticality**: reversible
- **customer_org_size**: startup_smb
- **device**: desktop
- **prioritisation**: time_to_value
- **verify**: ["card_at_signup"]
- **money_regulation**: none
- **data_availability**: must_ask

### `civic_public_service` (not calibrated yet)
Civic / public service (later milestone)

- **frequency**: one_off
- **expertise**: learner
- **criticality**: irreversible
- **rules**: ["one_thing_per_page_is_default","check_your_answers_locked"]

### `clinical_safety` (not calibrated yet)
Clinical and safety-critical (later milestone)

- **criticality**: safety
- **rules**: ["critical_task_locks","alert_tiers"]

### `in_vehicle`
In-vehicle / driving context (infotainment, ride apps while driving)

- **business_model**: B2C
- **actors**: single
- **frequency**: daily
- **expertise**: intermittent
- **criticality**: safety
- **device**: in_vehicle
- **data_density**: sparse
- **prioritisation**: conversion_with_harm_guard
- **thresholds**: {"task_seconds_max":12,"glance_seconds_max":2}
- **threshold_sources**: {"task_seconds_max":"NHTSA visual-manual guidelines","glance_seconds_max":"NHTSA visual-manual guidelines"}

## Touchpoint → default preset

| Touchpoint | Preset |
|---|---|
| customer apps | `consumer_checkout` |
| websites | `consumer_checkout` |
| mobile apps | `consumer_checkout` |
| onboarding | `saas_plg_onboarding` |
| enterprise dashboards | `enterprise_ops_console` |
| admin panels | `enterprise_ops_console` |
| internal tools | `enterprise_ops_console` |
| partner portals | `enterprise_ops_console` |
| merchant platforms | `marketplace_onboarding` |
| employee interfaces | `enterprise_ops_console` |
| support consoles | `enterprise_ops_console` |
| partner onboarding | `marketplace_onboarding` |
| in-vehicle screens | `in_vehicle` |

## Business models

| Model | Actors | Typical bloat | Protected |
|---|---|---|---|
| B2C | consumer | forced accounts; re-entry; upsell interstitials; retention sludge; pre-ticked add-ons | granular_consent; strong_auth; recurring_charge_consent; cancel_parity |
| D2C | same as B2C | | |
| C2C | buyer, seller, platform | manual listing fields; off-platform payment | tiered ID verification; escrow; confirmation window with timeout; dispute entry |
| marketplace | supply, demand, platform | all supply-side KYC/tax up front | kyc_value_release; tax ID; sanctions before payout |
| B2B2C_embedded | platform, merchant, end_customer | re-collecting data the platform holds; duplicate KYC | kyc_value_release; payout hold until verified; volume caps |
| platform_ecosystem | merchant, app_developer, platform | domain typing; double login | scope and permission consent |
| SaaS_PLG | user, admin | setup before value | billing consent; trial-end notice |
| SaaS_sales_led | champion, security, procurement, admin, users | questionnaires; manual provisioning | security review; admin approval; audit_trail; RBAC |
| B2B | maker, checker, admin, ops | modals on frequent reversible actions; swivel chair; home-page notifications | segregation_of_duties; approvals over thresholds; audit_trail; reauth_privileged |
| B2B2B | same as B2B (synthesis) | | |
| C2B (synthesis) | creator_freelancer, business_buyer | repeated vendor onboarding (tax forms, POs) | tax/KYC for payouts |

## Prioritisation lenses

- **conversion**: Rank by drop-off risk on the path to the goal frame
- **conversion_with_harm_guard**: Rank by drop-off, but every change must pair with a harm metric (misdirected payments, fraud)
- **time_to_activation**: Rank by elapsed time to first value release, including waits
- **time_to_value**: Rank by steps and seconds before the activation event
- **annual_time_cost**: seconds_per_occurrence * occurrences_per_user_per_day * users * working_days * loaded_cost_per_second
