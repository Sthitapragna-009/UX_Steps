# Holistic lenses

The engine sees text and structure. These lenses cover what it can't: comprehension, emotion, trust and behaviour over time. Use them in step 4 of the procedure, and tag anything you add as `[judgement]`.

## 1. Excise: four kinds of wasted work (Cooper, *About Face*)

| Type | What it costs | Typical fix in a flow |
|---|---|---|
| Cognitive | Decoding labels, layouts and jargon | Plain labels; one primary action; follow the user's mental model |
| Memory | Remembering values, places and passwords | Prefill, carry values forward, recent items, passkeys |
| Visual | Finding where to look | Hierarchy; fewer equal-weight elements; group related items |
| Physical | Clicks, travel and screen switches | Inline edit; act where you see; fewer places to go |

Ask the **excise test** of every step: "Does this directly help the user reach their goal?"

- **Yes:** keep it and make it cheaper.
- **No:** remove it, automate it or disclose it later.
- **It protects someone:** it is not excise. It is a LOCK.

**Navigational excise** is the most common kind. Flatten hierarchies, add signposts, and perform functions in the current context instead of switching screens.

## 2. Slips vs mistakes (NN/g, after Norman)

- **Slips** happen when the user has the right goal but takes the wrong action on autopilot. Prevent them with constraints, suggestions, good defaults and forgiving formatting ([NN/g: slips](https://www.nngroup.com/articles/slips/)). Undo is the cheapest recovery.
- **Mistakes** happen when the user's goal is wrong because their mental model is wrong. Prevent them by matching the user's mental model, with clear affordances and previews ([NN/g: mistakes](https://www.nngroup.com/articles/user-mistakes/)).

A confirmation dialog does little against either. Habit clicks straight through it. That is why the engine turns routine confirms into undo and keeps confirms only at the irreversible tier.

NN/g's position is that an error is a design error, not a user error. A step that exists only to catch typos (confirm-email, confirm-password) usually points to a missing constraint or a missing verification step.

## 3. Product posture and perpetual intermediates (Cooper)

| Posture | Example | Step strategy |
|---|---|---|
| **Sovereign:** used for hours | Ops console, IDE, design tool | Density, keyboard paths, bulk actions; optimise for intermediates |
| **Transient:** used in brief, task-focused bursts | Checkout, payment, booking | Obvious next step, remembered choices, minimal options |
| **Daemonic:** runs in the background | Sync, alerts, autopay | Invisible until something goes wrong; settings in a transient panel |

Most users are **perpetual intermediates**. Don't make them sit through beginner hand-holding they can't skip, and don't hide essentials behind expert-only gestures. That is why the engine adds fast paths beside guided paths and never replaces them.

## 4. Five dimensions of interaction (IxDF, after Crampton Smith and Silver)

Check each step in all five dimensions ([IxDF](https://ixdf.org/literature/topics/interaction-design)):

- **1D Words:** Does the button label say verb + object ("Send ₹2,000"), so the user doesn't need a separate review step to know what happens?
- **2D Visuals:** Is the primary action visually primary? Do equal-weight choices force a decision the system could make?
- **3D Space and objects:** Are targets reachable (Fitts)? Is the step on the right device? Mobile users can scan with the camera instead of typing.
- **4D Time:** Waits, timeouts, splash timers, and sending/settling durations. Elapsed time matters more than taps in multi-actor flows.
- **5D Behaviour:** Feedback for every action. Missing feedback causes double submits, which add hidden steps.

## 5. Microinteractions (Saffer)

For each remaining step, name its trigger, rules, feedback and loops. "Don't start from zero" is a rule: use smart defaults and remember the last choice. Feedback should diminish as an action repeats. Long loops ("the long wow") are where earned shortcuts appear. Modes are a smell: zero is ideal, and one is acceptable if it is clearly visible.

## 6. Narrative, peak and end (Lichaw; Kahneman)

People judge a flow by its **peak** and its **end**. When you remove steps:

- Keep, or create, a clear payoff moment, such as "Payment sent" with what happens next.
- Some friction is meaningful. The "crisis" a user overcomes, like setting up security or reviewing a big payment, can make the climax feel earned. A deliberate, explained step is not sludge.
- Never cut the ending (confirmation, receipt, next step) to save a screen. It is cheap and it is what users remember.

## 7. Persuasion, emotion and trust (HFI PET design)

Human Factors International argues that usability is now a hygiene factor. Whether people *will* act depends on persuasion, emotion and trust ([HFI: Beyond Usability](https://www.humanfactors.com/downloads/whitepapers/beyond-usability.pdf)). HFI also holds that structure, meaning the flow, drives most of usability ([HFI](https://humanfactors.com/project/user_centered_design.asp)). For step reduction this means three things:

- **Trust content is not a step.** Assurances, guarantees, security cues and clear fees can sit on an existing screen at zero step cost. Don't delete them to shorten a page.
- **Sometimes adding a step is right.** Where users hesitate (first payment, first payout, sharing documents), a short explanation of why something is asked and how it is protected can raise completion. Use VERIFY, not REDUCIBLE.
- **Ethics:** persuasion techniques must never become dark patterns. The sludge test, cancel parity and the never-pre-select rules apply in full.

## 8. ISO 9241-110 dialogue principles

When a step is borderline, judge it against these principles:

- **Suitability for the task:** no steps the task doesn't need.
- **Self-descriptiveness:** each step makes clear what it is and what comes next.
- **Conformity with user expectations:** platform conventions (Jakob's law).
- **Learnability:** guided paths for new users.
- **Controllability:** the user can pause, go back, undo or cancel.
- **Error tolerance:** wrong input is caught early, without losing the user's work.
- **User engagement:** the dialogue invites continued use.

(Summarised by [NIST](https://www.nist.gov/itl/iad/human-centered-technologies/human-factors-human-centered-design).)

## 9. Task analysis (NN/g, IxDF)

Before proposing merges, write the user's goal and break it into tasks and subtasks (hierarchical task analysis). Steps that serve no task are candidates for removal. For decision-heavy steps, use cognitive task analysis: find where people decide, remember or judge, and support those points rather than removing them ([NN/g: task analysis](https://www.nngroup.com/articles/task-analysis/); [IxDF](https://ixdf.org/literature/article/task-analysis-a-ux-designer-s-best-friend)).

## 10. Design-guide standing rules (applied in reports and Figma annotations)

- Never use colour alone for a verdict. Every badge carries an icon, a label and a colour.
- Recommend one move per finding, with a one-line rationale. Collapse the alternatives.
- No silent failures: a failed action that drops the user into an empty state hides retries, so count those retries as steps.
