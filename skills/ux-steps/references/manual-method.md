# Manual method (when you can't run the engine)

Use this method only when code can't run. Tell the person the numbers were worked out by hand.

1. **List the screens** on the shortest path from start to goal. List the off-path screens separately.
2. **Escalate.** Scan the copy for money, auth, identity, credit, consent, health, safety, irreversible and approval terms (`data/lexicon.json`). If any appear, criticality is at least *financial*.
3. **Lock.** Match every screen against `references/guardrails.md`. Everything matched is LOCK or IMPROVE. Ignore "PIN code" (postcode), "pinned", "spinner" and "pay attention".
4. **Price each screen with KLM:**
   - one tap to arrive: 1.3 s (P 1.1 + B 0.2);
   - each typed field: 1.3 + 1.35 + characters × 0.28 s (add 0.4 s homing on desktop);
   - autofilled field: 1.3 s;
   - prefilled field: 0 s;
   - selection: 3.95 s;
   - toggle: 1.3 s;
   - one extra 1.35 s on a screen that offers 2 or more real choices;
   - add any waits.
   Typical characters: name 15, email 22, phone 10, postcode 6, OTP 6, PIN 4, amount 4, short text 20.
5. **Per actor:** sum each actor's seconds and count handoffs (a change of actor or `handoff_to`). Elapsed time = effort + waits.
6. **Classify the rest** in this order, first match wins: SLUDGE (gate before value, retention, re-entry, pre-ticked, home-landing notification), REDUCIBLE (pattern signatures in `references/patterns.md`, respecting "do not use when"), ACCELERATE (daily or expert lists), VERIFY.
7. **Check your proposal** against the invariants:
   - no protected class removed;
   - no protected class moved past value release;
   - no merge across actors and no self-approval;
   - no new handoff or wait unless explained;
   - confirmations not increased;
   - exit not harder than entry.
