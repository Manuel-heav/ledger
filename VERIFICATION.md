# Ledger 1.0.3 verification

- Installed the signed Android update (version code 4) over 1.0.2 on a disconnected Android 12 ARM64 emulator. The synthetic encrypted vault reopened with its earlier entries and the same 1,000.20 ETB balance. The signing certificate and configured project were unchanged.
- Tapped the lowest Send field with the software keyboard enabled. Verified that it moved above the keyboard, scrolling stayed available, and Save was accessible. Entered a receiver account starting with zeros, checked masking and reveal, then reopened Edit and verified the original value.
- Type checking, 16 automated tests and the three Android test stages passed. A local PostgreSQL test confirmed payment metadata round-trips through the existing journal and batch tables with duplicate retry protection. No production reads, writes or schema changes were needed for these tests.
- Test on a physical device with your preferred keyboard if its sizing differs from the emulator.

## Ledger 1.0.2 verification

Installed the signed APK for version code 3 over 1.0.1 on an Android 12 ARM64 emulator. Both packages used the same signing certificate. Android's screenshot action previously captured a blank app window. After the update it captured the visible dashboard. The bundled Supabase client settings matched the existing configuration. TypeScript and all 15 automated tests passed.

## Earlier verification for 1.0.1

The signed release uses package `app.ledgerprivate.mobile`, version code 2, minimum Android API 24 and target API 36. It contains arm64-v8a and armeabi-v7a libraries. Android Build Tools verified the v2 signature. The embedded client settings matched the private deployment. Build your own APK to connect to your project.

## Hosted deployment

The hosted tests used a separate free Supabase project. All four migrations ran successfully. Each of the six ledger tables has row-level security, a per-login read policy and no direct client modification privileges. Anonymous clients cannot read the tables or execute the write function. Receipts use a private bucket with per-user insert and read policies.

### Offline recovery on the signed Android build

| Step | Observed result |
| --- | --- |
| Install over 1.0.0, then sign in | The synthetic device vault held 146,770.70 ETB. The separate hosted vault loaded 1,200.00 ETB. |
| Disable emulator Wi-Fi and mobile data | Android reported no active default network. |
| Receive 46.37 ETB | The app showed 1,246.37 ETB and one pending change. The server still held four batches. |
| Restart the app while offline | The same vault, 1,246.37 ETB and one pending change remained available. |
| Restore connectivity, then sync again | The app showed zero pending and five total batches. The server recorded exactly one 46.37 ETB deposit. Both ownership and storage totaled 124,637 santim. The signed debit sum was zero. |
| Sign out | The device vault still held 146,770.70 ETB. No test login remained active. |

### Additional checks

| Area | Result |
| --- | --- |
| Hosted Auth and Storage | Two temporary, confirmed test identities signed in through the public client. A second user could neither read the first user's journal nor download or upload in that user's receipt directory. The owner could upload and read the test object. |
| Hosted writes | Direct writes were denied. A malformed multi-entry batch rolled back. Duplicate submissions, a concurrent write, a stale revision and a lost response recovered without double posting. A 1,199.99 ETB verification against the 1,200.00 ETB book left the book unchanged. |
| Cleanup | The initial Auth deletion exposed an ordering conflict between two cascading foreign keys. Migration four defers the checks until commit. A regression test confirms that removing an individual referenced account still fails. The two disposable identities were then deleted. All six hosted ledger tables and the receipt bucket had zero rows or objects. The temporary object cleanup policy was removed. |
| TypeScript and tests | Type checking and all 15 automated tests passed, including execution of all four migrations in PGlite. The earlier local Supabase integration run also passed with two accounts. |
| Accounting and reconciliation | Exact ETB parsing, independent openings, transfers, splits, fees, corrections, reversals, allocations, archives and 400 mixed events passed. Opposite discrepancies remained visible even when their sum was zero. |
| Import and reporting | Text, CSV, Excel, duplicate warnings, statement matching, HTML escaping and an Excel round trip passed. |
| Android emulator | All three fresh-install phases passed on API 31 ARM64. Tests covered creating accounts, receiving, sending, verifying balances, both transfer types, a split fee-bearing payment, reversal, reopening, imports, edits, exports and PIN locking. |
| Sharing | Tests checked PDF and XLSX file signatures and intercepted both Android share intents. No statements were sent. |
| Preview | Nine Android captures use synthetic records. Embedded images matched their original PNGs. Screen navigation, shortcuts, zoom and horizontal layout passed in a browser at widths of 320, 390 and 1,380 pixels. |

## Reconciliation example

The device test received 1,200.25 ETB and sent 200.05 ETB. Checking the resulting 1,000.20 ETB against 999.00 ETB reported a −1.20 ETB difference without changing the book. Moving 500 ETB between locations then moving 150 ETB between owners preserved the 1,000.20 ETB system total. A 100 ETB split payment and a 1.25 ETB fee left 433.95 and 465.00 ETB in the two locations. A reversal restored the previous balance.

## Remaining checks

The app requires at least 12 characters for new passwords. Supabase's [leaked-password protection](https://supabase.com/docs/guides/auth/password-security) requires a paid plan and remains disabled. Hosted login was tested with temporary confirmed accounts. The automated tests did not exercise an external email inbox. [Default Supabase mail](https://supabase.com/docs/guides/auth/auth-smtp) is limited to the project team.

Physical biometric sensors, 32-bit hardware, external file providers, real sharing recipients, phone receipt capture and a full backup restore on a second device still need acceptance testing. The offline test covered a restart during a network outage. It did not simulate a prolonged outage beyond token expiry. These checks do not constitute an independent security audit.
