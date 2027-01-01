import * as XLSX from 'xlsx'
import {
  Account,
  Book,
  change,
  day,
  describe,
  ensure,
  format,
  entryLabel,
  maskedAccount,
  parse,
  report,
  validDate,
} from './book'
export type Raw = { amount: string; date: string; note: string; ref: string; review: boolean }
export function plain(input: string): Raw[] {
  return input
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((line) => {
      const date = line.match(/\b\d{4}-\d\d-\d\d\b/)?.[0] ?? ''
      const rest = line.replace(date, '').trim()
      const part = rest.match(/^([+-]?\s*[\d,.]+[kKmM]?)(?:\s+|$)(.*)$/)
      const note = part?.[2] ?? rest
      return { amount: part?.[1] ?? '', note, date, ref: '', review: !!note }
    })
}
export function sheet(data: string, base64: boolean): Raw[] {
  const book = XLSX.read(data, {
    type: base64 ? 'base64' : 'string',
    raw: true,
    cellFormula: false,
    cellHTML: false,
    dateNF: 'yyyy-mm-dd',
    sheets: 0,
  })
  const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
    dateNF: 'yyyy-mm-dd',
  })
  const header =
    rows[0]?.map((s) =>
      s
        .trim()
        .toLowerCase()
        .replace(/[^a-z]/g, ''),
    ) ?? []
  function column(...names: string[]) {
    return header.findIndex((s) => names.includes(s))
  }
  const value = column('amount', 'amountetb', 'value', 'openingbalance', 'signedamount'),
    credit = column('credit', 'deposit', 'received'),
    debit = column('debit', 'withdrawal', 'sent'),
    date = column('posted', 'date', 'transactiondate', 'valuedate'),
    text = column('note', 'memo', 'description', 'details', 'purpose', 'narration', 'party'),
    ref = column('reference', 'ref', 'referencenumber')
  ensure(value >= 0 || credit >= 0 || debit >= 0, 'Use an Amount column, or Debit and Credit columns.')
  return rows.slice(1).map((row) => {
    const v = (i: number) => String(row[i] ?? '').trim()
    let amount = v(value),
      d = v(date)
    if (value < 0) {
      try {
        const c = parse(v(credit) || '0'),
          w = parse(v(debit) || '0')
        ensure(c >= 0n && w >= 0n && (!c || !w), 'Ambiguous credit or debit')
        amount = format(c - w, false)
      } catch {
        amount = ''
      }
    }
    return {
      date: d,
      note: v(text),
      amount,
      ref: v(ref),
      review: !v(text) || (!amount && !!(v(credit) || v(debit))),
    }
  })
}
export function inspect(rows: Raw[], b: Book, storage: string, mode: string) {
  const duplicates = new Set<string>(),
    matched = new Set<string>()
  return rows.map((r) => {
    let n = 0n,
      match: string | undefined
    const issues: string[] = []
    try {
      n = parse(r.amount)
      ensure(n !== 0n, 'Zero amount')
    } catch {
      issues.push('Check amount')
    }
    if (!validDate(r.date) && mode !== 'opening') issues.push('Use YYYY-MM-DD')
    const code = r.date + '|' + String(n) + '|' + r.note.toLowerCase()
    const existing = b.entries.filter(
      (e) =>
        !b.reversed.has(e.id) &&
        e.kind !== 'reversal' &&
        day(e.at) === r.date &&
        change(e, storage) === n,
    )
    const duplicate =
      duplicates.has(code) ||
      (mode !== 'statement' && existing.length > 0) ||
      (!!r.ref && b.refs.has(r.ref.trim().toLowerCase()))
    duplicates.add(code)
    if (mode === 'statement') {
      const possible = existing.filter((e) => !matched.has(e.id) && (!r.ref || r.ref === e.ref))
      if (possible.length === 1) {
        match = possible[0].id
        matched.add(match)
      }
    }
    return { issues, duplicate, match, n }
  })
}
export function statementGrid(b: Book, a: Account, from: string, to: string) {
  ensure(!from || !to || from <= to, 'Start date must come first')
  const r = report(b, a.id, from, to)
  const grid = [
    ['LEDGER', a.side === 'owner' ? 'Ownership statement' : 'Storage statement', 'ETB'],
    ['Account', a.name, a.institution, a.mask ? '•••• ' + a.mask : ''],
    ['Period', (from || 'Beginning') + ' — ' + (to || 'Latest')],
    ['Opening', format(r.start)],
    ['Received', format(r.received)],
    ['Sent', format(r.sent)],
    ['Closing', format(r.closing)],
    [
      'Date',
      'Type',
      'Owner',
      'Storage',
      'Counterparty',
      'Purpose',
      'Method',
      'Reference',
      'Net ETB',
      'Balance ETB',
    ],
    ...r.rows.map(({ e, delta, running }) => [
      day(e.at),
      entryLabel(e),
      describe(b, e, 'owner'),
      describe(b, e, 'storage'),
      [e.party, e.receiverBank, e.receiverAccount && maskedAccount(e.receiverAccount)]
        .filter(Boolean)
        .join(' · '),
      e.note,
      e.method,
      e.ref,
      format(delta),
      format(running),
    ]),
  ]
  return grid
}
export function workbook(grid: string[][]) {
  const book = XLSX.utils.book_new(),
    ws = XLSX.utils.aoa_to_sheet(grid)
  ws['!cols'] = [16, 27, 24, 28, 22, 32, 20, 17, 20, 22].map((wch) => ({ wch }))
  ws['!autofilter'] = { ref: 'A8:J' + grid.length }
  XLSX.utils.book_append_sheet(book, ws, 'Statement')
  return XLSX.write(book, { type: 'base64', bookType: 'xlsx', compression: true }) as string
}
const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export function html(grid: string[][]) {
  const g = grid.map((row) => row.map(escape))
  return `<!doctype html><html><head><meta charset="utf-8"><style>
 @page{size:A4 landscape;margin:12mm}body{font:12px sans-serif;color:#15352d}
 h1{margin:0;font-size:25px} header{display:flex;justify-content:space-between;border-bottom:3px solid #197659;padding:15px 0}
 section{display:flex;gap:12px;margin:20px 0}article{flex:1;padding:15px;background:#e7f2ec;border-radius:9px}
 strong{display:block;font-size:17px;margin-top:6px}table{width:100%;border-collapse:collapse;table-layout:fixed}
 td,th{padding:8px 5px;text-align:left;font-size:10px;border-bottom:1px solid #dde7e1;overflow-wrap:anywhere}th{background:#175745;color:white}tr{break-inside:avoid}
 td:nth-last-child(-n+2),th:nth-last-child(-n+2){text-align:right;width:11%}footer{margin-top:18px;color:#637670}
 </style></head><body><header><div>LEDGER &nbsp; / &nbsp; ${g[0][1]}<h1>${g[1].slice(1).join(' ')}</h1></div><div>${g[2][1]}<br>All amounts in ETB</div></header>
 <section>${g
   .slice(3, 7)
   .map((r) => '<article>' + r[0] + '<strong>' + r[1] + '</strong></article>')
   .join('')}</section>
 <table><thead><tr>${g[7].map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${g
   .slice(8)
   .map((r) => '<tr>' + r.map((x) => '<td>' + x + '</td>').join('') + '</tr>')
   .join('')}</tbody></table>
 <footer>Ledger · ${g.length - 8} entries · Transfers and reversals are shown as posted.</footer></body></html>`
}
