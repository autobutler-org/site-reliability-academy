import '@xterm/xterm/css/xterm.css'

import { useEffect, useMemo, useReducer } from 'react'

import {
  isDone,
  reduceMissions,
  situationOf,
  startMissions,
  type Mission,
  type MissionRecord,
  type MissionSender,
  type Seeded,
} from '@sra/engine/terminal'
import { characters } from '../../content/characters'
import { Avatar } from '../shared/Avatar'
import { Markdown } from '../shared/Markdown'
import styles from './Terminal.module.css'
import { useShellMission } from './useShellMission'

const SENDERS: Readonly<Record<MissionSender, string>> = {
  Morgan: 'morgan',
  Kai: 'kai',
  Alex: 'alex',
  Taylor: 'taylor',
  PagerDoody: 'pagerdoody',
}

export function Situation({ mission, seeded }: { mission: Mission; seeded: Seeded }) {
  return (
    <ul className={styles.situation} aria-label="Messages">
      {situationOf(mission, seeded).map((message) => {
        const who = characters[SENDERS[message.from]]
        return (
          <li key={message.text} className={styles.message}>
            <Avatar name={who.name} character={who} size={28} />
            <div>
              <strong>{who.name}</strong>
              <Markdown inline source={message.text} className={styles.messageText} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

interface TerminalMissionsProps {
  readonly missions: readonly Mission[]
  readonly newSeed: () => number
}

export function TerminalMissions({ missions, newSeed }: TerminalMissionsProps) {
  const [state, dispatch] = useReducer(reduceMissions, missions, (list) =>
    startMissions(
      list.map((m) => m.id),
      newSeed
    )
  )
  const mission = missions[state.current]
  const record = state.records[mission.id]
  const hasNext = state.current < missions.length - 1

  return (
    <div className={styles.missions}>
      <nav aria-label="Missions">
        <ol className={styles.missionList}>
          {missions.map((m, index) => (
            <li key={m.id}>
              <button
                type="button"
                className={styles.missionTab}
                aria-current={index === state.current ? 'step' : undefined}
                onClick={() => dispatch({ type: 'select', index })}
              >
                {index + 1}. {m.title}
                {state.records[m.id].solved && <span className={styles.solvedMark}> (solved)</span>}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <MissionPlayer
        key={`${mission.id}:${record.seed}`}
        mission={mission}
        record={record}
        onHint={() => dispatch({ type: 'hint' })}
        onSolved={() => dispatch({ type: 'solved' })}
        onNewBox={() => dispatch({ type: 'newBox', seed: newSeed() })}
        onNext={hasNext ? () => dispatch({ type: 'select', index: state.current + 1 }) : undefined}
      />
    </div>
  )
}

interface MissionPlayerProps {
  readonly mission: Mission
  readonly record: MissionRecord
  readonly onHint: () => void
  readonly onSolved: () => void
  readonly onNewBox: () => void
  readonly onNext?: () => void
}

function MissionPlayer({
  mission,
  record,
  onHint,
  onSolved,
  onNewBox,
  onNext,
}: MissionPlayerProps) {
  const seeded = useMemo(() => mission.seed(record.seed), [mission, record.seed])
  const { container, observed, showMe, reset } = useShellMission(mission, seeded)
  const goal = observed ? mission.goal(seeded, observed) : undefined
  const done = goal ? isDone(goal) : false
  const textHints = mission.hints.slice(0, Math.min(record.hintsUsed, mission.hints.length))
  const hintsLeft = record.hintsUsed < mission.hints.length

  useEffect(() => {
    if (done && !record.solved) onSolved()
  }, [done, record.solved, onSolved])

  return (
    <section className={styles.mission} aria-labelledby={`mission-${mission.id}`}>
      <h3 id={`mission-${mission.id}`}>{mission.title}</h3>
      <Situation mission={mission} seeded={seeded} />

      <div ref={container} className={styles.terminal} aria-label="Terminal" role="region" />
      <p className={styles.terminalHint}>
        Click the terminal and type. Up and down arrows bring back earlier commands.
      </p>

      <div className={styles.goal} aria-live="polite">
        <h4>{done ? 'Solved' : 'Goal'}</h4>
        {goal ? (
          <ul className={styles.goalParts}>
            {goal.map((part) => (
              <li key={part.id} className={styles.goalPart}>
                <span className="visually-hidden">{part.met ? 'Done: ' : 'Not yet: '}</span>
                <span aria-hidden="true">{part.met ? '✓' : '○'}</span>{' '}
                <Markdown inline source={part.text} />
              </li>
            ))}
          </ul>
        ) : (
          <p>Starting the box…</p>
        )}
      </div>

      {textHints.length > 0 && (
        <ol className={styles.hints} aria-label="Hints">
          {textHints.map((hint) => (
            <li key={hint}>
              <Markdown inline source={hint} />
            </li>
          ))}
        </ol>
      )}

      <div className={styles.actions}>
        {done && onNext && (
          <button type="button" className="button" onClick={onNext}>
            Next mission
          </button>
        )}
        {hintsLeft ? (
          <button type="button" className="button button-secondary" onClick={onHint}>
            Get a hint
          </button>
        ) : (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => showMe() && onHint()}
            disabled={done || !observed}
          >
            Show me
          </button>
        )}
        <button type="button" className="button button-secondary" onClick={() => void reset()}>
          Reset this box
        </button>
        <button type="button" className="button button-secondary" onClick={onNewBox}>
          Try a different box
        </button>
      </div>
      {record.hintsUsed > 0 && (
        <p className={styles.terminalHint}>
          Hints used: {record.hintsUsed}. Show me types a command for you to read; nothing runs
          until you press Enter.
        </p>
      )}
    </section>
  )
}
