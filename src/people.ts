import {
  Account,
  Book,
  Change,
  Destination,
  Entry,
  Listing,
  Loan,
  accounts,
  balance,
  day,
  ensure,
  journal,
  leg,
  maskedAccount,
  remaining,
  reserved,
  validDate,
} from './book'

export function byName(b: Book, name: string) {
  const key = name.trim().toLowerCase()
  return key ? b.contacts.find((c) => c.name.trim().toLowerCase() === key) : undefined
}
export function belongsTo(e: Entry, contact: Listing) {
  return e.contact
    ? e.contact === contact.id
    : !!e.party && e.party.trim().toLowerCase() === contact.name.trim().toLowerCase()
}

// Read the contact's destination list from the event log. Older sends work
// immediately, without editing the encrypted vault or uploading a backfill.
export function destinations(b: Book, contact?: Listing) {
  const saved: Destination[] = []
  if (!contact) return saved
  const seen = new Set<string>()
  function add({ receiverBank, receiverAccount }: Destination) {
    if (!receiverBank && !receiverAccount) return
    const key = JSON.stringify([receiverBank?.trim().toLowerCase(), receiverAccount?.trim()])
    if (seen.has(key)) return
    seen.add(key)
    saved.push({ receiverBank, receiverAccount })
  }
  for (let i = b.entries.length - 1; i >= 0; i--) {
    const e = b.entries[i]
    if (
      e.kind === 'withdrawal' &&
      e.rememberReceiver !== false &&
      !b.reversed.has(e.id) &&
      belongsTo(e, contact)
    )
      add(e)
  }
  add(contact)
  return saved
}
export function destinationLabel(x: Destination) {
  return [x.receiverBank, x.receiverAccount && maskedAccount(x.receiverAccount)]
    .filter(Boolean)
    .join(' · ')
}

export type Person = { id: string; name: string; contact?: Listing; owner?: Account }
// A standalone contact is not an account. Match by a previous loan or the
// distinct owner name. Show the actual posting accounts before confirmation.
export function people(b: Book) {
  const links = new Map<string, string>()
  for (const x of b.loans.values()) {
    if (b.reversed.has(x.id)) continue
    links.set(x.lenderContact, x.lender)
    links.set(x.borrowerContact, x.borrower)
  }
  const owners = accounts(b, 'owner').filter((a) => !a.archived)
  const list: Person[] = b.contacts.map((contact) => {
    const linked = links.get(contact.id)
    const owner = owners.find((a) =>
      linked ? a.id === linked : a.name.trim().toLowerCase() === contact.name.trim().toLowerCase(),
    )
    return { id: 'contact/' + contact.id, name: contact.name, owner, contact }
  })
  for (const owner of owners) {
    if (!list.some((x) => x.owner?.id === owner.id))
      list.push({ id: 'owner/' + owner.id, name: owner.name, owner })
  }
  return list.sort((a, b) => a.name.localeCompare(b.name))
}
export function loansFor(b: Book, filter: { contact?: string; owner?: string } = {}) {
  return Array.from(b.loans.values())
    .filter(
      (l) =>
        (!filter.contact ||
          l.borrowerContact === filter.contact ||
          l.lenderContact === filter.contact) &&
        (!filter.owner || l.borrower === filter.owner || l.lender === filter.owner),
    )
    .reverse()
}
export function contactName(b: Book, id: string) {
  return b.contacts.find((c) => c.id === id)?.name ?? 'Unknown contact'
}
export function loanTitle(b: Book, l: Loan) {
  return contactName(b, l.lenderContact) + ' → ' + contactName(b, l.borrowerContact)
}
type Terms = { amount: bigint; date: string; note: string; storage?: string }
function postingTime({ amount, date }: Terms) {
  const now = new Date()
  ensure(validDate(date) && date <= day(now), 'Choose a date up to today')
  ensure(amount > 0n, 'Enter a positive amount')
  return (date === day(now) ? now : new Date(date + 'T12:00:00')).toISOString()
}
export const available = (b: Book, id: string) => balance(b, id) - reserved(b, id)

export function issueLoan(
  b: Book,
  lender: Person,
  borrower: Person,
  terms: Terms & { due?: string },
  uid: () => string,
) {
  const at = postingTime(terms)
  const from = lender.owner,
    to = borrower.owner
  ensure(
    from && to && from.id !== to.id && lender.id !== borrower.id,
    'Select two different people and ownership accounts',
  )
  ensure(
    !terms.due || (validDate(terms.due) && terms.due >= terms.date),
    'Choose a due date on or after the loan date',
  )
  ensure(terms.amount <= available(b, from.id), 'The lender has insufficient unallocated funds')
  const changes: Change[] = []
  function link(person: Person) {
    const contact = person.contact ?? byName(b, person.name)
    if (contact) return contact.id
    const id = uid()
    changes.push({ type: 'contact', id, name: person.name })
    return id
  }
  const lenderContact = link(lender),
    borrowerContact = link(borrower)
  ensure(lenderContact !== borrowerContact, 'Choose different lender and borrower contacts')
  changes.push(
    journal(uid(), 'owners', [leg(from.id, -terms.amount), leg(to.id, terms.amount)], {
      at,
      note: terms.note.trim(),
      party: lender.name + ' → ' + borrower.name,
      ...(terms.storage ? { transferStorage: terms.storage } : {}),
      loan: {
        type: 'issue',
        date: terms.date,
        lenderContact,
        borrowerContact,
        ...(terms.due ? { due: terms.due } : {}),
      },
    }),
  )
  return changes
}
export function repayLoan(b: Book, id: string, terms: Terms, uid: () => string) {
  const at = postingTime(terms)
  const l = b.loans.get(id)
  ensure(l && remaining(b, l) > 0n, 'Select an open loan')
  ensure(terms.date >= l.date, 'Repayment cannot precede the loan')
  ensure(terms.amount <= remaining(b, l), 'Repayment exceeds the outstanding loan')
  ensure(terms.amount <= available(b, l.borrower), 'The borrower has insufficient unallocated funds')
  return journal(uid(), 'owners', [leg(l.borrower, -terms.amount), leg(l.lender, terms.amount)], {
    at,
    note: terms.note.trim(),
    party: contactName(b, l.borrowerContact) + ' → ' + contactName(b, l.lenderContact),
    ...(terms.storage ? { transferStorage: terms.storage } : {}),
    loan: { type: 'repay', loanId: id, date: terms.date },
  })
}
