import { formatINR } from './format'

/**
 * Exports without a library. Amounts are copied digit for digit from the
 * decimal strings the server sent, so a file always equals the report.
 */
export type CellType = 'text' | 'money' | 'number' | 'date'
export type CellValue = string | number | null | undefined

export interface Sheet {
  title: string
  /** Lines above the table: period, customer, time of creation. */
  notes?: string[]
  columns: { header: string; type: CellType }[]
  rows: CellValue[][]
  /** Total row; empty cells stay empty. */
  totals?: CellValue[]
}

/* CSV ------------------------------------------------------------------ */

function csvCell(value: CellValue, type: CellType): string {
  let text = value === null || value === undefined ? '' : String(value)
  // Text beginning with these characters would run as a formula in a spreadsheet.
  if (type === 'text' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(sheets: Sheet[]): string {
  const lines: string[] = []
  sheets.forEach((s, i) => {
    if (i > 0) lines.push('')
    lines.push(csvCell(s.title, 'text'))
    for (const n of s.notes ?? []) lines.push(csvCell(n, 'text'))
    lines.push(s.columns.map((c) => csvCell(c.header, 'text')).join(','))
    for (const row of s.totals ? [...s.rows, s.totals] : s.rows) {
      lines.push(s.columns.map((c, k) => csvCell(row[k], k === 0 && row === s.totals ? 'text' : c.type)).join(','))
    }
  })
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

/* XLSX ----------------------------------------------------------------- */

// eslint-disable-next-line no-control-regex -- these characters are not allowed in XML
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g
const xml = (s: string) => s.replace(CONTROL, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function columnName(i: number): string {
  return i < 26 ? String.fromCharCode(65 + i) : columnName(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26))
}

/** Spreadsheet day number (1 = 1 Jan 1900, with the well-known extra leap day). */
const serial = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000) + 25_569

const STYLE = { text: 0, bold: 1, money: 2, date: 3, number: 4, moneyBold: 5, title: 6 } as const

function cell(ref: string, value: CellValue, type: CellType, bold: boolean): string {
  if (value === null || value === undefined || value === '') return ''
  const text = String(value)
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text)) return `<c r="${ref}" s="${STYLE.date}"><v>${serial(text)}</v></c>`
  if ((type === 'money' || type === 'number') && /^-?\d+(\.\d+)?$/.test(text)) {
    return `<c r="${ref}" s="${type === 'number' ? STYLE.number : bold ? STYLE.moneyBold : STYLE.money}"><v>${text}</v></c>`
  }
  return `<c r="${ref}" t="inlineStr" s="${bold ? STYLE.bold : STYLE.text}"><is><t xml:space="preserve">${xml(text)}</t></is></c>`
}

function sheetXml(s: Sheet): string {
  const rows: string[] = []
  let r = 0
  const add = (cells: (ref: (k: number) => string) => string) => {
    r += 1
    rows.push(`<row r="${r}">${cells((k) => `${columnName(k)}${r}`)}</row>`)
  }
  add((ref) => `<c r="${ref(0)}" t="inlineStr" s="${STYLE.title}"><is><t>${xml(s.title)}</t></is></c>`)
  for (const n of s.notes ?? []) add((ref) => cell(ref(0), n, 'text', false))
  add(() => '')
  add((ref) => s.columns.map((c, k) => cell(ref(k), c.header, 'text', true)).join(''))
  const headerRow = r
  for (const row of s.rows) add((ref) => s.columns.map((c, k) => cell(ref(k), row[k], c.type, false)).join(''))
  if (s.totals) add((ref) => s.columns.map((c, k) => cell(ref(k), s.totals![k], c.type, true)).join(''))
  const widths = s.columns.map((c, k) => {
    const longest = Math.max(c.header.length, ...[...s.rows, s.totals ?? []].map((row) => (c.type === 'money' ? formatINR(row[k] as string).length : String(row[k] ?? '').length)))
    return `<col min="${k + 1}" max="${k + 1}" width="${Math.min(50, Math.max(11, longest + 3))}" customWidth="1"/>`
  })
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.join('')}</cols><sheetData>${rows.join('')}</sheetData></worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="[&gt;=10000000]##\\,##\\,##\\,##0.00;[&gt;=100000]##\\,##\\,##0.00;#,##0.00"/><numFmt numFmtId="165" formatCode="dd\\ mmm\\ yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="1" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/><xf fontId="2" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Zip without compression: an .xlsx file is a zip of XML files. */
function zip(files: [string, string][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder()
  const local: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [name, content] of files) {
    const nameBytes = enc.encode(name)
    const data = enc.encode(content)
    const head = new DataView(new ArrayBuffer(26))
    head.setUint16(0, 20, true)
    head.setUint16(2, 0x0800, true) // UTF-8 names
    head.setUint16(8, 0x21, true) // 1 Jan 1980
    head.setUint32(10, crc32(data), true)
    head.setUint32(14, data.length, true)
    head.setUint32(18, data.length, true)
    head.setUint16(22, nameBytes.length, true)
    const common = new Uint8Array(head.buffer)
    local.push(new Uint8Array([0x50, 0x4b, 3, 4]), common, nameBytes, data)
    const tail = new DataView(new ArrayBuffer(14))
    tail.setUint32(10, offset, true)
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), common, new Uint8Array(tail.buffer), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const size = central.reduce((s, b) => s + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  const out = new Uint8Array(offset + size + 22)
  let at = 0
  for (const part of [...local, ...central, new Uint8Array(end.buffer)]) {
    out.set(part, at)
    at += part.length
  }
  return out
}

export function toXlsx(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const used = new Set<string>()
  const names = sheets.map((s, i) => {
    let name = s.title.replace(/[[\]:*?/\\']/g, ' ').trim().slice(0, 28) || `Sheet ${i + 1}`
    if (used.has(name.toLowerCase())) name = `${name.slice(0, 25)} ${i + 1}`
    used.add(name.toLowerCase())
    return name
  })
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ])
}

export function download(name: string, kind: 'csv' | 'xlsx', sheets: Sheet[]): void {
  const blob = kind === 'csv'
    ? new Blob([toCsv(sheets)], { type: 'text/csv;charset=utf-8' })
    : new Blob([toXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().replace(/\s+/g, '-').toLowerCase()}.${kind}`
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
