# captain staging load tests

Use the shared 100M MAU architecture plan in https://github.com/ali8102000/mamnoon/pull/78.

This test is a conservative GET-only baseline against a dedicated, isolated staging endpoint. It refuses non-staging mode and blocks the current Mamnoon production project URL. It is not a user-journey, dispatch, GPS fan-out, payment replay, or 100M-user simulation.

Do not run without an approved staging endpoint. No staging Supabase project or paid resource is created by this change.
