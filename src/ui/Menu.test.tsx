import { fireEvent, render, screen } from '@testing-library/react'
import { ActionMenu } from './Menu'

it('opens, runs a choice, closes on Escape and gives the focus back', () => {
  const run = vi.fn()
  render(<ActionMenu label="Export" items={[{ label: 'Excel', run }]} />)
  const opener = screen.getByRole('button', { name: 'Export' })
  expect(screen.queryByText('Excel')).toBeNull()
  fireEvent.click(opener)
  expect(opener).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByText('Excel')).toBeNull()
  expect(opener).toHaveFocus()
  fireEvent.click(opener)
  fireEvent.click(screen.getByText('Excel'))
  expect(run).toHaveBeenCalledOnce()
  expect(screen.queryByText('Excel')).toBeNull()
})
