import { expect, test } from 'vitest'
import { KANNADA } from '../src/i18n/kn.ts'
import { makeTranslator } from '../src/i18n/translate.ts'

const kn = makeTranslator(KANNADA)

test('every line of the word list is complete and keeps its numbers and names', () => {
  const seen = new Map<string, string>()
  for (const line of KANNADA.trim().split('\n')) {
    const [en, to, more] = line.split(' = ')
    expect(!!en && !!to && more === undefined, line).toBe(true)
    if (!en || !to) continue
    expect(seen.get(en) ?? to, `two translations: ${en}`).toBe(to)
    seen.set(en, to)
    const slots = (en.match(/\{[nmdx]\}/g) ?? []).length
    const used = new Set((to.match(/\{\d\}/g) ?? []).map((s) => Number(s[1])))
    expect([...used].sort(), line).toEqual(Array.from({ length: slots }, (_, i) => i + 1))
  }
})

test('amounts, dates and names survive a translation', () => {
  expect(kn('Owed: ₹1,05,000.50')).toBe('ಬಾಕಿ: ₹1,05,000.50')
  expect(kn('Asha Demo · Gold · since 24 Jul 2026')).toBe('Asha Demo · ಚಿನ್ನ · 24 ಜುಲೈ 2026 ರಿಂದ')
  expect(kn('90000 10002 · 1 open account')).toBe('90000 10002 · 1 ತೆರೆದ ಖಾತೆ')
  expect(kn(' · Gold')).toBe(' · ಚಿನ್ನ')
  expect(kn('Recorded 30 Dec 2026, 5:15 PM.')).toBe('ದಾಖಲು 30 ಡಿಸೆಂ 2026, ಸಂಜೆ 5:15.')
  expect(kn('Simple interest, 2% per month; monthly')).toBe('ಸರಳ ಬಡ್ಡಿ, ಪ್ರತಿ ತಿಂಗಳು 2%; ತಿಂಗಳಿಗೊಮ್ಮೆ')
  expect(kn('Overdue instalments on Gold accounts.')).toBe('ತಡವಾದ ಕಂತುಗಳು: ಚಿನ್ನ ಖಾತೆ.')
})

test('sentences are read one by one', () => {
  expect(kn('Corrections are added as new entries. Nothing is removed.')).toBe('ತಿದ್ದುಪಡಿಗಳು ಹೊಸ ದಾಖಲೆಯಾಗಿ ಸೇರುತ್ತವೆ. ಯಾವುದನ್ನೂ ಅಳಿಸುವುದಿಲ್ಲ.')
  expect(kn('Follow-up with K. Ramesh')).toBe('K. Ramesh ಅವರೊಂದಿಗೆ ಮಾತು')
})

test('typed text stays as typed', () => {
  for (const text of ['Ramesh K', 'Paid half, rest next Friday', 'RCP-20261224-000019', 'UPI', '₹500', 'ಆಶಾ']) expect(kn(text)).toBe(text)
})
