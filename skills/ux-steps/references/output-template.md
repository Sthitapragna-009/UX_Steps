# Output template

Use this shape for the report. Keep it as short as the findings allow.

```markdown
## <Flow name>: <effort before>s → <effort after>s modelled effort, <n> protected steps kept

**Context:** <preset> · <business model> · <actors> · <regions> · source: <figma_reactions | inferred | code | manual>
<one line if criticality was escalated, and why>

| | Screens | Overlays | Fields | Effort (s) | Handoffs | Elapsed | Annual cost |
|---|---|---|---|---|---|---|---|
| Before | | | | | | | |
| After | | | | | | | |

### Defects
- <unwired / dead end / orphan / null link / missing states>

### Findings
🔒 **Kept (LOCK):** <step>: <why, tag>. Safe reduction applied: <…>
🛠 **Improve:** <step>: <change> [grade]
🧹 **Remove (sludge):** <step>: <why it fails direction / beneficiary / asymmetry>
✂️ **Shorten:** <step>: <pattern> [grade]
⚡ **Accelerate:** <step>: <fast path beside guided path>
🔍 **Verify with research:** <step>: <what to test>
[judgement] <anything from the holistic lenses>

### Proposed flow
<numbered list of after-screens, marking merged/moved/removed>
Compare check: ✅ passes all invariants (or: what blocked it and why)

### Watch after launch (after the learning period)
- Efficiency: <task time / conversion / throughput>
- Harm: <errors / misdirected payments / fraud / rework / complaints>

Evidence: I independent · V vendor (directional) · R regulation · D design-system convention · H hypothesis
```

## Rules

- Say "modelled effort" for KLM seconds, and add "estimate" when the source is inferred or manual.
- Report a business impact (conversion, revenue) only in words, never as a promised number.
- When a LOCK has a safe reduction (autofill, biometrics, merging review into auth), say both: what stays, and what gets cheaper.
- For annotations in Figma, use an icon, a label and a colour together, never colour alone.
