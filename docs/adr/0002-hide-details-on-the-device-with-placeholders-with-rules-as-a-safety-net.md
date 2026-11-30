# 2. Hide details on the device with placeholders, with rules as a safety net

- Status: Accepted
- Date: 2026-11-29

## Context

The cloud step must not receive personal details, but it still needs the structure of the letter: who is addressed, which number is which, and the deadline. Chrome's built-in model is roughly 4 GB and is missing on phones and other browsers.

## Decision

Personal details are replaced by typed placeholders such as `[NAME_1]` or `[ID_2]` before anything is sent, and restored on the device afterwards. Detection has two layers:

- Gemini Nano with structured output, where a detected item is kept only if it is literally present in the letter.
- Pattern rules for six letter languages (`src/lib/rules.ts`) that need no model.

The reader sees the outgoing text and can hide or un-hide anything. The model download is never started without asking.

## Consequences

- The cloud can reason about the letter without knowing who it is about.
- Without the on-device model the app still works, says "Basic check", and relies on the rules and the reader's review.
- Rules miss things. The benchmark reports this openly: on held-out letters they hide 80.1% of private details, every number but only 44% of names (ADR 0007).
- Deadlines must stay readable, so a date is hidden only when the letter labels it as a date of birth.
