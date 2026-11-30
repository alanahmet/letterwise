# 4. Add a second outgoing-data check in a service worker

- Status: Accepted
- Date: 2026-11-30

## Context

The page already refuses to send a request that contains a hidden detail. A single check in the same code that builds the request can share its bugs.

## Decision

A service worker (`public/guard-sw.js`) reads every outgoing request with a body and refuses any that contains a detail the reader chose to hide. It holds the hidden details in memory only and fails closed: a request to the AI endpoint with no list of hidden details is refused. The matching logic is shared plain JavaScript (`public/guard-core.js`) so it can be unit-tested.

An earlier version showed the guard's activity in a panel with a self-test button and a downloadable receipt. The panel was removed on 2026-11-30 to keep the interface short; the guard itself still runs.

## Consequences

- A bug in the page alone cannot send a hidden detail.
- The guard only knows the details that were marked hidden. It does not find new ones.
- With the panel gone, the reader cannot see or test the guard on screen. Its behaviour is shown by `tests/guard.test.ts`.
