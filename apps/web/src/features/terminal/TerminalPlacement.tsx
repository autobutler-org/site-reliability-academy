import '@xterm/xterm/css/xterm.css'

import { useMemo } from 'react'

import { isDone, type Mission } from '@sra/engine/terminal'
import { Button } from '../../ui'
import styles from './Terminal.module.css'
import { Situation } from './TerminalMissions'
import { useShellMission } from './useShellMission'

interface TerminalPlacementProps {
  readonly mission: Mission
  readonly seed: number
  readonly onResult: (passed: boolean) => void
}

export function TerminalPlacement({ mission, seed, onResult }: TerminalPlacementProps) {
  const seeded = useMemo(() => mission.seed(seed), [mission, seed])
  const { container, observed, check } = useShellMission(mission, seeded)
  const submit = async () => {
    const result = await check()
    if (result) onResult(isDone(mission.goal(seeded, result)))
  }

  return (
    <section className={styles.mission} aria-labelledby={`placement-${mission.id}`}>
      <h3 id={`placement-${mission.id}`}>{mission.title}</h3>
      <Situation mission={mission} seeded={seeded} />
      <div ref={container} className={styles.terminal} aria-label="Terminal" role="region" />
      <p className={styles.terminalHint}>
        Click the terminal and type. Up and down arrows bring back earlier commands.
      </p>
      <p>
        Do what the messages ask, then check your work. The check looks at what you left on the box,
        and you get it once.
      </p>
      <div className={styles.actions}>
        <Button disabled={!observed} onClick={() => void submit()}>
          Check my work
        </Button>
      </div>
    </section>
  )
}
