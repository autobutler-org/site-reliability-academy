import { useId, useMemo, useReducer, type FormEvent } from 'react'

import {
  completedScenarioCount,
  correctScenarioCount,
  createCluster,
  firstTryCorrectCount,
  isSessionGoalMet,
  majorityQuorum,
  OUTCOME_LABELS,
  quorumsOverlap,
  reduceSession,
  startSession,
  type ClusterState,
  type FailureScenario,
  type FailureScenarioSet,
  type ReplicaState,
  type ReplicationMode,
  type ReplicationRole,
  type SessionAction,
  type SessionState,
  type SimulationStep,
  type TraceEntry,
} from '@sra/engine/replicas'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table, type BadgeTone } from '../../ui'
import styles from './FailureModelPlayer.module.css'

export interface FailureModelPlayerProps {
  readonly set: FailureScenarioSet
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (summary: {
    readonly setId: string
    readonly correctCount: number
    readonly firstTryCorrectCount: number
    readonly totalScenarios: number
  }) => void
}

function formatRole(role: ReplicationRole): string {
  switch (role) {
    case 'leader':
      return 'Leader'
    case 'follower':
      return 'Follower'
    case 'peer':
      return 'Peer'
    default:
      return role satisfies never
  }
}

function roleTone(role: ReplicationRole): BadgeTone {
  return role === 'leader' ? 'accent' : 'neutral'
}

function formatModeSummary(mode: ReplicationMode, replicaCount: number): string {
  if (mode.kind === 'single-leader') {
    const syncLabel = mode.sync === 'synchronous' ? 'Synchronous' : 'Asynchronous'
    const failoverLabel = mode.failover === 'quorum' ? 'Quorum failover' : 'Unfenced failover'
    const quorum = majorityQuorum(replicaCount)
    return `Single-leader · ${syncLabel} · ${failoverLabel} (majority: ${quorum} of ${replicaCount})`
  }
  const sum = mode.readQuorum + mode.writeQuorum
  const overlapText = quorumsOverlap(mode.readQuorum, mode.writeQuorum, mode.replicaCount)
    ? `R + W = ${sum} > N (${mode.replicaCount})`
    : `R + W = ${sum} <= N (${mode.replicaCount})`
  return `Leaderless · N=${mode.replicaCount}, W=${mode.writeQuorum}, R=${mode.readQuorum} (${overlapText})`
}

function formatReplicaData(replica: ReplicaState): string {
  const entries = Object.entries(replica.data)
  if (entries.length === 0) return 'empty'
  return entries.map(([key, entry]) => `${key} = "${entry.value}" (v${entry.version})`).join(', ')
}

function describeTopologyText(
  cluster: ClusterState,
  phaseLabel: 'Initial topology' | 'Post-simulation topology'
): string {
  const modeSummary = formatModeSummary(cluster.mode, cluster.replicas.length)
  const zones = [...new Set(cluster.replicas.map((replica) => replica.zone))]
  const groupsText = cluster.partitionGroups
    .map((group, index) => {
      const members = group
        .map((id) => cluster.replicas.find((replica) => replica.id === id))
        .filter((replica): replica is ReplicaState => replica !== undefined)
        .map(
          (replica) =>
            `${replica.id} in ${replica.zone} (${formatRole(replica.role).toLowerCase()}, ${replica.alive ? 'up' : 'down'}, ${formatReplicaData(replica)})`
        )
        .join('; ')
      return cluster.partitionGroups.length > 1
        ? `Partition group ${index + 1}: ${members}`
        : members
    })
    .join(' | ')

  return `${phaseLabel}: ${cluster.replicas.length} replicas across ${zones.length} zone${zones.length === 1 ? '' : 's'}. Mode: ${modeSummary}. ${groupsText}.`
}

function stepBadge(step: SimulationStep): { readonly tone: BadgeTone; readonly label: string } {
  switch (step.kind) {
    case 'fault':
      return { tone: 'danger', label: `Fault (${step.fault.type})` }
    case 'operation':
      return {
        tone: 'accent',
        label: step.operation.type === 'write' ? 'Client write' : 'Client read',
      }
    case 'flushReplication':
      return { tone: 'neutral', label: 'Replication sync' }
    default:
      return step satisfies never
  }
}

function traceBadge(entry: TraceEntry): { readonly tone: BadgeTone; readonly label: string } {
  switch (entry.kind) {
    case 'fault':
      return { tone: 'danger', label: `Fault: ${entry.event.fault.type}` }
    case 'flushReplication':
      return { tone: 'neutral', label: `Synced (${entry.deliveredCount})` }
    case 'operation':
      if (entry.result.type === 'write') {
        return entry.result.accepted
          ? { tone: 'success', label: 'Write accepted' }
          : { tone: 'danger', label: 'Write refused' }
      }
      if (!entry.result.succeeded) {
        return { tone: 'danger', label: 'Read refused' }
      }
      return entry.result.stale
        ? { tone: 'danger', label: 'Stale read' }
        : { tone: 'success', label: 'Fresh read' }
    default:
      return entry satisfies never
  }
}

function traceDetail(entry: TraceEntry): string {
  switch (entry.kind) {
    case 'fault':
      return entry.event.summary
    case 'flushReplication':
      return `Delivered ${entry.deliveredCount} pending replication message(s).`
    case 'operation':
      return entry.result.reason
    default:
      return entry satisfies never
  }
}

interface TopologyViewProps {
  readonly cluster: ClusterState
  readonly phaseLabel: 'Initial topology' | 'Post-simulation topology'
  readonly idPrefix: string
}

function TopologyView({ cluster, phaseLabel, idPrefix }: TopologyViewProps) {
  const summaryId = `${idPrefix}-topology-summary`
  const textEquivalent = describeTopologyText(cluster, phaseLabel)
  const isPartitioned = cluster.partitionGroups.length > 1
  const zones = [...new Set(cluster.replicas.map((replica) => replica.zone))]

  return (
    <div className={styles.topologyBlock}>
      <p id={summaryId} className={styles.topologyText}>
        {textEquivalent}
      </p>
      <div
        className={styles.zoneGrid}
        role="group"
        aria-label={`${phaseLabel} diagram`}
        aria-describedby={summaryId}
      >
        {zones.map((zone) => {
          const zoneReplicas = cluster.replicas.filter((replica) => replica.zone === zone)
          return (
            <section key={zone} className={styles.zoneCard} aria-label={`Zone ${zone}`}>
              <h4 className={styles.zoneTitle}>{zone}</h4>
              <ul className={styles.replicaList}>
                {zoneReplicas.map((replica) => {
                  const groupIndex = cluster.partitionGroups.findIndex((group) =>
                    group.includes(replica.id)
                  )
                  return (
                    <li
                      key={replica.id}
                      className={replica.alive ? styles.replicaCard : styles.replicaCardDown}
                    >
                      <div className={styles.replicaHeader}>
                        <strong className={styles.mono}>{replica.id}</strong>
                        <div className={styles.badgeRow}>
                          <Badge tone={roleTone(replica.role)}>{formatRole(replica.role)}</Badge>
                          <Badge tone={replica.alive ? 'success' : 'danger'}>
                            {replica.alive ? 'Up' : 'Down'}
                          </Badge>
                          {isPartitioned && groupIndex >= 0 && (
                            <Badge tone="neutral">Group {groupIndex + 1}</Badge>
                          )}
                        </div>
                      </div>
                      <p className={styles.replicaData}>{formatReplicaData(replica)}</p>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function stepLabel(step: SimulationStep): string {
  return step.kind === 'operation' ? step.operation.label : step.label
}

function scenarioNavStatus(
  scenario: FailureScenario,
  state: SessionState
): 'correct' | 'missed' | 'pending' {
  const latest = state.attempts[scenario.id]?.at(-1)
  if (!latest) return 'pending'
  return latest.correct ? 'correct' : 'missed'
}

export function FailureModelPlayer({
  set,
  initialSeed,
  newSeed,
  onGoalMet,
}: FailureModelPlayerProps) {
  const [state, dispatch] = useReducer(
    (current: SessionState, action: SessionAction) => reduceSession(set, current, action),
    { set, initialSeed },
    (init) => startSession(init.set, init.initialSeed)
  )

  const idPrefix = useId()
  const scenario = set.scenarios[state.currentIndex]
  const progress = state.scenarios[scenario.id]
  const initialCluster = useMemo(
    () => createCluster(scenario.replicas, scenario.mode, scenario.initialData),
    [scenario]
  )

  const correctCount = correctScenarioCount(set, state)
  const completedCount = completedScenarioCount(set, state)
  const goalMet = isSessionGoalMet(set, state)
  const hasNext = state.currentIndex < set.scenarios.length - 1
  const displayedCluster =
    progress.status === 'revealed' ? progress.result.finalState : initialCluster
  const displayedPhase =
    progress.status === 'revealed' ? 'Post-simulation topology' : 'Initial topology'

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = reduceSession(set, state, { type: 'submitPrediction' })
    dispatch({ type: 'submitPrediction' })
    if (!goalMet && isSessionGoalMet(set, next)) {
      onGoalMet?.({
        setId: set.id,
        correctCount: correctScenarioCount(set, next),
        firstTryCorrectCount: firstTryCorrectCount(set, next),
        totalScenarios: set.scenarios.length,
      })
    }
  }

  return (
    <div className={styles.player}>
      <Card as="section" aria-labelledby={`${idPrefix}-set-title`}>
        <div className={styles.headerRow}>
          <div>
            <Heading level={2} id={`${idPrefix}-set-title`}>
              {set.title}
            </Heading>
            <p className={styles.description}>{set.summary}</p>
          </div>
          <div className={styles.badgeRow}>
            <Badge tone={goalMet ? 'success' : 'neutral'}>
              {goalMet ? 'Goal met' : 'In progress'}
            </Badge>
            <Badge tone="accent">
              Goal: {set.requiredCorrect} of {set.scenarios.length} correct
            </Badge>
          </div>
        </div>

        <nav aria-label="Failure model scenarios">
          <ol className={styles.scenarioList}>
            {set.scenarios.map((item, index) => {
              const status = scenarioNavStatus(item, state)
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={styles.scenarioTab}
                    aria-current={index === state.currentIndex ? 'step' : undefined}
                    onClick={() => dispatch({ type: 'selectScenario', index })}
                  >
                    {index + 1}. {item.title}
                    {status === 'correct' && <span className={styles.tabStatus}> (correct)</span>}
                    {status === 'missed' && <span className={styles.tabStatus}> (missed)</span>}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <div className={styles.statusRow}>
          <p className={goalMet ? styles.statusPass : styles.statusInfo} role="status">
            {goalMet
              ? `Goal met: ${correctCount} of ${set.scenarios.length} scenarios predicted correctly (required: ${set.requiredCorrect}).`
              : `${correctCount} of ${set.scenarios.length} scenarios predicted correctly (goal: ${set.requiredCorrect}).`}
          </p>
          <div className={styles.buttonGroup}>
            {newSeed && (
              <Button
                variant="secondary"
                size="small"
                onClick={() => dispatch({ type: 'reseed', seed: newSeed() })}
              >
                New tie-break seed
              </Button>
            )}
            {completedCount > 0 && (
              <Button
                variant="secondary"
                size="small"
                onClick={() => dispatch({ type: 'resetAll' })}
              >
                Reset set
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card as="section" aria-labelledby={`${idPrefix}-scenario-title`}>
        <div className={styles.headerRow}>
          <div>
            <Heading level={3} id={`${idPrefix}-scenario-title`}>
              {state.currentIndex + 1}. {scenario.title}
            </Heading>
            <p className={styles.description}>{scenario.summary}</p>
          </div>
          <div className={styles.badgeRow}>
            <Badge tone="neutral">{scenario.product}</Badge>
            <span className={styles.modePill}>
              {formatModeSummary(scenario.mode, scenario.replicas.length)}
            </span>
          </div>
        </div>

        <ul className={styles.messages} aria-label="Incident briefing">
          {scenario.briefing.map((line) => {
            const who = characters[line.speaker]
            return (
              <li key={`${line.speaker}:${line.text}`} className={styles.message}>
                <strong>{who ? who.name : line.speaker}:</strong> {line.text}
              </li>
            )
          })}
        </ul>

        <div className={styles.sectionBlock}>
          <Heading level={4}>{displayedPhase}</Heading>
          <TopologyView
            cluster={displayedCluster}
            phaseLabel={displayedPhase}
            idPrefix={`${idPrefix}-${scenario.id}`}
          />
        </div>

        <div className={styles.sectionBlock}>
          <Heading level={4}>Planned fault and operations</Heading>
          <ol className={styles.stepList} aria-label="Planned fault and operations">
            {scenario.steps.map((step, index) => {
              const badge = stepBadge(step)
              return (
                <li key={`${index}:${stepLabel(step)}`} className={styles.stepItem}>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                  <span>{stepLabel(step)}</span>
                </li>
              )
            })}
          </ol>
        </div>

        {progress.status === 'predicting' ? (
          <form className={styles.predictionForm} onSubmit={handleSubmit}>
            <fieldset className={styles.choiceGroup}>
              <legend className={styles.choiceLegend}>
                Predict the outcome before running the simulation
              </legend>
              {scenario.choices.map((choice) => (
                <label key={choice} className={styles.choiceOption}>
                  <input
                    type="radio"
                    name={`${idPrefix}-${scenario.id}-prediction`}
                    value={choice}
                    checked={progress.selected === choice}
                    onChange={() => dispatch({ type: 'choosePrediction', choice })}
                  />
                  <span>{OUTCOME_LABELS[choice]}</span>
                </label>
              ))}
            </fieldset>

            <div className={styles.actions}>
              <Button type="submit" disabled={progress.selected === null}>
                Run simulation and compare
              </Button>
            </div>
          </form>
        ) : (
          <section
            className={progress.correct ? styles.verdictMatch : styles.verdictMiss}
            aria-label="Simulation comparison"
          >
            <div className={styles.verdictHeader}>
              <Badge tone={progress.correct ? 'success' : 'danger'}>
                {progress.correct ? 'Prediction matched' : 'Prediction missed'}
              </Badge>
              <span className={styles.note}>Seed #{progress.result.seed}</span>
            </div>

            <dl className={styles.comparisonList}>
              <div className={styles.comparisonRow}>
                <dt>Your prediction</dt>
                <dd>{OUTCOME_LABELS[progress.predicted]}</dd>
              </div>
              <div className={styles.comparisonRow}>
                <dt>Model outcome</dt>
                <dd>{OUTCOME_LABELS[progress.result.outcome.classification]}</dd>
              </div>
            </dl>

            <p className={styles.explanation}>{scenario.explanation}</p>

            <Table
              caption={`Computed outcome metrics for ${scenario.title}`}
              rowHeader="metric"
              columns={[
                { id: 'metric', header: 'Outcome' },
                { id: 'value', header: 'Result' },
              ]}
              rows={[
                {
                  id: 'writes',
                  cells: {
                    metric: 'Client writes',
                    value: `${progress.result.outcome.writesAccepted} accepted, ${progress.result.outcome.writesRefused} refused`,
                  },
                },
                {
                  id: 'reads',
                  cells: {
                    metric: 'Client reads',
                    value: `${progress.result.outcome.freshReads} fresh, ${progress.result.outcome.staleReads} stale, ${progress.result.outcome.readsRefused} refused`,
                  },
                },
                {
                  id: 'election',
                  cells: {
                    metric: 'New leader elected',
                    value: progress.result.outcome.newLeaderElected
                      ? `Yes (${progress.result.outcome.electedLeaders
                          .map((entry) => `${entry.replicaId} in ${entry.zone}`)
                          .join(', ')})`
                      : 'No',
                  },
                },
                {
                  id: 'lost-writes',
                  cells: {
                    metric: 'Acknowledged write lost',
                    value: progress.result.outcome.acknowledgedWriteLost
                      ? `Yes (${progress.result.outcome.lostWrites
                          .map((entry) => `${entry.key} = "${entry.value}"`)
                          .join(', ')})`
                      : 'No',
                  },
                },
                {
                  id: 'split-brain',
                  cells: {
                    metric: 'Split brain (both sides accepted writes)',
                    value: progress.result.outcome.splitBrain ? 'Yes' : 'No',
                  },
                },
              ]}
            />

            <div className={styles.sectionBlock}>
              <Heading level={4}>Execution trace</Heading>
              <ol className={styles.traceList} aria-label="Execution trace">
                {progress.result.trace.map((entry, index) => {
                  const badge = traceBadge(entry)
                  return (
                    <li key={`${index}:${entry.label}`} className={styles.traceItem}>
                      <div className={styles.traceHeader}>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        <strong>{entry.label}</strong>
                      </div>
                      <p className={styles.traceDetail}>{traceDetail(entry)}</p>
                    </li>
                  )
                })}
              </ol>
            </div>

            <div className={styles.actions}>
              {hasNext && (
                <Button
                  onClick={() =>
                    dispatch({ type: 'selectScenario', index: state.currentIndex + 1 })
                  }
                >
                  Next scenario
                </Button>
              )}
              <Button variant="secondary" onClick={() => dispatch({ type: 'retryScenario' })}>
                Try this scenario again
              </Button>
            </div>
          </section>
        )}
      </Card>
    </div>
  )
}
