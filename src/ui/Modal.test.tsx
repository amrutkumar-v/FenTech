import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Modal } from './Modal'
import { EmptyState } from './States'

beforeEach(() => {
  // jsdom has no dialog methods.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; this.querySelector('button')?.focus() }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
afterEach(cleanup)

function Page() {
  const [open, setOpen] = useState(false)
  return <><button onClick={() => setOpen(true)}>Open</button><Modal open={open} onClose={() => setOpen(false)} title="Dialog">text</Modal></>
}

it('returns the keyboard focus to the button that opened the dialog', () => {
  render(<Page />)
  const opener = screen.getByText('Open')
  opener.focus()
  fireEvent.click(opener)
  expect(screen.getByLabelText('Close')).toHaveFocus()
  fireEvent.click(screen.getByLabelText('Close'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(opener).toHaveFocus()
})

it('an empty state inside a page adds no heading level', () => {
  render(<EmptyState title="Nothing is waiting" />)
  expect(screen.queryByRole('heading')).toBeNull()
})
