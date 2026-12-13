# Flow format

The full schema is in `schema/flow.schema.json`. This page covers the parts that matter most and the mistakes that change verdicts.

## Minimum

```json
{
  "profile": { "preset": "regulated_money", "overrides": { "regions": ["IN"] } },
  "frames": [
    { "id": "enter", "name": "Pay to UPI ID", "inputs": [{ "label": "UPI ID" }, { "label": "Amount", "kind": "amount" }], "actions": [{ "label": "Continue", "emphasis": "primary" }] },
    { "id": "pin", "name": "Enter UPI PIN", "text": ["You're sending ₹2,000 to RAVI KUMAR"], "inputs": [{ "label": "UPI PIN", "kind": "pin" }] },
    { "id": "done", "name": "Payment successful", "value_release": true }
  ],
  "edges": [
    { "from": "enter", "to": "pin", "navigation": "NAVIGATE" },
    { "from": "pin", "to": "done", "navigation": "NAVIGATE", "wait_seconds": 2 }
  ],
  "starts": ["enter"],
  "goals": ["done"]
}
```

Full examples are in `examples/`: an AI-generated app with no links, a UPI payment and a passing proposal, an EU cancel flow, a multi-actor approval, and a C2C listing whose KYC moves to just before payout.

## Fields that change verdicts

| Field | Why it matters |
|---|---|
| `text` | Locks fire on meaningful copy, such as "Enter UPI PIN", "Key Fact Statement" or "cannot be undone". Include headings, amounts, legal lines and warnings. For a non-English UI, **add English translations**. |
| `inputs[].kind` | Sets typing cost and enables rules: `otp`, `pin`, `email`, `phone`, `postcode`, `amount`, `card_number`, `date`, `full_name`, `selection`, `toggle`, `checkbox`, `free_text_short` |
| `inputs[].autofill` / `prefilled` | An autofilled field costs one tap. A prefilled field costs nothing |
| `inputs[].default: true` | A pre-ticked checkbox or toggle. This is a violation for consent, marketing, add-ons, insurance and donations |
| `actions[].emphasis` | `primary` marks the recommended path. Too many equal actions means too many decisions. An exit confirm whose primary is "Keep" is flagged |
| `actor` | Enables per-actor effort, handoffs and segregation-of-duties checks |
| `value_release` | `"money"` where money leaves or settles, `"publication"` where content goes live, `true` for both. Protected checks must come before the matching release |
| `label_en` / `name_en` | English for non-English labels and screen names. Field rules match English |
| `ai_prefilled` | Fields filled by AI or OCR. A review step must come before publication |
| `system` | Screen belongs to another tool. Re-typing between systems is flagged as swivel-chair work |
| `irreversible: true` | Keeps the confirmation at the top tier instead of converting it to undo |
| `is_overlay` | Modal steps are counted separately and feed the confirm budget |
| `edges[].handoff_to`, `wait_seconds` | Elapsed time and handoff count. A handoff without a wait is flagged with a timeout suggestion |
| `edges[].trigger: "AFTER_TIMEOUT"` | Detects timed splash screens |
| `time_to_value_event` | Gates placed before value (auth walls, carousels, KYC) are judged against it |
| `task.type: "exit"` + `entry_reference_steps` | Cancel parity: leaving must not take more steps than joining |
| `profile.usage` | Annual time cost for frequent tools |
| `merged_from` (after-flows) | Lets the compare check block merges across actors |

## Navigation types

- **Screens:** `NAVIGATE`, `OVERLAY`, `SWAP`, `CONDITIONAL`, `INFERRED`.
- **In-screen taps, no new screen:** `SCROLL_TO`, `CHANGE_TO`.
- **Ignored for paths:** `BACK`, `CLOSE`, `URL`.

Lowercase input is accepted.

## Sources and honesty

| `source` | When | What to tell the person |
|---|---|---|
| `figma_reactions` | Extracted with `references/figma-extract.js` | Measured from the prototype |
| `inferred_vision` | Built from screenshots or unlinked frames | Path inferred from labels; numbers are estimates |
| `code_routes` | Built from router files | Measured from code routes |
| `manual` | From a description | Estimates |

If `edges` is empty, the engine walks the screens in the order given. It marks every metric as an estimate and reports `unwired_navigation`.

## Common mistakes

- **Leaving `goals` out.** The engine guesses and warns.
- **Putting a whole screen's text into `name`.** Keep names short, and put the copy in `text`.
- **Leaving the amount and payee off auth screens.** The engine then asks for dynamic linking, correctly so if they really are missing.
- **Modelling CONDITIONAL branches as one edge.** Add one edge per branch, or analyse each branch as its own flow.
