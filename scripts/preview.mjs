// Package captured Android screens for private, offline viewing.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
mkdirSync('artifacts', { recursive: true })
const png = (path) => 'data:image/png;base64,' + readFileSync(path).toString('base64')
const screens = [
  [
    'dashboard',
    'Dashboard',
    'See the total held across all locations and each person’s share. The alert points to a cash count that needs review.',
  ],
  [
    'owners',
    'Ownership accounts',
    'Alex owns 38,620.70 ETB and Sam owns 108,150.00 ETB. Their funds can share a bank account or be allocated to specific locations.',
  ],
  [
    'banks',
    'Banks & Wallets',
    'Cash and CBE Savings hold 146,770.70 ETB together. Each location shows its own book balance and the last amount you checked.',
  ],
  [
    'owner',
    'Owner statement',
    'Follow Alex’s running balance, filter by date and share a PDF or Excel statement. Each entry identifies where the money moved.',
  ],
  [
    'transactions',
    'Transactions',
    'Search across owners and locations. Reversing a payment keeps both the original entry and its reversal in the history.',
  ],
  [
    'payment',
    'Split payment',
    'Alex pays 2,000 ETB. Savings covers 450 ETB and Cash covers the remaining 1,550 ETB. This example shows the form before saving.',
  ],
  [
    'reconcile',
    'Reconciliation',
    'Both books total 146,770.70 ETB. The cash count falls short by 1.20 ETB. Ledger flags the difference and leaves both books unchanged.',
  ],
  [
    'settings',
    'Settings',
    'Start in a device-only vault. Sign in under Cloud sync to use your hosted vault, or open App lock to set up a PIN and biometrics.',
  ],
  [
    'dark',
    'Dark mode',
    'The same ledger in dark mode. The eye beside Total funds held lets you conceal amounts when someone else can see your screen.',
  ],
].map(([id, title, copy]) => ({ id, title, copy, src: png('docs/screens/' + id + '.png') }))
const template = readFileSync('scripts/preview.html', 'utf8')
writeFileSync(
  'artifacts/Ledger-preview.html',
  template.replace('ICON_PNG', png('assets/icon.png')).replace('SCREEN_DATA', JSON.stringify(screens)),
)
