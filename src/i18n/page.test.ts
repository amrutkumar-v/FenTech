import { afterEach, expect, test } from 'vitest'
import { say, setLanguage } from './language'

afterEach(async () => { await setLanguage('en') })

test('the whole page changes to Kannada and back, without touching what was typed', async () => {
  document.body.innerHTML = '<h1>Customers</h1><p id="owed"></p><input placeholder="Name or phone number" value="Gold"><textarea>Gold</textarea><p translate="no">Payment received</p>'
  const owed = document.querySelector('#owed')!
  owed.append('Owed: ', '₹500.00') // React writes one sentence as several texts
  const before = document.body.innerHTML

  await setLanguage('kn')
  expect(document.documentElement.lang).toBe('kn')
  expect(document.querySelector('h1')!.textContent).toBe('ಗ್ರಾಹಕರು')
  expect(owed.textContent).toBe('ಬಾಕಿ: ₹500.00')
  expect(document.querySelector('input')!.placeholder).toBe('ಹೆಸರು ಅಥವಾ ಫೋನ್ ಸಂಖ್ಯೆ')
  expect(document.querySelector('input')!.value).toBe('Gold')
  expect(document.querySelector('textarea')!.value).toBe('Gold')
  expect(document.querySelector('[translate=no]')!.textContent).toBe('Payment received')
  expect(say('Cancel')).toBe('ಬೇಡ')

  // Something that appears later, and an amount that changes in place
  document.body.append(Object.assign(document.createElement('button'), { textContent: 'Save' }))
  owed.lastChild!.nodeValue = '₹300.00'
  owed.firstChild!.nodeValue = 'Owed: '
  await new Promise((r) => setTimeout(r))
  expect(document.querySelector('button')!.textContent).toBe('ಉಳಿಸಿ')
  expect(owed.textContent).toBe('ಬಾಕಿ: ₹300.00')
  document.querySelector('button')!.remove()
  owed.lastChild!.nodeValue = '₹500.00'
  await new Promise((r) => setTimeout(r))

  await setLanguage('en')
  expect(document.body.innerHTML).toBe(before)
})
