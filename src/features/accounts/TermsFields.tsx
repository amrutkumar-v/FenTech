import type { AgreementVersion, InterestMethod, InterestPolicy, RateUnit, RepaymentFrequency } from '@/domain/types'
import { Field, Input, Segmented, Select, Textarea } from '@/ui/Input'

/** Text for every stored choice, used by the form and wherever terms are shown. */
export const METHOD_TEXT: Record<InterestMethod, string> = {
  unspecified: 'Not recorded', simple: 'Simple interest', fixed_total: 'Fixed total amount', compound: 'Compound interest', other: 'Other, described in the agreement',
}
export const UNIT_TEXT: Record<RateUnit, string> = { per_day: '% per day', per_week: '% per week', per_month: '% per month', per_year: '% per year', fixed: 'rupees in total' }
export const FREQUENCY_TEXT: Record<RepaymentFrequency, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }
export const BASIS_TEXT = { original_principal: 'the principal first agreed', outstanding_principal: 'the principal still owed' } as const
export const PARTIAL_TEXT = { completed_only: 'Count completed periods only', pro_rata_days: 'Count the days of an unfinished period', full_period: 'Count an unfinished period as a full one' } as const
export const ROUNDING_TEXT = { nearest_paisa: 'Nearest paisa', nearest_rupee: 'Nearest rupee', rupee_up: 'Up to the next rupee', rupee_down: 'Down to the whole rupee' } as const

export function describeRate(t: Pick<AgreementVersion, 'interestMethod' | 'rateValue' | 'rateUnit'>): string {
  if (t.interestMethod === 'unspecified' || !Number(t.rateValue)) return METHOD_TEXT[t.interestMethod]
  return `${METHOD_TEXT[t.interestMethod]}, ${t.rateUnit === 'fixed' ? '₹' : ''}${t.rateValue}${t.rateUnit === 'fixed' ? ' in total' : UNIT_TEXT[t.rateUnit]}`
}

export interface TermsForm {
  interestMethod: InterestMethod
  rateValue: string
  rateUnit: RateUnit | ''
  repaymentFrequency: RepaymentFrequency | ''
  calculate: 'manual' | 'system'
  basis: InterestPolicy['basis'] | ''
  partialPeriod: InterestPolicy['partialPeriod'] | ''
  rounding: InterestPolicy['rounding'] | ''
  agreementTerms: string
}

export const EMPTY_TERMS: TermsForm = {
  interestMethod: 'unspecified', rateValue: '', rateUnit: '', repaymentFrequency: '', calculate: 'manual', basis: '', partialPeriod: '', rounding: '', agreementTerms: '',
}

export function fromVersion(t: AgreementVersion): TermsForm {
  return {
    interestMethod: t.interestMethod, rateValue: Number(t.rateValue) ? t.rateValue : '', rateUnit: t.interestMethod === 'unspecified' ? '' : t.rateUnit,
    repaymentFrequency: t.repaymentFrequency, calculate: t.interestPolicy ? 'system' : 'manual', basis: t.interestPolicy?.basis ?? '',
    partialPeriod: t.interestPolicy?.partialPeriod ?? '', rounding: t.interestPolicy?.rounding ?? '', agreementTerms: t.agreementTerms,
  }
}

const calculable = (m: InterestMethod) => m === 'simple' || m === 'fixed_total'

export function termsProblems(f: TermsForm): Record<string, string> {
  const e: Record<string, string> = {}
  if (!f.repaymentFrequency) e.repaymentFrequency = 'Choose how often the customer pays.'
  if (!f.agreementTerms.trim()) e.agreementTerms = 'Write the terms as they are in the agreement.'
  if (f.rateValue.trim() && !/^\d{1,12}(\.\d{1,6})?$/.test(f.rateValue.trim())) e.rateValue = 'Enter a plain number, such as 2 or 1.5.'
  if (f.interestMethod !== 'unspecified' && Number(f.rateValue) > 0 && f.interestMethod !== 'fixed_total' && !f.rateUnit) e.rateUnit = 'Choose what the rate refers to.'
  if (calculable(f.interestMethod) && f.calculate === 'system') {
    if (!Number(f.rateValue)) e.rateValue = 'Enter the agreed rate or amount.'
    if (f.interestMethod === 'simple' && (!f.rateUnit || f.rateUnit === 'fixed')) e.rateUnit = 'Choose day, week, month or year.'
    if (f.interestMethod === 'simple' && !f.basis) e.basis = 'Choose one.'
    if (f.interestMethod === 'simple' && !f.partialPeriod) e.partialPeriod = 'Choose one.'
    if (!f.rounding) e.rounding = 'Choose one.'
  }
  return e
}

export function toTermsInput(f: TermsForm) {
  const fixed = f.interestMethod === 'fixed_total'
  const system = calculable(f.interestMethod) && f.calculate === 'system'
  return {
    interestMethod: f.interestMethod,
    rateValue: f.interestMethod === 'unspecified' ? '0' : f.rateValue.trim() || '0',
    rateUnit: fixed ? 'fixed' as const : f.rateUnit || 'per_month' as const,
    repaymentFrequency: f.repaymentFrequency as RepaymentFrequency,
    // Basis and part periods have no effect on a fixed total.
    interestPolicy: system ? { basis: f.basis || 'original_principal' as const, partialPeriod: f.partialPeriod || 'completed_only' as const, rounding: f.rounding as InterestPolicy['rounding'] } : null,
    agreementTerms: f.agreementTerms.trim(),
  }
}

const options = (o: Record<string, string>, keys = Object.keys(o)) => keys.map((k) => <option key={k} value={k}>{o[k]}</option>)

export function TermsFields({ value: f, onChange, errors }: { value: TermsForm; onChange: (f: TermsForm) => void; errors: Record<string, string> }) {
  const set = <K extends keyof TermsForm>(key: K) => (v: string) => onChange({ ...f, [key]: v as TermsForm[K] })
  const fixed = f.interestMethod === 'fixed_total'
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Interest" htmlFor="interestMethod" hint={f.interestMethod === 'compound' ? 'Recorded only. Compound interest is not calculated until the owner approves a worked example.' : undefined}>
          <Select id="interestMethod" value={f.interestMethod} onChange={(e) => set('interestMethod')(e.target.value)}>{options(METHOD_TEXT)}</Select>
        </Field>
        <Field label="Repayment" htmlFor="repaymentFrequency" required error={errors.repaymentFrequency}>
          <Select id="repaymentFrequency" value={f.repaymentFrequency} onChange={(e) => set('repaymentFrequency')(e.target.value)}><option value="">Choose…</option>{options(FREQUENCY_TEXT)}</Select>
        </Field>
      </div>
      {f.interestMethod !== 'unspecified' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={fixed ? 'Total interest (₹)' : 'Rate (%)'} htmlFor="rateValue" error={errors.rateValue} hint="Exactly as agreed">
            <Input id="rateValue" inputMode="decimal" autoComplete="off" className="num" value={f.rateValue} onChange={(e) => set('rateValue')(e.target.value)} />
          </Field>
          {!fixed && (
            <Field label="Rate refers to" htmlFor="rateUnit" error={errors.rateUnit}>
              <Select id="rateUnit" value={f.rateUnit} onChange={(e) => set('rateUnit')(e.target.value)}><option value="">Choose…</option>{options(UNIT_TEXT, ['per_day', 'per_week', 'per_month', 'per_year'])}</Select>
            </Field>
          )}
        </div>
      )}
      {calculable(f.interestMethod) && (
        <fieldset className="min-w-0 space-y-4 rounded-lg border border-border-base p-4">
          <legend className="px-1 text-sm font-medium">Who works out the interest?</legend>
          <Segmented label="Who works out the interest?" value={f.calculate} onChange={set('calculate')} options={[{ id: 'manual', label: 'I enter it myself' }, { id: 'system', label: 'The system calculates it' }]} />
          {f.calculate === 'system' && (
            <>
              <p className="text-sm text-text-secondary">Choose what was agreed. Nothing is preset, because each choice changes what the customer owes. You still post every charge yourself.</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {!fixed && (
                  <>
                    <Field label="Interest is on" htmlFor="basis" required error={errors.basis}><Select id="basis" value={f.basis} onChange={(e) => set('basis')(e.target.value)}><option value="">Choose…</option>{options(BASIS_TEXT)}</Select></Field>
                    <Field label="Unfinished period" htmlFor="partialPeriod" required error={errors.partialPeriod}><Select id="partialPeriod" value={f.partialPeriod} onChange={(e) => set('partialPeriod')(e.target.value)}><option value="">Choose…</option>{options(PARTIAL_TEXT)}</Select></Field>
                  </>
                )}
                <Field label="Rounding" htmlFor="rounding" required error={errors.rounding}><Select id="rounding" value={f.rounding} onChange={(e) => set('rounding')(e.target.value)}><option value="">Choose…</option>{options(ROUNDING_TEXT)}</Select></Field>
              </div>
            </>
          )}
        </fieldset>
      )}
      <Field label="Agreement terms" htmlFor="agreementTerms" required error={errors.agreementTerms} hint="Copy them from the paper agreement.">
        <Textarea id="agreementTerms" rows={4} maxLength={5000} value={f.agreementTerms} onChange={(e) => set('agreementTerms')(e.target.value)} />
      </Field>
    </div>
  )
}
