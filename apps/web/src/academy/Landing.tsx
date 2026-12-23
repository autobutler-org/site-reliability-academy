import { COURSE, lessonsOf, type TrackId } from '../course'
import { Badge, Card, Heading, type BadgeTone } from '../ui'
import styles from './Landing.module.css'
import { lessonHref } from './links'
import { RouteLink } from './RouteLink'

type Pillar = {
  readonly id: string
  readonly title: string
  readonly badge: string
  readonly tone: BadgeTone
  readonly body: string
}

const COURSE_PILLARS: readonly Pillar[] = [
  {
    id: 'acts-and-outages',
    title: 'Acts of modules, each ending in an outage',
    badge: 'No AI on outages',
    tone: 'accent',
    body: 'The course runs in acts of modules, from foundations and on-call triage through change, observability, resilience, and AI. Each module pairs lectures and practice exercises with an outage at the end that you diagnose and fix without an AI assistant, and each act closes with a final.',
  },
  {
    id: 'bring-your-ai',
    title: 'Bring your own AI assistant',
    badge: 'Your own tools',
    tone: 'neutral',
    body: 'Connect your own AI assistant as you work through lectures and practice exercises. When a module outage begins, AI stays off so you build the habit of forming and testing your own hypotheses—the judgment you need when you build and supervise an on-call agent later in the course.',
  },
  {
    id: 'browser-then-cloud',
    title: 'The browser first, then the cloud',
    badge: 'No setup to start',
    tone: 'success',
    body: 'Early modules run directly in your browser with a simulated cluster, terminal, dashboards, and incident tools. Once the fundamentals are yours, later modules move into a real cluster in the cloud.',
  },
]

const TRACK_BADGES: Readonly<
  Record<TrackId, { readonly label: string; readonly tone: BadgeTone }>
> = {
  practitioner: { label: 'Browser, then cloud', tone: 'accent' },
  everyone: { label: 'Browser only', tone: 'success' },
}

export function Landing() {
  return (
    <article className={styles.landing}>
      <header className={styles.hero}>
        <Heading level={1}>Learn Site Reliability Engineering by doing the job</Heading>
        <p className={styles.lede}>
          A free, self-paced course built around real on-call work. Start in your browser at a
          made-up company called Inkwell, move into real clusters in the cloud, and finish holding
          the pager for a system you've learned to measure, fix and improve.
        </p>
      </header>

      <Card as="section" aria-labelledby="cost-title">
        <Heading level={2} id="cost-title">
          What it costs
        </Heading>
        <ul className={styles.costList}>
          <li>
            <strong>The course is free.</strong> Every lesson, game and lab. The academy never takes
            payment.
          </li>
          <li>
            <strong>The only spend is your own cloud account</strong>, for the Practitioner labs in
            weeks 20–28. Expect around <strong>$10</strong>. You'll stay <strong>under $100</strong>{' '}
            as long as you tear down after each lab, and the course checks that you do.
          </li>
          <li>
            <strong>You can finish without paying anything.</strong> Week 20, the one lab that needs
            the cloud, also has a version that runs on your laptop.
          </li>
        </ul>
        <p className={styles.hint}>
          The dollar figures are estimates and will be checked against the cloud provider's own
          prices before the cloud weeks open.
        </p>
      </Card>

      <section className={styles.section} aria-labelledby="how-title">
        <Heading level={2} id="how-title">
          How the course works
        </Heading>
        <ul className={styles.pillars}>
          {COURSE_PILLARS.map((pillar) => (
            <Card as="li" key={pillar.id}>
              <div className={styles.cardHeader}>
                <Heading level={3}>{pillar.title}</Heading>
                <Badge tone={pillar.tone}>{pillar.badge}</Badge>
              </div>
              <p className={styles.cardBody}>{pillar.body}</p>
            </Card>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="start-title">
        <Heading level={2} id="start-title">
          Where to start
        </Heading>
        <p className={styles.sectionIntro}>
          No sign-in required to read this page or explore the course map. Pick the seat that fits
          what you do.
        </p>
        <div className={styles.trackCards}>
          {COURSE.tracks.map((track) => {
            const first = lessonsOf(track)[0]
            const badge = TRACK_BADGES[track.id]
            return (
              <Card as="section" key={track.id} aria-labelledby={`${track.id}-card`}>
                <div className={styles.trackCardContent}>
                  <div className={styles.cardHeader}>
                    <Heading level={3} id={`${track.id}-card`}>
                      {track.title}
                    </Heading>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </div>
                  <p>
                    <strong>For:</strong> {track.audience}.
                  </p>
                  <p>
                    <strong>Length:</strong> {track.length}.
                  </p>
                  <p>
                    <strong>Runs in:</strong> {track.runsIn}.
                  </p>
                  <div className={styles.actions}>
                    {first && (
                      <RouteLink to={lessonHref(first.id, track.id)} appearance="primary">
                        Start {track.id === 'practitioner' ? 'week 1' : 'module 1'}
                      </RouteLink>
                    )}
                    <RouteLink to={`/course/${track.id}`} appearance="secondary">
                      See the whole track
                    </RouteLink>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
        <p className={styles.note}>
          Both tracks start with the same first week at Inkwell and meet the same incidents from
          different seats. A product owner and an engineer who both finish can sit in the same SLO
          review and understand each other.
        </p>
        <Card as="section" aria-labelledby="returning-card">
          <div className={styles.cardHeader}>
            <Heading level={3} id="returning-card">
              Already started?
            </Heading>
            <Badge>No account needed</Badge>
          </div>
          <p className={styles.cardBody}>
            Your progress is saved in this browser. Open your progress page to check what you have
            finished or export a copy.
          </p>
          <div className={styles.actions}>
            <RouteLink to="/progress" appearance="secondary">
              Open your progress
            </RouteLink>
          </div>
        </Card>
      </section>
    </article>
  )
}
