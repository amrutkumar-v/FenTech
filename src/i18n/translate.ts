/**
 * Turns one English screen text into Kannada, using only the word list in kn.ts.
 * Nothing is sent to a translation service. A text that is not in the list, such as a name or a note, stays as typed.
 */
export type Translate = (text: string) => string

const MONTHS: Record<string, string> = {
  Jan: 'ಜನ', Feb: 'ಫೆಬ್ರ', Mar: 'ಮಾರ್ಚ್', Apr: 'ಏಪ್ರಿ', May: 'ಮೇ', Jun: 'ಜೂನ್',
  Jul: 'ಜುಲೈ', Aug: 'ಆಗ', Sep: 'ಸೆಪ್ಟೆಂ', Oct: 'ಅಕ್ಟೋ', Nov: 'ನವೆಂ', Dec: 'ಡಿಸೆಂ',
}
const DATE = '(?:\\d{1,2} )?[A-Z][a-z]{2}(?: \\d{4})?(?:, \\d{1,2}:\\d{2} [AP]M)?'
const DATES = new RegExp(`^${DATE}(?: – ${DATE})?$`)
const partOfDay = (hour: number, morning: boolean) => (morning ? 'ಬೆಳಿಗ್ಗೆ' : hour < 4 ? 'ಮಧ್ಯಾಹ್ನ' : hour < 7 ? 'ಸಂಜೆ' : 'ರಾತ್ರಿ')
const date = (text: string) => text.replace(/[A-Z][a-z]{2}\b/g, (m) => MONTHS[m] ?? m).replace(/(\d{1,2}:\d{2}) ([AP])M/g, (_, t: string, half: string) => `${partOfDay(parseInt(t) % 12, half === 'A')} ${t}`)

const SENTENCE = /(?<=[.?!])(?<!(?:^|[\s.])[A-Z]\.) (?=\S)/ // not after an initial, as in "K. Ramesh"
const CUTS = [' · ', '; ']

const SLOTS: Record<string, string> = { n: '([\\d,.]+)', m: '([+-]?₹[\\d,.]+|—)', d: `(${DATE})`, x: '(.+?)' }

/** Lines look like "{n} of {n} = {1} ರಲ್ಲಿ {2}". {n} number, {m} money, {d} date, {x} anything; "(s)" is an optional s. */
export function makeTranslator(list: string): Translate {
  const exact = new Map<string, string>()
  const patterns: { find: RegExp; en: string; to: string; weight: number }[] = []
  for (const line of list.split('\n')) {
    const at = line.indexOf(' = ')
    if (at < 0) continue
    const en = line.slice(0, at).trim()
    const kn = line.slice(at + 3).trim()
    if (!/\{[nmdx]\}|\(s\)/.test(en)) {
      exact.set(en, kn)
      continue
    }
    const source = en.split(/(\{[nmdx]\}|\(s\))/).map((part) => (part === '(s)' ? 's?' : /^\{[nmdx]\}$/.test(part) ? SLOTS[part[1]!]! : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')
    patterns.push({ find: new RegExp(`^${source}$`), en, to: kn, weight: en.replace(/\{.\}/g, '').length })
  }
  patterns.sort((a, b) => b.weight - a.weight) // the most specific sentence first

  function one(text: string, loose = false): string | null {
    const known = exact.get(text)
    if (known !== undefined) return known
    if (DATES.test(text) && Object.keys(MONTHS).some((m) => text.includes(m))) return date(text)
    for (const p of patterns) {
      if (!loose && (CUTS.some((c) => text.includes(c) && !p.en.includes(c)) || (SENTENCE.test(text) && !SENTENCE.test(p.en)))) continue // several pieces, read one by one
      const found = p.find.exec(text)
      if (found) return p.to.replace(/\{(\d)\}/g, (_, i: string) => part(found[Number(i)] ?? ''))
    }
    return text.endsWith('.') ? one(text.slice(0, -1), loose)?.concat('.') ?? null : null
  }

  /** A line made of pieces: "Asha · Gold · since 17 Jul 2026", or several sentences. */
  function part(text: string): string {
    const whole = one(text)
    if (whole !== null) return whole
    for (const cut of [' · ', SENTENCE, '; ', ' – ', ': '] as const) {
      const pieces = text.split(cut)
      if (pieces.length < 2) continue
      const done = pieces.map((p) => (typeof cut === 'string' && CUTS.includes(cut) ? part(p.trim()) : one(p)))
      if (done.some((d, i) => d !== null && d !== pieces[i])) return done.map((d, i) => d ?? pieces[i]).join(typeof cut === 'string' ? cut : ' ')
    }
    return one(text, true) ?? text // such as a name with a full stop inside
  }

  const memory = new Map<string, string>()
  return (text) => {
    const start = /^[\s·]*/.exec(text)![0]
    const core = text.slice(start.length).trim().replace(/\s+/g, ' ')
    if (!/[A-Za-z]{2}/.test(core)) return text
    let to = memory.get(core)
    if (to === undefined) {
      to = part(core)
      if (memory.size > 5000) memory.clear()
      memory.set(core, to)
    }
    if (to === core) return text
    return start + to + text.slice(text.trimEnd().length)
  }
}
