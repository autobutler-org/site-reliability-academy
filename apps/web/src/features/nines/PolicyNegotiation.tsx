import { useEffect, useId, useRef, useState, type Ref } from 'react'

import {
  negotiate,
  playAgreedQuarter,
  summarize,
  type AgreedClause,
  type AgreedQuarter,
  type DecisionScenario,
  type DecisionType,
  type Negotiation,
  type NegotiationNode,
  type SprintOutcome,
} from '@sra/engine/decision'
import { delivered, minutes, money, plural, signedMinutes, target } from './format'
import { Message, Total } from './NinesGame'
import styles from './Nines.module.css'

const SEED = 1

const MODULE_5_CARD: Record<DecisionType, string> = {
  ship: 'Ship',
  fix: 'Fix',
  override: 'Override',
  hold: 'Hold',
  buyNine: 'Buy a nine',
  dropNine: 'Drop a nine',
  promise100: 'Promise 100%',
}

interface PolicyNegotiationProps {
  readonly scenario: DecisionScenario
  readonly negotiation: Negotiation
}

export function PolicyNegotiation({ scenario, negotiation }: PolicyNegotiationProps) {
  const [choices, setChoices] = useState<readonly string[]>([])
  const [signed, setSigned] = useState(false)
  const [revealed, setRevealed] = useState(0)
  const [earlier, setEarlier] = useState<readonly (readonly string[])[]>([])
  const focusTarget = useRef<HTMLHeadingElement>(null)
  const moved = choices.length + (signed ? 1 : 0) + revealed

  useEffect(() => {
    if (moved > 0) focusTarget.current?.focus()
  }, [moved])

  const talks = negotiate(negotiation, choices)
  const quarter = signed ? playAgreedQuarter(scenario, SEED, talks.terms) : undefined
  const finished = quarter !== undefined && revealed >= scenario.turns
  const { policy, contract } = scenario

  function restart() {
    if (finished) setEarlier([...earlier, choices])
    setChoices([])
    setSigned(false)
    setRevealed(0)
  }

  return (
    <div className={styles.game}>
      <Message line={scenario.lines.intro} />
      {policy && (
        <p className={styles.status}>
          SLO {policy.sloLabel} · Budget {minutes(policy.windowBudgetMinutes.value)}
          {contract ? ` · ${contract.name} SLA ${target(contract.slaTarget)} a sprint` : ''}
        </p>
      )}

      {talks.exchanges.length > 0 && (
        <section className={styles.card} aria-labelledby="policy-talks">
          <h3 id="policy-talks">The negotiation so far</h3>
          <ol className={styles.clauses}>
            {talks.exchanges.map(({ node, option }) => (
              <li key={node.id} className={styles.clause}>
                <p className={styles.exchangeTopic}>{node.topic}</p>
                <Message line={node.ask} />
                <p className={styles.position}>
                  <strong>You:</strong> {option.label}
                </p>
                <Message line={option.reply} />
              </li>
            ))}
          </ol>
        </section>
      )}

      {!signed && talks.current && (
        <Position
          node={talks.current}
          step={negotiation.topics.indexOf(talks.current.topic) + 1}
          steps={negotiation.topics.length}
          headingRef={focusTarget}
          onChoose={(id) => setChoices([...choices, id])}
        />
      )}

      {talks.clauses.length > 0 && (
        <Policy
          clauses={talks.clauses}
          title={
            signed
              ? 'The signed policy'
              : talks.current
                ? 'The policy so far'
                : 'The policy to sign'
          }
          headingRef={!signed && !talks.current ? focusTarget : undefined}
        >
          {!signed && !talks.current && (
            <p className={styles.actions}>
              <button type="button" className="button" onClick={() => setSigned(true)}>
                Sign it and start the quarter
              </button>
              <button type="button" className="button button-secondary" onClick={restart}>
                Start the negotiation over
              </button>
            </p>
          )}
        </Policy>
      )}

      {quarter && (
        <>
          <Message line={scenario.lines.signed} />
          {quarter.sprints.slice(0, revealed).map((sprint) => (
            <Sprint
              key={sprint.turn}
              scenario={scenario}
              quarter={quarter}
              sprint={sprint}
              headingRef={!finished && sprint.turn === revealed - 1 ? focusTarget : undefined}
            />
          ))}
          {finished ? (
            <Review
              scenario={scenario}
              negotiation={negotiation}
              quarter={quarter}
              earlier={earlier}
              headingRef={focusTarget}
              onRestart={restart}
            />
          ) : (
            <p className={styles.actions}>
              <button type="button" className="button" onClick={() => setRevealed(revealed + 1)}>
                Play sprint {revealed + 1} of {scenario.turns}
              </button>
            </p>
          )}
        </>
      )}
    </div>
  )
}

function Position({
  node,
  step,
  steps,
  headingRef,
  onChoose,
}: {
  node: NegotiationNode
  step: number
  steps: number
  headingRef: Ref<HTMLHeadingElement>
  onChoose: (id: string) => void
}) {
  const id = useId()
  return (
    <section className={styles.card} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} ref={headingRef} tabIndex={-1}>
        Clause {step} of {steps}: {node.topic}
      </h3>
      <Message line={node.ask} />
      {!node.ask && <p className={styles.choiceDetail}>Devon pushed back. Hold, or give way?</p>}
      <ul className={styles.choices}>
        {node.options.map((option) => (
          <li key={option.id} className={styles.choice}>
            <button
              type="button"
              className="button button-secondary"
              aria-describedby={option.detail ? `${id}-${option.id}` : undefined}
              onClick={() => onChoose(option.id)}
            >
              {option.label}
            </button>
            {option.detail && (
              <p id={`${id}-${option.id}`} className={styles.choiceDetail}>
                {option.detail}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Policy({
  clauses,
  title,
  headingRef,
  children,
}: {
  clauses: readonly AgreedClause[]
  title: string
  headingRef?: Ref<HTMLHeadingElement>
  children?: React.ReactNode
}) {
  const id = useId()
  return (
    <section className={styles.card} aria-labelledby={id}>
      <h3 id={id} ref={headingRef} tabIndex={-1}>
        {title}
      </h3>
      <ul className={styles.clauses}>
        {clauses.map((clause) => (
          <li key={clause.topic} className={styles.clause}>
            <strong>{clause.topic}:</strong> {clause.text}
          </li>
        ))}
      </ul>
      {children}
    </section>
  )
}

function budgetText(remaining: number, spent: boolean): string {
  return `${signedMinutes(remaining)} (${spent ? 'spent' : 'budget left'})`
}

function Sprint({
  scenario,
  quarter,
  sprint,
  headingRef,
}: {
  scenario: DecisionScenario
  quarter: AgreedQuarter
  sprint: SprintOutcome
  headingRef?: Ref<HTMLHeadingElement>
}) {
  const id = useId()
  const { report, before, after } = sprint
  const feature = scenario.roadmap.find((item) => item.id === report.shipped)
  const fix = scenario.fixes?.find((item) => item.id === report.fixed)
  const budget = scenario.policy?.windowBudgetMinutes.value ?? 0
  const countsEverything = quarter.terms.excluded.length === 0
  return (
    <section className={styles.card} aria-labelledby={id}>
      <h3 id={id} ref={headingRef} tabIndex={-1}>
        Sprint {sprint.turn + 1} of {scenario.turns}
      </h3>
      <p className={styles.choiceDetail}>
        Going in, the policy counts {budgetText(before.remainingMinutes, before.spent)} of the
        rolling {minutes(budget)}.
      </p>
      <Message line={scenario.lines[`ruling.${sprint.ruling}`]} />
      <Message line={scenario.lines[report.reaction]} />
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Sprint {sprint.turn + 1}, in numbers</caption>
          <tbody>
            <Total
              label="The team’s sprint"
              value={feature ? `Launched ${feature.name}` : fix ? `Built ${fix.name}` : 'Nothing'}
            />
            <Total label="Downtime users felt" value={minutes(report.downtimeMinutes)} />
            <Total
              label="Budget left, by the policy’s count"
              value={budgetText(after.remainingMinutes, after.spent)}
            />
            {!countsEverything && (
              <Total
                label="Budget left, counting everything users felt"
                value={budgetText(budget - after.feltMinutes, budget - after.feltMinutes <= 0)}
              />
            )}
            {scenario.contract && (
              <Total
                label={`${scenario.contract.name} SLA`}
                value={report.contractStatus === 'breached' ? 'Breached' : 'Met'}
              />
            )}
            <Total label="Profit" value={money(report.profit)} />
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Review({
  scenario,
  negotiation,
  quarter,
  earlier,
  headingRef,
  onRestart,
}: {
  scenario: DecisionScenario
  negotiation: Negotiation
  quarter: AgreedQuarter
  earlier: readonly (readonly string[])[]
  headingRef: Ref<HTMLHeadingElement>
  onRestart: () => void
}) {
  const summary = summarize(scenario, quarter.state)
  const { leak } = quarter
  const runs = [
    ...earlier.map((choices) =>
      playAgreedQuarter(scenario, SEED, negotiate(negotiation, choices).terms)
    ),
    quarter,
  ]
  return (
    <section className={styles.card} aria-labelledby="policy-review">
      <h3 id="policy-review" ref={headingRef} tabIndex={-1}>
        Morgan’s review
      </h3>
      <Message line={scenario.lines[leak ? `review.${leak.ruling}` : 'review.held']} />
      <p className={styles.takeaway}>
        {leak
          ? `The policy let a launch through on a spent budget in sprint ${leak.turn + 1}, and ${plural(summary.overrides, 'launch', 'launches')} went out that way over the quarter.`
          : 'The policy held: no launch went out while users’ budget was spent.'}
      </p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption>The quarter, in total</caption>
          <tbody>
            <Total label="Profit" value={money(summary.profit)} />
            <Total
              label="Features launched"
              value={`${summary.shipped.length} of ${scenario.roadmap.length}`}
            />
            <Total label="Reliability fixes built" value={String(summary.fixes.length)} />
            <Total label="Launches on a spent budget" value={String(summary.overrides)} />
            <Total label="Downtime users felt" value={minutes(summary.downtimeMinutes)} />
            <Total label="Availability delivered" value={delivered(summary.delivered)} />
            {scenario.contract && (
              <Total
                label={`${scenario.contract.name} SLA`}
                value={`${summary.contractTurnsMet} of ${scenario.turns} sprints met`}
              />
            )}
          </tbody>
        </table>
      </div>

      <h4>Pair with a product owner</h4>
      <p>
        Someone playing Reliability for Everyone module 5, “Launch or fix?”, runs this same quarter
        from the product owner’s seat, with the same incidents and the same luck. They get your
        quarter by choosing:{' '}
        <strong>
          {quarter.state.decisions.map((decision) => MODULE_5_CARD[decision.type]).join(', ')}
        </strong>
        . Compare sprint 3 and sprint 4.
      </p>

      <h4>Your agreements</h4>
      <p className={styles.note}>
        Only your own, from this visit, oldest first. Every quarter meets the same incidents and the
        same luck, so only the policy differs.
      </p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Your agreements this visit</caption>
          <thead>
            <tr>
              <th scope="col">Agreement</th>
              <th scope="col">Policy held</th>
              <th scope="col">Features</th>
              <th scope="col">SLA met</th>
              <th scope="col">Profit</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run, index) => {
              const total = summarize(scenario, run.state)
              return (
                <tr key={index}>
                  <th scope="row">{index === runs.length - 1 ? 'This one' : index + 1}</th>
                  <td>{run.leak ? `No, from sprint ${run.leak.turn + 1}` : 'Yes'}</td>
                  <td>{total.shipped.length}</td>
                  <td>
                    {total.contractTurnsMet} of {scenario.turns}
                  </td>
                  <td>{money(total.profit)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.actions}>
        <button type="button" className="button button-secondary" onClick={onRestart}>
          Negotiate again
        </button>
      </p>
    </section>
  )
}
