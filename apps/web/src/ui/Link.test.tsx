import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { axeViolations } from '../test/axe'
import { Link } from './Link'

describe('Link', () => {
  it('is a link to its href that opens in the same tab', () => {
    render(<Link href="#/map">Course map</Link>)

    const link = screen.getByRole('link', { name: 'Course map' })
    expect(link).toHaveAttribute('href', '#/map')
    expect(link).not.toHaveAttribute('target')
  })

  it('says so when it opens a new tab, and keeps the opener private', () => {
    render(
      <Link href="https://sre.google/books/" external>
        The SRE books
      </Link>
    )

    const link = screen.getByRole('link', { name: /^The SRE books ?\(opens in a new tab\)$/ })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
  })

  it('stays a link when it looks like a button', () => {
    render(
      <>
        <Link href="#/a">Text</Link>
        <Link href="#/b" appearance="primary">
          Start
        </Link>
        <Link href="#/c" appearance="secondary">
          Browse
        </Link>
        <Link href="#/d" appearance="primary" size="small">
          Continue
        </Link>
      </>
    )

    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(4)
    expect(new Set(links.map((link) => link.className)).size).toBe(4)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('passes rel through for navigation links', () => {
    render(
      <Link href="#/prev" rel="prev">
        Previous
      </Link>
    )

    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute('rel', 'prev')
  })

  it('passes axe', async () => {
    render(
      <p>
        Read <Link href="#/map">the course map</Link> or{' '}
        <Link href="https://sre.google/books/" external>
          the SRE books
        </Link>
        , then{' '}
        <Link href="#/start" appearance="primary">
          start
        </Link>
        .
      </p>
    )

    expect(await axeViolations()).toEqual([])
  })
})
