# 7. Test with Node's built-in runner and report a held-out benchmark

- Status: Accepted
- Date: 2026-11-30

## Context

A privacy claim needs evidence that others can reproduce in a hackathon repository without installing a test framework. Rules tuned on a set of letters will look perfect on that same set.

## Decision

- Unit tests use `node --test` with TypeScript files run directly; pure logic (rules, guard matching, quote and date checks, the task list) is kept free of browser and Firebase imports so it can be tested this way.
- `npm run bench` measures the rules-only redaction on invented letters in six languages, split into a development set (72 letters) and a held-out set (24 letters) that was never used to adjust the rules.
- Both figures are published, and the held-out figure is the one quoted.

## Consequences

- `npm test` and `npm run bench` work after `npm install` with nothing else.
- The published number is unflattering in places (names 44%), which explains why the on-device model and the reader's review exist.
- All benchmark letters are invented; real letters may differ.
- There are no automated browser tests; the interface was checked by hand on the live site.
