import { Link } from 'react-router'

import { COURSE } from '../course'
import {
  buildPortfolio,
  PLACED_OUT_REASON,
  portfolioMarkdown,
  type PortfolioEntry,
} from '../progress/portfolio'
import { statusLabel } from '../progress/progress'
import { useProgress } from '../progress/react'

function Artifact({ entry }: { entry: PortfolioEntry }) {
  switch (entry.kind) {
    case 'slo':
      return (
        <dl>
          <dt>SLI</dt>
          <dd>{entry.keep.sli}</dd>
          <dt>Target</dt>
          <dd>{entry.keep.target}</dd>
          <dt>Window</dt>
          <dd>{entry.keep.windowDays} days</dd>
          <dt>Chosen</dt>
          <dd>{entry.keep.chosenAt}</dd>
        </dl>
      )
    case 'placed-out':
      return <p>{PLACED_OUT_REASON}</p>
    case 'external':
      return <p>Artifact is made outside the site; its score is not saved yet.</p>
    default:
      return entry satisfies never
  }
}

export function PortfolioPage() {
  const entries = buildPortfolio(COURSE, useProgress())
  function exportPortfolio() {
    const blob = new Blob([portfolioMarkdown(entries, new Date().toISOString().slice(0, 10))], {
      type: 'text/markdown',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'site-reliability-academy-portfolio.md'
    link.click()
    URL.revokeObjectURL(url)
  }
  return (
    <article className="portfolio-page">
      <h1>Your portfolio</h1>
      <p>
        Keep artifacts from each lesson together. Saved SLOs appear here; other artifacts are made
        outside the site.
      </p>
      <button type="button" className="button portfolio-export" onClick={exportPortfolio}>
        Export portfolio
      </button>
      {entries.map((entry, index) => (
        <section className="portfolio-entry" key={`${entry.trackId}-${entry.lesson.id}-${index}`}>
          <h2>{entry.lesson.keep?.title ?? entry.lesson.title}</h2>
          <p>
            {entry.trackTitle} · {entry.phaseTitle} · {entry.unitTitle}
          </p>
          {entry.lesson.keep && <p>{entry.lesson.keep.description}</p>}
          <p>
            Status: {statusLabel(entry.status)}
            {entry.completedAt ? ` (completed ${entry.completedAt})` : ''}
          </p>
          <Artifact entry={entry} />
          <Link to={`/lesson/${entry.lesson.id}?track=${entry.trackId}`}>
            Open {entry.lesson.title}
          </Link>
        </section>
      ))}
    </article>
  )
}
