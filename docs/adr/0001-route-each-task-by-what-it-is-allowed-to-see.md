# 1. Route each task by what it is allowed to see

- Status: Accepted
- Date: 2026-11-29

## Context

Official letters carry a name, address, case numbers and bank details. A cloud model explains almost any letter in almost any language but would see all of it. An on-device model keeps everything local but has a small context window and weaker multilingual reasoning. Most hybrid apps route by size or cost: short prompts to the device, long ones to the cloud.

## Decision

The inference mode of every task follows from what the task reads, using the Firebase AI Logic hybrid inference SDK:

- Finding personal details, reading a photo and the quick gist read the raw letter, so they run `ONLY_ON_DEVICE`.
- Explaining the letter needs the stronger model, so it runs `ONLY_IN_CLOUD` and receives only the hidden version.
- Drafting a reply runs `PREFER_IN_CLOUD` with a device fallback, because its input is already hidden.

The mapping lives in `src/lib/assist.ts` and `src/lib/routing.ts`.

## Consequences

- The privacy boundary is enforced by the choice of mode, not by a promise in the interface.
- Steps that read the raw letter have no cloud fallback. Without the on-device model they fall back to rules (ADR 0002), not to the cloud.
- Explaining a letter needs a connection; hiding details and the gist work offline.
