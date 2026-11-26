# Ledger backend

Use a dedicated project. Keep privileged credentials out of the app, source archive and version control.

## Schema history

| Migration | Purpose |
| --- | --- |
| [Ledger](migrations/20261230173431_ledger.sql) | Six ledger tables, independent ownership and storage accounts, per-login RLS, atomic writes, read policies and a private receipts bucket. |
| [API permissions](migrations/20261230173433_harden_ledger_api.sql) | Public caller-rights wrapper, private write function and lookup indexes. |
| [Verification identity](migrations/20261230173509_verification_identity.sql) | A distinct UUID for every manual check. |
| [Cascade checks](migrations/20261230174218_defer_cascade_checks.sql) | Check posting and reversal references at commit so a whole Auth identity can be removed without permitting orphaned postings. |

The Supabase Auth UUID identifies the login that controls a vault. Each vault can contain many financial owners and many storage accounts. A bank account or an owner does not need an Auth login. The public `post_batch` function accepts the batch and expected revision. The internal write function derives the calling user from the session, validates the postings and serializes writes within that user's vault. Keep `ledger_private` outside the schemas exposed by PostgREST.

## Deployment

For an empty Supabase project, enable email/password signup with email verification. In Authentication → URL Configuration, set [Site URL](https://supabase.com/docs/guides/auth/redirect-urls) to an HTTPS page you control before allowing signups. The default localhost address produces a browser connection error after confirmation on a phone.

The [confirmation page](../docs/confirmation.html) is a standalone template for a dedicated Ledger deployment. Serve it over HTTPS without analytics, external scripts or request query logging. Use the exact URL of that page for Site URL. The page clears the address bar and opens Ledger through a fixed link without passing credentials. Sign in to the app with the password you chose. Never log or forward a confirmation URL. If a confirmation already landed on localhost, try signing in before requesting another email.

Review your email delivery settings. From the repository root, link the intended project, review the pending changes and apply the migrations in order.

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push --dry-run
supabase db push
```

Use the project URL and publishable key in the client as described in the [build guide](../README.md). Confirm that the receipts bucket is private, all six public tables have RLS enabled and only signed-in users can invoke the write function. Add migrations for future changes and retain the original migration names.

## Testing

Use `npm test` for isolated PostgreSQL and accounting checks. Follow the [local integration instructions](../README.md#verification-and-maintenance) for the Docker stack.

The hosted test in [hosted.integration.ts](../tests/hosted.integration.ts) writes synthetic data. Run it only against a dedicated test project with two previously confirmed, empty, disposable Auth users. Use `@example.invalid` addresses. Provide a private JSON array of two objects with `id`, `email` and `password` fields. Use a test environment file with only the project's client URL and publishable key. The test verifies an upload and then deletes that single test object. For this test alone, grant a temporary DELETE policy on storage.objects restricted to the first test UUID, the receipts bucket and the exact path `<first-uuid>/qa-private-proof.jpg`. The shipped migrations grant no such delete policy.

```sh
LEDGER_TEST_USERS=.local/test-users.json node --env-file=.local/test-project.env --import tsx --test tests/hosted.integration.ts
```

After the run, verify the temporary object is gone, remove the test-only policy, remove the two disposable users and discard their credentials. Clean up receipt objects using the Storage API before deleting a test identity. The test is excluded from the default suite. See [verification notes](../VERIFICATION.md) for the signed APK recovery drill.
