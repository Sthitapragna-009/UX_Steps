<!-- Generated from data/*.json by scripts/build-references.mjs. Edit the JSON, not this file. -->

# Reduction patterns

Evidence grades: **I** independent research · **V** vendor/consortium-reported (directional only) · **R** regulation · **D** design-system convention · **H** hypothesis. Apply a pattern only when its signature matches **and** no "do not use when" condition holds.

## Consumer, one-off and protected-cost moves

### `single_full_name`
- **Removes:** 1 field + parsing decision
- **Detect:** Adjacent inputs named/labelled First name + Last name
- **Contexts:** consumer_checkout, saas_plg_onboarding
- **Do not use when:** KYC or passport/airline/bank account-holder matching needs given and family names
- **Evidence:** [I] 42% typed full name into 'First name'; 4% hesitated with one field (https://baymard.com/research-articles/checkout-flow-average-form-fields)

### `postcode_autodetect`
- **Removes:** City + State fields
- **Detect:** Typed City/State inputs on the same screen as a postcode/PIN/ZIP input
- **Contexts:** consumer_checkout, marketplace_onboarding
- **Do not use when:** No manual fallback; Code maps to several localities without a picker
- **Evidence:** [I] 60% of sites don't; manual fallback mandatory (https://baymard.com/blog/zip-code-auto-detection)

### `address_lookup`
- **Removes:** ~3–5 fields of typing
- **Detect:** Full manual address block with no lookup
- **Contexts:** consumer_checkout
- **Do not use when:** Proposal collapses address into one field – keep all fields visible
- **Evidence:** [I] 9% of manually typed addresses had typos (https://baymard.com/research-articles/automatic-address-lookup)

### `billing_equals_shipping`
- **Removes:** Billing address block
- **Detect:** Billing address block visible by default
- **Contexts:** consumer_checkout
- **Do not use when:** Gifting flow; B2B purchase
- **Evidence:** [I] 24% of sites assume different addresses (https://baymard.com/research-articles/checkout-flow-average-form-fields)

### `hide_rare_fields`
- **Removes:** Address line 2, coupon, company
- **Detect:** Visible Line 2 / coupon / company / fax inputs
- **Contexts:** consumer_checkout
- **Do not use when:** Field is needed by most of this flow's users
- **Evidence:** [I] 30% paused at Address Line 2 (https://baymard.com/research-articles/checkout-flow-average-form-fields) · [I] Expedia reportedly +$12M/yr by removing one confusing optional field (https://flowingdata.com/2010/11/05/simple-analysis-makes-expedia-extra-12m)

### `autocomplete_tokens`
- **Removes:** Typing in recognised fields
- **Detect:** Inputs without a semantic type annotation (name/email/tel/postal-code/cc-number)
- **Contexts:** all
- **Do not use when:** Value differs every time and must not be stored
- **Evidence:** [I] web.dev autofill guidance (https://web.dev/learn/forms/autofill)

### `otp_autofill`
- **Removes:** App switch + digit entry
- **Detect:** Single-digit OTP boxes with no paste/autofill affordance
- **Contexts:** all
- **Do not use when:** Proposal would remove the OTP factor itself – autofill removes typing, not the factor
- **Evidence:** [I] SMS Retriever needs zero taps (https://developers.google.com/identity/sms-retriever/choose-an-api)

### `passkeys_default`
- **Removes:** Password typing, reset loops
- **Detect:** Password-only sign-in
- **Contexts:** all
- **Do not use when:** Passkey would be the only path with no recovery or older-device fallback
- **Evidence:** [V] 93% vs 78% sign-in success, 2.8x faster (FIDO Passkey Index Oct 2026) (https://fidoalliance.org/wp-content/uploads/2026/10/Passkey-Index-October-2026.pdf) · [I] Up to 19% checkout abandonment from password resets (https://baymard.com/research-articles/password-requirements-and-password-reset)

### `federated_signin`
- **Removes:** Sign-up form, email verification
- **Detect:** Sign-up form with >=4 fields and no federated option
- **Contexts:** consumer_checkout, saas_plg_onboarding
- **Do not use when:** As the only option; KYC needs identity beyond email
- **Evidence:** [V] Pinterest +126% Android sign-ups with One Tap (https://developers.google.com/identity/sign-in/case-studies/pinterest)

### `remove_confirm_password`
- **Removes:** 1 field
- **Detect:** Password + confirm-password pair
- **Contexts:** all
- **Do not use when:** no known exclusion
- **Replace with:** Show/hide toggle
- **Evidence:** [V] +56.3% form conversion on one site (https://www.zuko.io/blog/should-you-use-confirm-password-on-your-forms-and-websites-case-study)

### `remove_confirm_email`
- **Removes:** 1 field
- **Detect:** Email + confirm-email pair
- **Contexts:** all
- **Do not use when:** Email is unverified yet becomes the sole recovery/receipt channel
- **Evidence:** [I] Baymard: confirm email, not password (https://baymard.com/blog/confirm-email-not-password) · [I] web.dev: send a verification code instead (https://web.dev/articles/sign-up-form-best-practices)

### `guest_checkout`
- **Removes:** Account creation before purchase
- **Detect:** Sign-in/Create account is primary; guest is a link or absent
- **Contexts:** consumer_checkout
- **Do not use when:** Regulated product needs verified identity first
- **Evidence:** [I] 18% abandoned over forced account creation (https://baymard.com/blog/current-state-of-checkout-UX)

### `delay_account_creation`
- **Removes:** Auth wall before first value
- **Detect:** Auth wall frame precedes the time_to_value_event frame
- **Contexts:** consumer_checkout, saas_plg_onboarding
- **Do not use when:** Value inherently requires identity (banking, health records)
- **Evidence:** [I] 84% of sites don't delay account creation (https://baymard.com/research-articles/delayed-account-creation)

### `express_wallet`
- **Removes:** Address, card, contact for returning users
- **Detect:** Returning-user path re-asks saved data
- **Contexts:** consumer_checkout
- **Do not use when:** Impulse-risk contexts (gambling, credit); Would bypass required SCA/AFA
- **Evidence:** [V] Shop Pay 'up to +50%' (Shopify-commissioned) (https://www.shopify.com/blog/shop-pay)

### `upi_intent`
- **Removes:** VPA typing, app switch
- **Detect:** Typed UPI ID field on a mobile payment screen
- **Contexts:** regulated_money
- **Do not use when:** Proposal touches the UPI PIN step – it is the regulated second factor
- **Evidence:** [R] UPI Collect deprecated for P2M from 28 Feb 2026 (via Razorpay/Cashfree docs) (https://razorpay.com/docs/announcements/upi-collect-migration/recurring-payments/s2s-integration?preferred-country=IN)

### `undo_not_confirm`
- **Removes:** Confirmation modal
- **Detect:** 'Are you sure?' overlay on archive/remove/mark-read/hide
- **Contexts:** all
- **Do not use when:** Irreversible; Money-moving; Sending a message externally; Account deletion; Billing change
- **Evidence:** [I] Routine confirmations get clicked through by habit (https://www.nngroup.com/articles/confirmation-dialog/)

### `skip_onboarding_carousel`
- **Removes:** 3–5 first-launch screens
- **Detect:** >=3 consecutive swipe/Next frames before the home frame; AFTER_TIMEOUT splash
- **Contexts:** consumer_checkout, saas_plg_onboarding
- **Do not use when:** Non-standard gestures; Genuinely new concepts; Complex role-based tools; Legally required disclosures
- **Evidence:** [I] Tutorial readers rated ease 4.92 vs 5.49, no success gain (https://www.nngroup.com/articles/mobile-tutorials/)

### `jit_permissions_defaults`
- **Removes:** Up-front setup questions and permission prompts
- **Detect:** Locale/units/permission prompts on launch frames
- **Contexts:** all
- **Do not use when:** Value is consequential and the device default is only a guess; Permission is essential to first use
- **Evidence:** [D] Apple HIG onboarding/launch guidance (https://developer.apple.com/design/human-interface-guidelines/onboarding)

### `inline_edit`
- **Removes:** Separate edit screen + Apply
- **Detect:** Detail -> 'Edit X' screen for a single value
- **Contexts:** all
- **Do not use when:** Edit changes a protected value (payee, contact details, permissions) – re-auth applies
- **Evidence:** [I] Avoid Apply buttons (https://baymard.com/research-articles/collections/cart-and-checkout)

### `smart_defaults`
- **Removes:** Decisions
- **Detect:** >=5 equal-weight options with no recommended default; select with one option
- **Contexts:** all
- **Do not use when:** Never preselect consent, paid add-ons, opt-ins, donations, or 'Yes' on destructive confirms
- **Evidence:** [H] Hick's law heuristic (https://lawsofux.com/hicks-law/)

### `fetch_dont_ask`
- **Removes:** Typing data already held or fetchable
- **Detect:** Input for data the profile marks already_held or fetchable
- **Contexts:** marketplace_onboarding, regulated_money, enterprise_ops_console
- **Do not use when:** Fetched data is presented without a review step where errors cost money
- **Evidence:** [V] Razorpay CKYC activation without Video KYC (https://razorpay.com/docs/payments/set-up.md) · [V] Stripe networked onboarding reuses business info (https://docs.stripe.com/connect/onboarding)

### `risk_tiered_checks`
- **Removes:** Heavy checks for low-risk entities
- **Detect:** All entities face the heaviest check regardless of entity_risk_tier
- **Contexts:** marketplace_onboarding, regulated_money
- **Do not use when:** Regulation mandates the check for every entity
- **Evidence:** [V] Airbnb asks for ID photo only when lighter checks fail (https://www.airbnb.com/help/article/336/)

### `start_with_caps`
- **Removes:** Waiting for checks before first use
- **Detect:** Full KYC/KYB gate before any product use
- **Contexts:** marketplace_onboarding
- **Do not use when:** Check would move past the value-release point (payout, settlement, publication)
- **Evidence:** [V] Razorpay partner Instant Activation: collect up to ₹15,000 before KYC; settle after (https://razorpay.com/docs/partners/aggregators/onboarding-api/instant-activation)

### `typing_to_review`
- **Removes:** Manual entry (becomes review)
- **Detect:** Long manual entry where a photo/document/source can prefill
- **Contexts:** marketplace_onboarding, all
- **Do not use when:** Proposal drops the approval-before-publish step
- **Note:** Score a review step cheaper than entry, not free – sellers said fixing AI text took as long as writing it.
- **Evidence:** [V] eBay photo-to-listing; nothing goes live without seller approval (https://chainstoreage.com/ebay-expands-magical-listing-ai-capabilities-photo-listings)

### `timeout_default`
- **Removes:** Indefinite wait on an inactive party
- **Detect:** Protected step waits on another actor with no timeout
- **Contexts:** marketplace_onboarding
- **Do not use when:** Timeout would release value without the protected check passing
- **Evidence:** [V] Vinted auto-completes after 2 days (14 for Pro) (https://www.vinted.co.uk/help/1268)

### `defer_invites`
- **Removes:** Required invites before value
- **Detect:** Invite step (esp. required count) before time_to_value_event
- **Contexts:** saas_plg_onboarding
- **Do not use when:** The product has no value without teammates (then make it optional with a 'skip for now')
- **Evidence:** [H] Setup and invites belong after the activation event unless value is multi-player (PLG practice) (https://www.lennysnewsletter.com/p/activation)

### `defer_profiling_questions`
- **Removes:** Survey/profiling questions before value
- **Detect:** 'How did you hear', role, team size, industry questions before time_to_value_event
- **Contexts:** saas_plg_onboarding, consumer_checkout
- **Do not use when:** The answer personalises the first screen the user sees (keep only that question)
- **Evidence:** [H] Questions that do not change the first experience are excise before activation (research report)

### `defer_email_verification`
- **Removes:** Inbox round-trip before value
- **Detect:** Verify-email step before time_to_value_event
- **Contexts:** saas_plg_onboarding, consumer_checkout
- **Do not use when:** Regulated identity; The email becomes the only recovery channel immediately
- **Evidence:** [H] Verification can happen in the background before anything is sent or shared (research report)

### `navigation_excise`
- **Removes:** Pages that only lead to other pages
- **Detect:** >=4 consecutive navigation-only screens (no inputs) on the path
- **Contexts:** all
- **Do not use when:** Each level is a genuine decision the user must make (then keep but add breadcrumbs and drill-in-place)
- **Evidence:** [I] Navigational excise is the most common excise; flatten hierarchies (Cooper, About Face) (About Face) · [I] More than 2 disclosure levels loses users (https://www.nngroup.com/articles/progressive-disclosure/)

## Expert, frequent and enterprise moves

### `fast_path_beside_guided` → ACCELERATE
- **Removes:** —
- **Detect:** Same action repeated per session/shift; queue-shaped home
- **Contexts:** enterprise_ops_console
- **Do not use when:** Would remove the guided path; Task is rare (quarterly settings)
- **Evidence:** [I] NN/g heuristic #7: accelerators unseen by novices (https://www.nngroup.com/articles/flexibility-efficiency-heuristic/) · [I] Shortcuts overtook menus after ~200 responses (lab study, see research report)

### `bulk_actions` → ACCELERATE
- **Removes:** —
- **Detect:** Per-row action repeated across a list
- **Contexts:** enterprise_ops_console
- **Do not use when:** Payroll/financial/access-impacting change without prepare -> review -> submit
- **Must include:** Selection scope (page / loaded / whole query); Partial-failure report; Undo or review
- **Evidence:** [D] Fiori partial-processing reports; Polaris select-all scope (https://experience.sap.com/fiori-design-web/v1-118/processing-multiple-items)

### `mass_edit` → REDUCIBLE
- **Removes:** —
- **Detect:** Same field edited record by record
- **Contexts:** enterprise_ops_console
- **Do not use when:** Objects share no editable properties; >~8 editable fields (Fiori convention)
- **Evidence:** [D] Fiori Mass Edit '< Keep Existing Values >' (https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/mass-editing)

### `deep_linked_notifications` → SLUDGE_FIX
- **Removes:** —
- **Detect:** Notification -> home -> search -> item path
- **Contexts:** enterprise_ops_console
- **Do not use when:** High-severity action needing full record or re-auth (link deep, but don't act in place)
- **Evidence:** [D] Fiori Approve/Reject in notification; SAP KBA on links landing on home (https://userapps.support.sap.com/sap/support/knowledge/en/2237695)

### `act_where_you_see` → REDUCIBLE
- **Removes:** —
- **Detect:** Dashboard -> separate module to act; monitoring spread over several reports
- **Contexts:** enterprise_ops_console
- **Do not use when:** Analytical display that needs pivoting; Would replace comparison tables with cards
- **Evidence:** [I] Few: one screen, summaries or exceptions (https://blogs.ischool.berkeley.edu/i247s13/files/2013/02/WhyMostDashboardsFail.pdf)

### `consolidated_console` → REDUCIBLE
- **Removes:** —
- **Detect:** Agent switches tabs/apps per case
- **Contexts:** enterprise_ops_console
- **Do not use when:** no known exclusion
- **Evidence:** [V] Salesforce: 14 fewer clicks per case (https://trailhead.salesforce.com/content/learn/modules/salesforce-customer-service-strategies/increase-service-agent-productivity)

### `swivel_chair_removal` → SLUDGE_FIX
- **Removes:** —
- **Detect:** Same value typed in two systems/frames; copy-paste steps
- **Contexts:** enterprise_ops_console
- **Do not use when:** Human review is needed on high-impact transfers
- **Evidence:** [H] Re-keying between systems is common manual integration (https://boomi.com/blog/demystifying-integration-basics-ftp)

### `scim_sso` → REDUCIBLE
- **Removes:** —
- **Detect:** Admin creates/removes users one by one
- **Contexts:** enterprise_ops_console
- **Do not use when:** Would drop deprovisioning audit trail or access reviews
- **Evidence:** [V] SCIM eliminates manual account creation/removal (https://www.okta.com/blog/identity-security/what-is-scim/)

### `csv_import_templates` → REDUCIBLE
- **Removes:** —
- **Detect:** One-by-one setup of many records
- **Contexts:** enterprise_ops_console, marketplace_onboarding
- **Do not use when:** no known exclusion
- **Must include:** Preview; Column mapping; Validation; Error rows
- **Evidence:** [H] Inference from Fiori partial processing (research report)

### `saved_views` → REDUCIBLE
- **Removes:** —
- **Detect:** Filters re-entered on each visit
- **Contexts:** enterprise_ops_console
- **Do not use when:** no known exclusion
- **Evidence:** [H] No metric found (research report)

## Verify-only

### `merge_one_question_pages` → VERIFY
- **Removes:** —
- **Detect:** Consecutive frames each with one input and a Next button
- **Contexts:** see suggest_only_when
- **Suggest only when:** frequency == daily AND expertise in [expert, admin] AND data_density == dense
- **Do not use when:** no known exclusion
- **Evidence:** [D] GOV.UK one thing per page; merges need research (https://www.gov.uk/service-manual/design/form-structure) · [I] Wizards suit novices/infrequent tasks (https://www.nngroup.com/articles/wizards/)

### `card_at_signup` → VERIFY
- **Removes:** —
- **Detect:** Payment details before trial start
- **Contexts:** see suggest_only_when
- **Do not use when:** no known exclusion
- **Note:** Strategic trade-off: present both sides, never auto-delete.
- **Evidence:** [V] Card-required trials convert ~5x better to paid (ChartMogul) (https://chartmogul.com/reports/saas-conversion-report/) · [I] Card required cuts sign-up 5–10% -> 0.5–2% (Lean Analytics) (https://www.oreilly.com/library/view/lean-analytics/9781449335687/ch23.html)
