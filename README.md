<img src="assets/icon.png" width="64" alt="" />

# Ledger for Android

Ledger tracks **who owns the money** and **where it is held** in Ethiopian birr. Several people can share a bank account, and one person's money can be spread across banks, mobile wallets and cash.

The app starts at **0.00 ETB** with an empty encrypted local vault. Cloud sync is optional.

[Build the APK](#build-and-run) · [Set up Supabase](supabase/README.md) · [Review the accounting rules](#accounting-rules) · [Test results](VERIFICATION.md)

<p>
  <img src="docs/screens/dashboard.png" width="30%" alt="Dashboard showing money held and each owner's balance" />
  <img src="docs/screens/banks.png" width="30%" alt="Bank and cash balances with the last manual checks" />
  <img src="docs/screens/reconcile.png" width="30%" alt="A cash discrepancy shown separately from the balanced books" />
</p>

The [Android screenshots](docs/screens) use fictional records. For an offline tour, run `node scripts/preview.mjs` and open `artifacts/Ledger-preview.html` in a browser.

## First use

Ledger allows Android screenshots and screen recording from version 1.0.2. Use the eye icon to hide balances and review other visible details before sharing. The optional app lock still applies when you leave the app.

1. [Build the APK](#build-and-run) and install `artifacts/Ledger.apk` on an ARM Android device. Verify the checksum from the project root with `shasum -a 256 -c artifacts/Ledger.apk.sha256`.
2. Open **Settings → App lock**. Choose a 6–12 digit PIN and optionally enable strong device biometrics. Make a private backup before relying exclusively on this device.
3. Create one owner per person, including yourself, in **Accounts**. Set initials, a color and any opening amount. Under **Banks & Wallets**, add a location for each bank account, wallet or cash holding. Pick a default to speed up entry.
4. Enter starting balances on each side once. For example, if two people own 700 and 300 while one bank holds 1,000, create three openings. Do not also record those opening amounts as deposits. The difference appears in **Reconciliation** until both sides are complete.
5. Tap **Receive**, **Send** or the center plus. The current owner and location are shown before saving. If you have no locations, a quick receipt or payment offers Cash and explains that saving creates it. Choose **Add bank, wallet or cash** first to use another location.
6. Open a transaction to inspect each posting or reverse it with a reason. Edits commit an exact reversing journal and a replacement in one batch. Account names and archive actions are versioned. Opening amounts can be reversed and recorded again through the Opening import.
7. Review each bank under **Reconciliation**. A manual check stores the actual amount and the expected book amount at that time. The displayed gap compares the last actual amount with the current book. Check again after new transactions. Separate bank differences may cancel in the overall total.
8. Open any account, choose optional start and end dates, and share a PDF or Excel statement. The text filter narrows your screen. Exports include the entire selected period. Use Android's share sheet to choose a recipient.

## Where each person’s money is held

Open **Accounts → a person → Holdings by account**. You can also open an owner from the dashboard, or use a contact with a matching ownership account. The selector switches owners. Each row shows that person’s share in one bank account, wallet or cash location. Account nicknames and the last four digits distinguish accounts at the same bank. The list includes archived and zero-balance locations.

Open **Banks & Wallets → a location → Holdings by owner** to see the same amounts from the other direction. The amounts follow the current books, including pending local entries. A manually verified balance or a recipient’s external bank details cannot change them.

Tap a row for its breakdown.

- **Reserved** shows the existing owner-specific fund allocation. It counts once, even if the same deposit appears in the transaction history.
- **From transactions** follows the linked owner and location on deposits, withdrawals, split payments, corrections and fees. Reversals cancel the original links. Transfers with a selection track the specified owner or location. Pooled transfers carry only amounts identifiable from their source. For example, moving funds out of a bank holding only Alex’s money follows Alex to the destination. A loan or owner transfer can leave the location uncertain.
- **From balances** shows the additional minimum implied by the other account balances. This calculation runs only when both books match and all balances are nonnegative. For example, if Alex owns 800 ETB and only 300 ETB is held outside Savings, at least 500 ETB must be in Savings.

**Unassigned** is the remainder when the records do not determine a unique split. When this is positive, each row gives a minimum. A zero in that row means no amount can be placed there with certainty. The assigned rows and the remainder add up to the selected account’s balance. A negative balance appears as a deficit.

Viewing holdings does not move or lock money. To explicitly reserve known funds, open a row and choose **Manage allocation**. This uses the existing allocation rules, which restrict spending until the reservation is reduced or released. The screen recalculates after changes without updating historical entries.

## Choosing whose money moves and where it stays

- **Transfer → Bank transfer → Whose money?** Select the owner. Moving 120 ETB of Alex’s funds from Cash to Savings moves exactly that share between locations. Alex’s total ownership stays the same.
- **Transfer → Owner transfer → Bank, wallet or cash** Select where the money stays. Transferring 70 ETB from Alex to Sam in Savings reduces Alex’s share there by 70 ETB and increases Sam’s by the same amount. The Savings book balance stays the same.
- **Loans → New loan** Select where the lender’s money is held. **Record repayment** suggests the original location if it is still active. You can select a different location for each repayment. The selected location is recorded with that transaction.

Keep **Pooled** when no owner or location is known. This preserves the earlier transfer rules. Previous transfers are never assigned a new owner or location by the update. Use **Edit transaction** with a reason to correct a regular transfer. Loans and repayments retain their reversal workflow.

**Available here** excludes reservations. If an amount is marked **Up to**, it includes unassigned funds that could belong to this owner at this location. Selecting the pair confirms the amount used from that pool. Funds linked to other people or locations cannot be used for the selected transfer. Use **Manage allocation** to review reserved money. Fees are separate and initially use the selected owner and source location. You can change the fee accounts under **Details, fees & receipt**.

The choice is kept with the journal entry, including in backups and sync. Transaction details, search and the owner and storage columns of statements show the selection. Install 1.3.0 on every device for consistent holdings. Earlier versions ignore these optional choices.

## Entering payments

Version 1.0.3 keeps the active field in view as the Android keyboard opens. You can scroll to the next field or tap Save while typing.

In **Send**, add **Receiver bank** and **Receiver account** independently if needed. An account number is text, so leading zeros, spaces and letters survive. These fields describe the external destination only. They never add an account, change postings or initiate a transfer. The transaction detail masks the account until you tap **Show account**. PDF and Excel statements mask it, too. Search and **Edit transaction** use the complete details. Synced journals and complete backups include the full values. Keep them private.

### Saved receivers

In **Send**, select a saved contact or enter a recipient name. Enter the bank and account once and leave **Remember these details in Contacts** on. The next time you choose the contact, Ledger fills in the latest saved details. Check them before saving, especially when two people have similar names. For multiple destinations, use **Saved accounts**. Turning off the switch keeps that payment’s details in its own history and excludes them from future suggestions.

You can also add a contact and receiver details under **Settings → Contacts**. Open a contact to reveal the account number or tap **Send money**. Ledger picks up details from existing named payments without rewriting them. Reversed sends are excluded. Each payment retains its own snapshot.

## Loans between owners

1. Tap **Loans → New loan** on the dashboard. Or open a contact, tap **Loans**, then choose **Lend** or **Borrow** from that person’s perspective.
2. Choose the lender and borrower. Ledger suggests ownership accounts using previous loans or matching names. If a contact needs an account, select one or create it. Check the two ownership accounts shown before confirming.
3. Enter the principal, date and optional due date and note. The principal moves from the lender’s available balance to the borrower’s. Bank, wallet and cash balances stay unchanged. **Do not enter a second owner transfer for the same loan.**
4. Open the loan and choose **Record repayment**. Enter a partial payment or **Use remaining amount** to settle it. A repayment moves ownership back to the lender. Both actions require sufficient unallocated funds.
5. Check each person’s **Owed to this person** and **This person owes** totals. Opposite-direction loans stay separate. If you made a mistake, open the transaction in the loan history and reverse it with a reason. Reverse any repayments before reversing the loan.

For example, if Alex lends Sam 500 ETB and Sam repays 125.25 ETB, the loan shows 374.75 ETB outstanding. This is principal only. The loan records a change to funds you manage inside Ledger. It does not send money through a bank, calculate interest or convert old transfers into loans.

Install the current release over the existing app on all devices before using loans. Keep the app installed to preserve the encrypted vault and pending changes. Older versions display these postings as ordinary owner transfers. The update uses the existing journal format and requires no data migration.

## Accounting rules

| Operation | Ownership | Storage |
| --- | --- | --- |
| Receive or send | One owner increases or decreases | The same net amount across locations |
| Owner transfer | Move between owners | Unchanged |
| Loan or repayment | Lender to borrower, or back on repayment | Unchanged |
| Bank transfer | Unchanged | Move between locations |
| Fee | Deduct from the selected owner | Deduct from the selected location |
| Correction | Signed adjustment with a reason | Equal signed adjustment |
| Opening | The selected account only | The selected account only |
| Verification or statement review | Unchanged | Unchanged |

An optional transfer fee is a separate pair of postings in the same journal. In a split payment enter the full amount and amounts charged to additional locations. The primary account covers the remainder. Balances can go negative to preserve the book faithfully. An explicit allocation reserves funds for a particular owner and location. Release or reduce that allocation before an operation would consume it. Unallocated balances are pooled.

`src/book.ts` implements the local journal. Monetary values use decimal strings of integer santim in JSON, BigInt for calculations and integral PostgreSQL numeric columns. Storage is debit-normal and ownership is credit-normal. Each opening offsets an internal clearing account excluded from both displayed totals. Balanced postings keep later transactions from masking opening differences. The dashboard counts unreversed external receipts and payments plus fees. Statements show gross movements for that particular account, including transfers and reversals. The statement opening includes account openings and earlier activity. The audit trail records when edits were made, even for backdated entries.

## Import and review

Use **Settings → Import records**. Plain text accepts signed amounts, thousands separators, K/M suffixes, a description and an optional ISO date. For example, `-249,000 Market 2026-10-17`. Missing dates are flagged. Set them explicitly in the preview. The importer never infers a person, year or bank from a description. Imported dates are saved at noon in the device's local zone. Use one owner and location per batch.

CSV, XLS and XLSX use the first worksheet and column headings. See [example CSV](examples/statement.csv). Supply Date, Amount, Description and optionally Reference. Separate Debit and Credit columns are supported. Use unambiguous YYYY-MM-DD dates and avoid rounded spreadsheet display formats. Check every row before committing. References identify unique active records throughout a vault. The **Opening** mode imports one opening at a time.

**Match bank statement** checks the selected location, signed amount, local date and optional reference. Only a unique unused book match is linked within a review. A saved review never changes balances. Unmatched rows are retained in the review and can open a prefilled entry for you to check. Saved reviews remain historical snapshots. A new review reflects later corrections. There is no direct connection to a bank.

## Cloud sync

Deploy the [four database migrations](supabase/README.md) to your own project and configure the client. A single login manages multiple ownership and storage accounts.

1. For cloud use, open **Settings → Cloud sync** before creating records. Enter the email associated with your Supabase organization membership and choose a unique Ledger password with at least 12 characters. Tap **Create account**. Your Ledger login is separate from your Supabase dashboard login.
2. Follow the email confirmation link, then return to Ledger and tap **Sign in**. Supabase's [default mail service](https://supabase.com/docs/guides/auth/auth-smtp) only sends to project team addresses. Use a custom SMTP provider if other addresses need to register. Do not grant project administration privileges to financial account holders.
3. Signing in opens a separate cloud vault. To bring over existing local data, choose **Copy device records to cloud** while the cloud vault is empty and online. The copy includes receipts. Signing out returns to the device-only vault.
4. Work offline after signing in. Reopen Ledger online and check **Settings → your email** for **0 pending** before switching devices. Use **Sync now** to retry. Keep pending records on the device until sync completes.

Supabase's [leaked-password protection](https://supabase.com/docs/guides/auth/password-security) requires Pro or higher. The 12-character rule is enforced by the app at signup.

The `post_batch` database function serializes concurrent writers per login. Repeating an identical batch returns the existing revision. New writes require the latest revision. A device pulls changes, revalidates its queue and retries when active. Incompatible edits stop synchronization. Review the warning before archiving pending changes and reloading the cloud version. That action saves the original history in a device-only recovery snapshot. Export it privately and re-enter desired changes. Uploading a receipt precedes its journal, so an interrupted upload can leave an unreferenced private object. Check all histories and pending devices before any storage cleanup.

## Build and run

Requirements include Node 22 or 24, Bun 1.3, JDK 17, Android SDK platform 36, Build Tools 36.0.0, platform tools, NDK 27.1.12297006 and CMake 3.22.1. Set `ANDROID_HOME` and `JAVA_HOME`. On macOS, `scripts/toolchain.sh` supports an optional project-local JDK under `.local/java17/Contents/Home`.

To bundle your Supabase client configuration, copy [.env.example](.env.example) to `.env.local`, then supply the URL and `sb_publishable_` key from the dashboard. Never put a secret or service-role key into this file or the app. A build without bundled settings offers setup under **Settings → Cloud sync**. The vault is bound to the first configured project. See [backend setup and tests](supabase/README.md) for a separate deployment.

```sh
bun install --frozen-lockfile
npm run typecheck
npm test
npm run build:apk
```

The build script prebuilds Expo Android, enables the shared NDK version, checks SQLCipher and signs the APK. Use a native build for development with `npm run android`. Expo Go lacks this SQLCipher configuration. Regenerate Android after changes to native plugins. A clean prebuild overwrites generated Android files. Preserve any manual native changes before regenerating. If building only one ABI, use `ABIS=arm64-v8a npm run build:apk`.

The release keystore and its password are stored separately from source in `.local/release.jks` and `.local/keypass` on the build machine. Back both up securely and keep them out of version control and distributions. Future updates must use the same signing key and a higher version code. Losing the key prevents in-place upgrades.

## Verification and maintenance

- `npm test` runs the accounting, holdings, saved receiver, loan, reconciliation, sync, import, statement and PostgreSQL tests. PGlite executes all migrations using minimal Auth and Storage fixtures. See [verification notes](VERIFICATION.md) for hosted and Android test results.
- With Docker and Supabase CLI 3.8, run `supabase start -x realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor` then `npm run test:local`. This separate integration test creates disposable local users and verifies live Auth, RPC, RLS and private object access. Set `SUPABASE_BIN` if the CLI is outside PATH. Use `supabase stop` when finished.
- `npm run test:device` uses an empty, disposable Android emulator named LedgerQA on port 5588. It installs the signed APK and a separate test-only instrumentation APK. Run it on a clean test vault. It creates synthetic records.
- Use **Backup & restore** regularly. A backup includes the selected vault's complete history, checks, contacts, allocations and receipt images. It omits login secrets, device settings, recovery snapshots and signing keys. Restoring requires an empty vault. Do a restore drill on a spare test profile. Never uninstall a local-only app without a verified backup.
- SQLCipher encrypts local history, receipts and session data with a device key held by Expo SecureStore. The app PIN is an access lock. Android backup is disabled. Shared JSON, statements and temporary sharing files are readable by the chosen recipient. Cloud records are protected by per-user access controls and are readable by the project's database administrators. Protect that account accordingly.
- Retain earlier migrations, add new migrations for later versions, and retest account isolation and restore before deploying. Audit the release on your intended Android hardware, including biometrics, before trusting it as the sole copy of financial records.

## History

The initial import groups an existing codebase into feature milestones. The November 2026 author dates show the reconstructed sequence. The commit timestamps record when the import was made.
