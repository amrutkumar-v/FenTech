import { describe, expect, it } from 'vitest'
import { toCsv, toXlsx, type Sheet } from './export'

const sheet: Sheet = {
  title: 'Outstanding', notes: ['Demo Finance'],
  columns: [{ header: 'Customer', type: 'text' }, { header: 'Due', type: 'date' }, { header: 'Amount', type: 'money' }],
  rows: [['Asha, "A"', '2024-02-29', '1234567.05'], ['=HYPERLINK("x")', null, '-0.10']],
  totals: ['Total', null, '1234566.95'],
}
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

describe('exports', () => {
  it('CSV copies amounts digit for digit and defuses formulas', () => {
    expect(toCsv([sheet]).split('\r\n')).toEqual([
      '\uFEFFOutstanding', 'Demo Finance', 'Customer,Due,Amount', '"Asha, ""A""",2024-02-29,1234567.05', '"\'=HYPERLINK(""x"")",,-0.10', 'Total,,1234566.95', '',
    ])
  })

  it('Excel gets real numbers and dates, and text can never run', () => {
    const file = text(toXlsx([sheet, sheet]))
    expect(file).toContain('<v>1234567.05</v>')
    expect(file).toContain('<v>1234566.95</v>')
    expect(file).toContain('<v>45351</v>') // 29 Feb 2024
    expect(file).toContain('=HYPERLINK(&quot;x&quot;)</t>')
    expect(file).not.toContain('<f>')
    expect(file).toContain('sheet name="Outstanding 2"')
  })
})
