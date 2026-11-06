import * as Picker from 'expo-document-picker'
import * as Files from 'expo-file-system/legacy'
import * as Print from 'expo-print'
import * as Sharing from 'expo-sharing'
import { Account, Book, ensure } from './book'
import { html, plain, sheet, statementGrid, workbook } from './exchange'
export async function readFile(backup = false) {
  const result = await Picker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true })
  if (result.canceled) return
  const a = result.assets[0]
  try {
    if (!backup) ensure(!a.size || a.size < 12 * 1024 * 1024, 'Select a statement under 12 MB')
    const binary = /\.xls[x]?$/i.test(a.name)
    const data = await Files.readAsStringAsync(a.uri, {
      encoding: binary ? Files.EncodingType.Base64 : Files.EncodingType.UTF8,
    })
    return { data, name: a.name, binary }
  } finally {
    if (a.uri.startsWith(Files.cacheDirectory!)) await Files.deleteAsync(a.uri, { idempotent: true })
  }
}
export async function readRows() {
  const f = await readFile()
  if (f) return f.binary || /\.csv$/i.test(f.name) ? sheet(f.data, f.binary) : plain(f.data)
}
async function share(uri: string, mimeType: string) {
  ensure(await Sharing.isAvailableAsync(), 'Android sharing is unavailable')
  try {
    await Sharing.shareAsync(uri, { mimeType, dialogTitle: 'Share Ledger file' })
  } finally {
    setTimeout(() => {
      Files.deleteAsync(uri, { idempotent: true }).catch(() => {})
    }, 600000)
  }
}
export async function shareReport(b: Book, a: Account, from: string, to: string, type: 'pdf' | 'xlsx') {
  const grid = statementGrid(b, a, from, to)
  if (type === 'pdf') {
    const file = await Print.printToFileAsync({ html: html(grid), width: 842, height: 595 })
    return share(file.uri, 'application/pdf')
  }
  const file = Files.cacheDirectory + 'Ledger-' + Date.now() + '.xlsx'
  await Files.writeAsStringAsync(file, workbook(grid), { encoding: Files.EncodingType.Base64 })
  return share(file, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
export async function shareBackup(json: string) {
  const file = Files.cacheDirectory + 'Ledger-backup-' + Date.now() + '.json'
  await Files.writeAsStringAsync(file, json)
  await share(file, 'application/json')
}
