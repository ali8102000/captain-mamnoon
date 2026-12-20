# Provider app scale readiness

This repository owns the provider-side Mamnoon app. The shared 100M MAU target architecture and four-app migration inventory are maintained in the customer repository's scale foundation PR:

https://github.com/ali8102000/mamnoon/pull/78

## Local safeguards

- Keep provider identity scoped by both `provider_id` and the selected `provider_role`.
- Preserve role independence; do not silently convert a user's active role.
- Offer recovery and acceptance must use the selected role, validate offer expiry and current eligibility, and rely on atomic database RPCs.
- Keep GPS presence and trip tracking bounded; do not write every location callback as durable history.
- Do not change JKS files, upload keys, signing certificates, production secrets, or Play Console settings as part of scale work.

## Load test

The manual workflow `Mamnoon provider staging load test` is a low-level read-only API baseline. It requires a separately isolated staging endpoint, refuses the current Mamnoon production project URL, and is not a complete dispatch/GPS simulation or a 100M-user certification.

No staging project is created by this repository change. Do not run the workflow until a staging endpoint is approved and available. No paid Supabase resource is created here.

## Shared database migration ownership

All four Mamnoon apps use the same Supabase production database. Dispatch/acceptance SQL is therefore maintained once in the canonical customer repository migration, not copied or independently applied from each app repository. Track the reviewed migration and its validation in:

https://github.com/ali8102000/mamnoon/pull/78

Provider app changes in this repository remain client-side role isolation and regression coverage. Do not apply duplicate SQL migrations from this repository.
