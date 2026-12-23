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
    body: 'The course runs across Acts I–VI and an Epilogue, from foundations and on-call triage through change, observability, resilience, and AI. Each module pairs lectures and hands-on practice exercises with an outage at the end that you diagnose and fix without an AI assistant—followed by a debrief and postmortem, a rematch from Act II onward, and prevention work from Act III onward—and each act closes with a final.',
  },
  {
    id: 'bring-your-ai',
    title: 'Bring your own AI assistant',
    badge: 'Your own tools',
    tone: 'neutral',
    body: 'Connect your own AI assistant while learning concepts and building through lectures and practice exercises. When a module outage or act final begins, AI stays off so you build the habit of forming and testing your own hypotheses—the judgment you need when you build and supervise an on-call agent in Act VI.',
  },
  {
    id: 'browser-then-cloud',
    title: 'The browser first, then the cloud',
    badge: 'Free to start',
    tone: 'success',
    body: 'Early modules run free in your browser with a simulated cluster, terminal, dashboards, and incident tools. Once the fundamentals are yours, later modules move into real clusters coordinated by the web console.',
  },
]

const TRACK_BADGES: Readonly<
  Record<TrackId, { readonly label: string; readonly tone: BadgeTone }>
> = {
  practitioner: { label: 'Preserved track', tone: 'neutral' },
  everyone: { label: 'Browser only', tone: 'success' },
}

export function Landing() {
  return (
    <article className={styles.landing}>
      <header className={styles.hero}>
        <Heading level={1}>Learn Site Reliability Engineering by doing the job</Heading>
        <p className={styles.lede}>
          A self-paced course built around real on-call work. Start free in your browser at a
          made-up company called Inkwell, move into real clusters as you advance, and finish holding
          the pager for a system you have learned to measure, fix, and improve.
        </p>
      </header>

      <Card as="section" aria-labelledby="start-free-title">
        <Heading level={2} id="start-free-title">
          Free to start
        </Heading>
        <ul className={styles.costList}>
          <li>
            <strong>The browser experience is free to start.</strong> Explore the Acts course map,
            play the browser modules, and work through the preserved browser tracks with no setup or
            sign-in required.
          </li>
          <li>
            <strong>Bring your own AI for learning and building.</strong> Use your own AI assistant
            during lectures and practice exercises; AI stays turned off during module outages and
            act finals.
          </li>
          <li>
            <strong>Real clusters later in the course.</strong> Later modules move from your browser
            into real clusters, and cloud-account labs put billing alerts and teardown checks first
            to keep cloud spend low.
          </li>
        </ul>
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
          Explore the Acts course map or start a browser track with no sign-in required. Sign in
          later when you are ready to track graded attempts.
        </p>

        <Card as="section" aria-labelledby="acts-card">
          <div className={styles.cardHeader}>
            <Heading level={3} id="acts-card">
              Acts and Modules
            </Heading>
            <Badge tone="accent">Acts I–VI + Epilogue</Badge>
          </div>
          <p className={styles.cardBody}>
            Six acts and an epilogue covering foundations, on-call triage, change, observability,
            resilience, and AI. Each module pairs lectures and hands-on practice with a no-AI outage
            at the end.
          </p>
          <div className={styles.actions}>
            <RouteLink to="/acts" appearance="primary">
              Explore Acts and Modules
            </RouteLink>
          </div>
        </Card>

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
          Both preserved tracks start with the same first week at Inkwell and meet the same
          incidents from different seats. A product owner and an engineer who both finish can sit in
          the same SLO review and understand each other.
        </p>
        <Card as="section" aria-labelledby="returning-card">
          <div className={styles.cardHeader}>
            <Heading level={3} id="returning-card">
              Already started?
            </Heading>
            <Badge>Saved in this browser</Badge>
          </div>
          <p className={styles.cardBody}>
            Progress on the preserved browser tracks is saved in this browser. Open your progress
            page to check what you have finished or export a copy.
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
