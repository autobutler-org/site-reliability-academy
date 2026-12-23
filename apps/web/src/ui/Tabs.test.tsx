import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { axeViolations } from '../test/axe'
import { Tabs, type TabItem } from './Tabs'

const TABS: readonly TabItem[] = [
  { id: 'read', label: 'Read', panel: <p>The reading list.</p> },
  { id: 'do', label: 'Do', panel: <p>The exercise.</p> },
  { id: 'check', label: 'Check', panel: <p>The checklist.</p> },
]

function renderTabs(selected: string, tabs = TABS) {
  const onSelect = vi.fn()
  const ui = (id: string) => <Tabs label="Lesson" tabs={tabs} selected={id} onSelect={onSelect} />
  const { rerender } = render(ui(selected))
  return { onSelect, select: (id: string) => rerender(ui(id)) }
}

describe('Tabs', () => {
  it('is a named tablist with one selected tab and its panel', () => {
    renderTabs('do')

    expect(screen.getByRole('tablist', { name: 'Lesson' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Do' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Read' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tabpanel', { name: 'Do' })).toHaveTextContent('The exercise.')
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
  })

  it('ties every tab to its panel', () => {
    renderTabs('read')

    const tab = screen.getByRole('tab', { name: 'Read' })
    expect(screen.getByRole('tabpanel', { name: 'Read' })).toHaveAttribute(
      'id',
      tab.getAttribute('aria-controls')
    )
  })

  it('shows the panel its owner selects', () => {
    const { select } = renderTabs('read')

    select('check')

    expect(screen.getByRole('tabpanel', { name: 'Check' })).toHaveTextContent('The checklist.')
  })

  it('asks to select a clicked tab', async () => {
    const { onSelect } = renderTabs('read')

    await userEvent.click(screen.getByRole('tab', { name: 'Check' }))

    expect(onSelect).toHaveBeenCalledWith('check')
  })

  it('puts only the selected tab in the tab order, then its panel', async () => {
    renderTabs('do')

    await userEvent.tab()
    expect(screen.getByRole('tab', { name: 'Do' })).toHaveFocus()

    await userEvent.tab()
    expect(screen.getByRole('tabpanel', { name: 'Do' })).toHaveFocus()
  })

  it.each([
    ['{ArrowRight}', 'do', 'check'],
    ['{ArrowRight}', 'check', 'read'],
    ['{ArrowLeft}', 'do', 'read'],
    ['{ArrowLeft}', 'read', 'check'],
    ['{Home}', 'check', 'read'],
    ['{End}', 'read', 'check'],
  ])('moves with %s from %s to %s', async (key, from, to) => {
    const { onSelect } = renderTabs(from)

    await userEvent.tab()
    await userEvent.keyboard(key)

    expect(onSelect).toHaveBeenCalledWith(to)
    expect(screen.getByRole('tab', { selected: false, name: labelOf(to) })).toHaveFocus()
  })

  it('leaves other keys alone', async () => {
    const { onSelect } = renderTabs('read')

    await userEvent.tab()
    await userEvent.keyboard('{ArrowDown}')

    expect(onSelect).not.toHaveBeenCalled()
  })

  it('selects the first tab when its owner names one that is not there', () => {
    renderTabs('missing')

    expect(screen.getByRole('tab', { name: 'Read' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Read' })).toBeInTheDocument()
  })

  it('renders an empty tablist without tabs, and ignores the keyboard', async () => {
    const { onSelect } = renderTabs('read', [])

    await userEvent.type(screen.getByRole('tablist'), '{ArrowRight}')

    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('passes axe', async () => {
    renderTabs('read')

    expect(await axeViolations()).toEqual([])
  })
})

function labelOf(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1)
}
