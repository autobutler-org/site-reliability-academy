import { loadOutline } from '@sra/content/outline'
import type { Act } from '@sra/domain/course'

import { COURSE } from '../course'
import {
  buildPortfolio,
  PLACED_OUT_REASON,
  portfolioMarkdown,
  type PortfolioEntry,
} from '../progress/portfolio'
import { statusLabel } from '../progress/progress'
import { useProgress } from '../progress/react'
import { Button, Card, Heading } from '../ui'
import styles from './PortfolioPage.module.css'
import { RouteLink } from './RouteLink'

function Artifact({ entry }: { entry: PortfolioEntry }) {
  switch (entry.kind) {
    case 'slo':
      return (
        <dl className={styles.facts}>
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
      return <p className={styles.paragraph}>{PLACED_OUT_REASON}</p>
    case 'external':
      return (
        <p className={styles.paragraph}>
          Artifact is made outside the site; its score is not saved yet.
        </p>
      )
    default:
      return entry satisfies never
  }
}

const DEFAULT_ACTS: readonly Act[] = (() => {
  const outline = loadOutline()
  return outline.kind === 'ok' ? outline.value.acts : []
})()

export type PortfolioPageProps = {
  readonly acts?: readonly Act[]
}

export function PortfolioPage({ acts = DEFAULT_ACTS }: PortfolioPageProps = {}) {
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
    <article className={styles.page}>
      <Heading level={1}>Your portfolio</Heading>
      <p className={styles.intro}>
        Keep artifacts from each lesson together. Saved SLOs appear here; other artifacts are made
        outside the site.
      </p>
      <div className={styles.exportAction}>
        <Button onClick={exportPortfolio}>Export portfolio</Button>
      </div>
      <div className={styles.entries}>
        {entries.map((entry, index) => (
          <Card as="section" key={`${entry.trackId}-${entry.lesson.id}-${index}`}>
            <Heading level={2} size="md">
              {entry.lesson.keep?.title ?? entry.lesson.title}
            </Heading>
            <p className={styles.meta}>
              {entry.trackTitle} · {entry.phaseTitle} · {entry.unitTitle}
            </p>
            {entry.lesson.keep && (
              <p className={styles.paragraph}>{entry.lesson.keep.description}</p>
            )}
            <p className={styles.paragraph}>
              Status: {statusLabel(entry.status)}
              {entry.completedAt ? ` (completed ${entry.completedAt})` : ''}
            </p>
            <Artifact entry={entry} />
            <p className={styles.entryLink}>
              <RouteLink to={`/lesson/${entry.lesson.id}?track=${entry.trackId}`}>
                Open {entry.lesson.title}
              </RouteLink>
            </p>
          </Card>
        ))}
        {acts.length > 0 && (
          <Card as="section" aria-labelledby="portfolio-act-reviews">
            <Heading level={2} size="md" id="portfolio-act-reviews">
              Act reviews
            </Heading>
            <p className={styles.paragraph}>
              The postmortems, runbooks and prevention builds you commit during an act are listed in
              that act&apos;s review, beside your own numbers for the act.
            </p>
            <ul className={styles.paragraph}>
              {acts.map((act) => (
                <li key={act.id}>
                  <RouteLink to={`/acts/${act.id}/review`}>
                    Act {act.number} review: {act.title}
                  </RouteLink>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </article>
  )
}
