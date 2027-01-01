import React from 'react'
import { Loans, LoanForm, LoanDetail } from '../src/loans'
import { HoldingsView } from '../src/HoldingsView'
import { Importer } from '../src/import'
import {
  AccountForm,
  Accounts,
  Allocations,
  Reconciliation,
  Transactions,
  Verify,
} from '../src/overview'
import { Audit, Backup, Cloud, Security, Settings } from '../src/settings'
import { Directory, EntryDetail, TransactionForm } from '../src/transactions'
import { params, Screen, T } from '../src/ui'
const pages: Record<string, React.ComponentType> = {
  accounts: Accounts,
  banks: () => <Accounts storage />,
  detail: () => <Transactions detail />,
  account: AccountForm,
  transactions: Transactions,
  settings: Settings,
  cloud: Cloud,
  security: Security,
  backup: Backup,
  audit: Audit,
  reconcile: Reconciliation,
  verify: Verify,
  allocations: Allocations,
  holdings: HoldingsView,
  entry: EntryDetail,
  new: TransactionForm,
  contacts: Directory,
  loans: Loans,
  lend: LoanForm,
  loan: LoanDetail,
  repay: LoanForm,
  methods: Directory,
  import: Importer,
}
export default function Page() {
  const { page } = params()
  const Current = pages[page]
  return Current ? (
    <Current />
  ) : (
    <Screen title="Ledger">
      <T>Page unavailable</T>
    </Screen>
  )
}
