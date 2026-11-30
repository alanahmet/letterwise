# 6. Keep routing policy in Remote Config and protect the endpoint with App Check

- Status: Accepted
- Date: 2026-11-29

## Context

The cloud model name and limits change faster than releases, and a public demo with a cloud model behind it invites abuse. Firebase AI monitoring does not cover on-device calls.

## Decision

- **Remote Config** holds the cloud model name, the on-device chunk size and a `cloud_enabled` kill switch.
- **App Check** with reCAPTCHA Enterprise protects the AI Logic endpoint; the debug provider is used only by the dev server, and the build fails if the debug token would end up in the output.
- **Anonymous Authentication** means nobody needs an account.
- **Firestore** stores a routing log per visitor: task, mode, source, size and timing, never content.

## Consequences

- The cloud step can be switched off or moved to another model without a deploy.
- Automated browsers may be scored as bots by reCAPTCHA and refused.
- The routing log gives numbers for on-device calls that the built-in monitoring lacks, without storing any letter text.
