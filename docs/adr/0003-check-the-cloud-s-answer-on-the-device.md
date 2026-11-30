# 3. Check the cloud's answer on the device

- Status: Accepted
- Date: 2026-11-30

## Context

A model can state a deadline that the letter does not contain, or change a date. The reader, by definition, struggles to read the letter and cannot easily catch this. A wrong deadline on official paperwork has real consequences.

## Decision

The cloud must return, for every deadline, step and document, the sentence of the letter it is based on. The device then checks, with plain text processing and no model (`src/lib/verify.ts`):

- that the quote is in the letter word for word, and
- that an exact date given by the cloud is the date written in that sentence, read in six languages.

A claim that fails is flagged and its calendar link is withheld. The explanation shows a count such as "6 of 6 facts found in your letter".

## Consequences

- A silent model error becomes a visible warning.
- The check is deterministic and covered by unit tests.
- A deadline expressed only as a period ("within one month") can be confirmed as a quote but not as an exact date, and is labelled as such.
- Date parsing covers six languages; a letter in another language gets quote checks only.
