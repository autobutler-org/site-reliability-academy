import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { axeViolations } from '../test/axe'
import { Table, type TableColumn, type TableRow } from './Table'

const COLUMNS: readonly TableColumn[] = [
  { id: 'service', header: 'Service' },
  { id: 'target', header: 'Target', align: 'end' },
  { id: 'owner', header: 'Owner' },
]

const ROWS: readonly TableRow[] = [
  { id: 'checkout', cells: { service: 'Checkout', target: '99.9%', owner: 'Payments' } },
  { id: 'search', cells: { service: 'Search', target: '99.5%', owner: 'Discovery' } },
]

function renderTable() {
  render(<Table caption="Availability targets" columns={COLUMNS} rows={ROWS} rowHeader="service" />)
}

describe('Table', () => {
  it('is named by its caption', () => {
    renderTable()

    expect(screen.getByRole('table', { name: 'Availability targets' })).toBeInTheDocument()
  })

  it('has a header for every column and for every row', () => {
    renderTable()

    const columnHeaders = screen.getAllByRole('columnheader')
    expect(columnHeaders.map((header) => header.textContent)).toEqual([
      'Service',
      'Target',
      'Owner',
    ])
    expect(columnHeaders.every((header) => header.getAttribute('scope') === 'col')).toBe(true)
    const rowHeader = screen.getByRole('rowheader', { name: 'Search' })
    expect(rowHeader).toHaveAttribute('scope', 'row')
    expect(
      within(rowHeader.closest('tr')!)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    ).toEqual(['99.5%', 'Discovery'])
  })

  it('has plain cells only when no column is the row header', () => {
    render(<Table caption="Availability targets" columns={COLUMNS} rows={ROWS} />)

    expect(screen.queryByRole('rowheader')).not.toBeInTheDocument()
    expect(screen.getAllByRole('cell')).toHaveLength(6)
  })

  it('aligns an end-aligned column in its header and its cells', () => {
    renderTable()

    const target = screen.getByRole('columnheader', { name: 'Target' })
    const service = screen.getByRole('columnheader', { name: 'Service' })
    expect(target.className).not.toBe(service.className)
    expect(screen.getByRole('cell', { name: '99.9%' }).className).toBe(target.className)
  })

  it('scrolls sideways from the keyboard, in a region named by the caption', async () => {
    renderTable()

    await userEvent.tab()

    expect(screen.getByRole('region', { name: 'Availability targets' })).toHaveFocus()
  })

  it('passes axe', async () => {
    renderTable()

    expect(await axeViolations()).toEqual([])
  })
})
