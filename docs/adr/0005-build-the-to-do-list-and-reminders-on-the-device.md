# 5. Build the to-do list and reminders on the device

- Status: Accepted
- Date: 2026-11-30

## Context

Understanding a letter is not the same as dealing with it. The reader needs to know which papers to prepare and by when, and to be reminded. Reminders usually mean an account, a server and push notifications, which would put the reader's tasks and dates in the cloud.

## Decision

The cloud lists the documents and steps; the device turns them into a task list (`src/lib/plan.ts`):

- A task gets a due date only if the device confirmed that date in the letter (ADR 0003). Otherwise it is due by the earliest confirmed deadline, or has no date.
- Reminders are a calendar file (`.ics`) with one event per deadline and alarms 7, 3 and 1 days before, so the reader's own calendar does the reminding.
- The list and its ticks are kept in the browser's local storage and shown again on the next visit.
- No calendar file is offered for a letter flagged as a possible scam.

## Consequences

- No account, no server and no notification permission are needed, and tasks never leave the device.
- The list lives in one browser; it does not follow the reader to another device.
- Reminders depend on the reader's calendar app honouring alarms in an imported file.
- Only the plan for the most recent letter is kept.
