import { useId, useMemo, useReducer, useState } from 'react'

import {
  act as step,
  allows,
  attemptOf,
  HINT_RUNGS,
  hopLabel,
  isSetSolved,
  observe,
  reduceSet,
  refKey,
  startCase,
  startSet,
  titleOf,
  unaidedOutcome,
  vantageOf,
  type Attempt,
  type CaseState,
  type Command,
  type FaultKind,
  type HopId,
  type Observation,
  type ObservationRef,
  type Panel,
  type PathAction,
  type PathModel,
  type PathScenario,
  type PathScenarioSet,
  type SetEvent,
  type SetState,
  type Table,
} from '@sra/engine/netpath'
import { characters } from '../../content/characters'
import { Markdown } from '../shared/Markdown'
import styles from './PathExplorer.module.css'

interface PathExplorerProps {
  readonly model: PathModel
  readonly set: PathScenarioSet
  readonly newSeed: () => number
}

const COMMANDS: Readonly<Record<Command, string>> = {
  dig: 'dig',
  curl: 'curl -v',
  openssl: 'openssl s_client',
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

export function PathExplorer({ model, set, newSeed }: PathExplorerProps) {
  const [state, dispatch] = useReducer(
    (current: SetState, event: SetEvent) => reduceSet(model, set, current, event),
    set,
    startSet
  )
  const scenario = set.scenarios[state.current]
  const current = state.cases[scenario.id]
  const solved = set.scenarios.filter((s) => state.attempts[s.id].length > 0).length
  const hasNext = state.current < set.scenarios.length - 1

  return (
    <div className={styles.explorer}>
      <nav aria-label="Scenarios">
        <ol className={styles.scenarioList}>
          {set.scenarios.map((s, index) => (
            <li key={s.id}>
              <button
                type="button"
                className={styles.scenarioTab}
                aria-current={index === state.current ? 'step' : undefined}
                onClick={() => dispatch({ type: 'select', index })}
              >
                {index + 1}. {s.title}
                {state.attempts[s.id].length > 0 && (
                  <>
                    {' '}
                    <span className={styles.solvedMark}>(solved)</span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <p className={styles.progress} role="status">
        {isSetSolved(set, state)
          ? `All ${set.scenarios.length} scenarios solved. The Keep is next, further down this page.`
          : `${solved} of ${set.scenarios.length} scenarios solved.`}
      </p>
      <CasePlayer
        key={`${scenario.id}:${current.seed}:${state.attempts[scenario.id].length}`}
        model={model}
        scenario={scenario}
        number={state.current + 1}
        current={current}
        act={(action) => dispatch({ type: 'act', action })}
        aided={{
          attempts: state.attempts[scenario.id],
          onAgain: () => dispatch({ type: 'again', seed: scenario.seed }),
          onNewLuck: () => dispatch({ type: 'again', seed: newSeed() }),
          onNext: hasNext
            ? () => dispatch({ type: 'select', index: state.current + 1 })
            : undefined,
        }}
      />
    </div>
  )
}

interface PathPlacementProps {
  readonly model: PathModel
  readonly scenario: PathScenario
  readonly seed: number
  readonly number: number
  readonly onResult: (passed: boolean) => void
}

export function PathPlacement({ model, scenario, seed, number, onResult }: PathPlacementProps) {
  const [current, setCurrent] = useState(() => startCase(scenario, seed))
  const act = (action: PathAction) => {
    const next = step(model, scenario, current, action)
    const outcome = unaidedOutcome(next)
    setCurrent(next)
    if (outcome !== 'pending') onResult(outcome === 'passed')
  }
  return (
    <CasePlayer model={model} scenario={scenario} number={number} current={current} act={act} />
  )
}

interface CasePlayerProps {
  readonly model: PathModel
  readonly scenario: PathScenario
  readonly number: number
  readonly current: CaseState
  readonly act: (action: PathAction) => void
  readonly aided?: {
    readonly attempts: readonly Attempt[]
    readonly onAgain: () => void
    readonly onNewLuck: () => void
    readonly onNext?: () => void
  }
}

function CasePlayer({ model, scenario, number, current, act, aided }: CasePlayerProps) {
  const heading = useId()
  const observations = useMemo(
    () => current.opened.map((ref) => observe(model, scenario, current.seed, ref)),
    [model, scenario, current.opened, current.seed]
  )
  const can = (action: PathAction) => allows(model, scenario, current, action)
  const wrong = current.placements.filter((placement) => !placement.correct)
  const hints = [scenario.hints.question, scenario.hints.look.text, scenario.hints.rulesOut].slice(
    0,
    current.hintsUsed
  )
  const lookRef = scenario.hints.look.ref

  return (
    <section className={styles.case} aria-labelledby={heading}>
      <h3 id={heading}>
        {number}. {scenario.title}
      </h3>
      <ul className={styles.messages} aria-label="Messages">
        {scenario.lines.map((line) => {
          const who = characters[line.speaker]
          return (
            <li key={line.text} className={styles.message}>
              <div>
                <strong>{who.name}</strong>
                <Markdown inline source={line.text} className={styles.messageText} />
              </div>
            </li>
          )
        })}
      </ul>

      <h4>Look</h4>
      <p className={styles.note}>
        The request path, in order. Open anything a hop offers. The client, DNS and TLS have no
        dashboard of their own: ask them with a command.
      </p>
      <ol className={styles.path} aria-label="Inkwell's request path">
        {model.hops.map((hop) => (
          <li key={hop.id} className={styles.hop}>
            <strong>{hop.id}</strong>
            <span className={styles.hopPlain}>{hop.plain}</span>
            <span className={styles.hopShared}>Shared by: {hop.sharedBy.toLowerCase()}</span>
            <span className={styles.hopLooks}>
              {scenario.available
                .filter((ref) => hopOf(ref) === hop.id)
                .map((ref) => (
                  <button
                    key={refKey(ref)}
                    type="button"
                    className="button button-secondary button-small"
                    disabled={!can({ type: 'inspect', ref })}
                    onClick={() => act({ type: 'inspect', ref })}
                  >
                    {lookLabel(ref)}
                  </button>
                ))}
            </span>
          </li>
        ))}
      </ol>
      <CommandBar
        model={model}
        scenario={scenario}
        opened={current.opened}
        onRun={(ref) => act({ type: 'inspect', ref })}
      />

      <h4>What you have opened</h4>
      <ol className={styles.observations}>
        {observations.map((observation) => (
          <li key={refKey(observation.ref)}>
            <ObservationCard observation={observation} />
          </li>
        ))}
      </ol>

      {hints.length > 0 && (
        <ol className={styles.hints} aria-label="Hints">
          {hints.map((hint, index) => (
            <li key={hint}>
              <Markdown inline source={hint} />{' '}
              {index === 1 && (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={!can({ type: 'inspect', ref: lookRef })}
                  onClick={() => act({ type: 'inspect', ref: lookRef })}
                >
                  Open it
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {current.stage === 'looking' && (
        <Choice
          legend="Place the failure: which hop is it on?"
          options={model.hops.map((hop) => ({ value: hop.id, label: `${hop.id}: ${hop.plain}` }))}
          submit="Place it here"
          onSubmit={(hop: HopId) => act({ type: 'place', hop })}
        />
      )}
      {wrong.length > 0 && (
        <div role="status">
          <ul className={styles.feedback} aria-label="Placements so far">
            {wrong.map((placement, index) => (
              <li key={index} className={styles.reply}>
                <strong>Not {hopLabel(model, placement.hop)}.</strong>{' '}
                <Markdown inline source={placement.feedback} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {current.stage === 'naming' && (
        <>
          <p className={styles.right} role="status">
            Right: it is on {hopLabel(model, scenario.fault.hop)}.
          </p>
          <Choice
            legend="What failed there?"
            options={(model.hops.find((hop) => hop.id === scenario.fault.hop)?.faults ?? []).map(
              (kind) => ({ value: kind, label: model.kinds[kind] })
            )}
            submit="That is what failed"
            onSubmit={(kind: FaultKind) => act({ type: 'name', kind })}
          />
          {current.namings.length > 0 && (
            <div role="status">
              <ul className={styles.feedback} aria-label="Answers so far">
                {current.namings.map((naming, index) => (
                  <li key={index} className={styles.reply}>
                    <Markdown inline source={naming.reply} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {!aided ? null : current.stage === 'solved' ? (
        <WrapUp
          model={model}
          scenario={scenario}
          current={current}
          attempts={aided.attempts}
          onAgain={aided.onAgain}
          onNewLuck={aided.onNewLuck}
          onNext={aided.onNext}
        />
      ) : (
        <div className={styles.actions}>
          {current.hintsUsed < HINT_RUNGS ? (
            <button
              type="button"
              className="button button-secondary"
              disabled={!can({ type: 'hint' })}
              onClick={() => act({ type: 'hint' })}
            >
              Get a hint
            </button>
          ) : (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => act({ type: 'showMe' })}
            >
              Show me
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function hopOf(ref: ObservationRef): HopId | undefined {
  switch (ref.type) {
    case 'dashboard':
    case 'logs':
    case 'timeSpent':
      return ref.hop
    case 'lbTargets':
      return 'lb'
    case 'reports':
    case 'changes':
    case 'command':
      return undefined
    default:
      return ref satisfies never
  }
}

function lookLabel(ref: ObservationRef): string {
  switch (ref.type) {
    case 'dashboard':
      return ref.split === 'region'
        ? 'Dashboard by region'
        : ref.split === 'status'
          ? 'Responses by status'
          : 'Dashboard'
    case 'logs':
      return 'Log'
    case 'timeSpent':
      return 'Where the time went'
    case 'lbTargets':
      return 'Targets'
    case 'reports':
      return 'Reports'
    case 'changes':
      return 'Changes'
    case 'command':
      return COMMANDS[ref.command]
    default:
      return ref satisfies never
  }
}

interface CommandBarProps {
  readonly model: PathModel
  readonly scenario: PathScenario
  readonly opened: readonly ObservationRef[]
  readonly onRun: (ref: ObservationRef) => void
}

function CommandBar({ model, scenario, opened, onRun }: CommandBarProps) {
  const id = useId()
  const commands = scenario.available.flatMap((ref) => (ref.type === 'command' ? [ref] : []))
  const [picked, setPicked] = useState(commands[0])
  const targets = [
    ...new Set(commands.filter((ref) => ref.command === picked.command).map((ref) => ref.target)),
  ]
  const vantages = commands
    .filter((ref) => ref.command === picked.command && ref.target === picked.target)
    .map((ref) => ref.from)
  const pick = (change: Partial<typeof picked>) => {
    const wanted = { ...picked, ...change }
    setPicked(
      commands.find(
        (ref) =>
          ref.command === wanted.command && ref.target === wanted.target && ref.from === wanted.from
      ) ??
        commands.find((ref) => ref.command === wanted.command && ref.target === wanted.target) ??
        commands.find((ref) => ref.command === wanted.command) ??
        picked
    )
  }
  const done = opened.some((ref) => refKey(ref) === refKey(picked))

  return (
    <fieldset className={styles.commandBar}>
      <legend>Run a command</legend>
      <label htmlFor={`${id}-command`}>Command</label>
      <select
        id={`${id}-command`}
        value={picked.command}
        onChange={(event) =>
          pick({ command: commands.find((ref) => ref.command === event.target.value)?.command })
        }
      >
        {[...new Set(commands.map((ref) => ref.command))].map((command) => (
          <option key={command} value={command}>
            {COMMANDS[command]}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-target`}>Target</label>
      <select
        id={`${id}-target`}
        value={picked.target}
        onChange={(event) => pick({ target: event.target.value })}
      >
        {targets.map((target) => (
          <option key={target} value={target}>
            {target}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-from`}>From</label>
      <select
        id={`${id}-from`}
        value={picked.from}
        onChange={(event) =>
          pick({ from: vantages.find((from) => from === event.target.value) ?? picked.from })
        }
      >
        {vantages.map((from) => (
          <option key={from} value={from}>
            {vantageOf(model, scenario, from).label}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="button button-secondary button-small"
        disabled={done}
        onClick={() => onRun(picked)}
      >
        Run
      </button>
      <span className={styles.note}>
        {done ? 'Already run: ' : 'Runs: '}
        {titleOf(model, scenario, picked)}
      </span>
    </fieldset>
  )
}

interface ChoiceProps<T extends string> {
  readonly legend: string
  readonly options: readonly { readonly value: T; readonly label: string }[]
  readonly submit: string
  readonly onSubmit: (value: T) => void
}

function Choice<T extends string>({ legend, options, submit, onSubmit }: ChoiceProps<T>) {
  const name = useId()
  const [value, setValue] = useState<T>()
  return (
    <fieldset className={styles.choice}>
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className={styles.option}>
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => setValue(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
      <button
        type="button"
        className="button"
        disabled={value === undefined}
        onClick={() => value !== undefined && onSubmit(value)}
      >
        {submit}
      </button>
    </fieldset>
  )
}

function ObservationCard({ observation }: { readonly observation: Observation }) {
  const { title, body } = observation
  return (
    <article className={styles.card} aria-label={title}>
      <h5>{title}</h5>
      {body.type === 'text' && <pre className={styles.output}>{body.text}</pre>}
      {body.type === 'table' && <DataTable table={body.table} />}
      {body.type === 'dashboard' && (
        <>
          <div className={styles.panels}>
            {body.panels.map((panel) => (
              <PanelChart key={panel.title} panel={panel} />
            ))}
          </div>
          {body.stats.map((line) => (
            <p key={line} className={styles.stat}>
              {line}
            </p>
          ))}
          <DataTable table={body.table} />
        </>
      )}
    </article>
  )
}

function DataTable({ table }: { readonly table: Table }) {
  return (
    <table className={styles.table}>
      <caption>{table.caption}</caption>
      <thead>
        <tr>
          {table.columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell, column) => (
              <td key={column}>
                <Markdown inline source={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PanelChart({ panel }: { readonly panel: Panel }) {
  const top = Math.max(...panel.today, ...panel.yesterday, 1e-9)
  const line = (values: readonly number[]) =>
    values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * 100
        const y = 38 - (value / top) * 34
        return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`
      })
      .join(' ')
  const round = (value: number) => (value >= 100 ? value.toFixed(0) : value.toFixed(1))
  const now = panel.today.at(-1) ?? 0
  const was = panel.yesterday.at(-1) ?? 0
  return (
    <section className={styles.panel}>
      <h6>{panel.title}</h6>
      <svg viewBox="0 0 100 40" role="img" aria-label={`${panel.title} over the last hour`}>
        <path d={line(panel.yesterday)} className={styles.yesterday} />
        <path d={line(panel.today)} className={styles.today} />
      </svg>
      <p className={styles.note}>
        Now {round(now)} {panel.unit}. Same time yesterday (faint line) {round(was)}. An hour ago{' '}
        {round(panel.today[0])}.
      </p>
    </section>
  )
}

interface WrapUpProps {
  readonly model: PathModel
  readonly scenario: PathScenario
  readonly current: CaseState
  readonly attempts: readonly Attempt[]
  readonly onAgain: () => void
  readonly onNewLuck: () => void
  readonly onNext?: () => void
}

function describeAttempt(attempt: Attempt): string {
  return `${plural(attempt.opened, 'observation')} opened, ${plural(attempt.hints, 'hint')}, ${plural(attempt.wrongPlacements, 'wrong placement')}${attempt.shown ? ', shown the answer' : ''}`
}

function WrapUp({ model, scenario, current, attempts, onAgain, onNewLuck, onNext }: WrapUpProps) {
  const kai = characters.kai
  const earlier = attempts.slice(0, -1)
  return (
    <section className={styles.wrapUp} aria-label="Wrap-up">
      <h4>
        {current.shown ? 'Shown' : 'Solved'}: {hopLabel(model, scenario.fault.hop)},{' '}
        {model.kinds[scenario.fault.kind].toLowerCase()}
      </h4>
      <div className={styles.message}>
        <div>
          <strong>{kai.name}</strong>
          <Markdown inline source={scenario.wrapUp} className={styles.messageText} />
          {current.early && (
            <p className={styles.note}>
              You placed it before the evidence was in:{' '}
              {current.early.possible.map((hop) => hopLabel(model, hop)).join(' and ')} still fit
              what you had opened.
              {current.early.settle &&
                ` "${titleOf(model, scenario, current.early.settle)}" would have settled it.`}{' '}
              Right this time; worth one more look next time.
            </p>
          )}
        </div>
      </div>
      <p>
        <strong>This attempt:</strong> {describeAttempt(attemptOf(scenario, current))}.
      </p>
      {earlier.length > 0 && (
        <>
          <p>Your earlier attempts at this scenario:</p>
          <ol className={styles.hints}>
            {earlier.map((attempt, index) => (
              <li key={index}>{describeAttempt(attempt)}</li>
            ))}
          </ol>
        </>
      )}
      <div className={styles.actions}>
        {onNext && (
          <button type="button" className="button" onClick={onNext}>
            Next scenario
          </button>
        )}
        <button type="button" className="button button-secondary" onClick={onAgain}>
          Play it again
        </button>
        <button type="button" className="button button-secondary" onClick={onNewLuck}>
          Play it with new numbers
        </button>
      </div>
    </section>
  )
}
