import { useId, useState, type FormEvent } from 'react'

import type { Symptom } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import { health, summary } from '@sra/engine/cluster'
import type { PathAction } from '@sra/engine/netpath'
import { situationOf } from '@sra/engine/terminal'

import { CasePlayer } from '../features/netpath'
import type { ShellResult } from '../features/terminal/shellRuntime'
import { Badge, Button, Card, Heading, Table, type BadgeTone, type TableColumn } from '../ui'
import {
  formatFallbackNotice,
  formatRuntimeError,
  formatRuntimeLabel,
  formatSelectionError,
  isClusterRunnerUnavailable,
  MODE_LABELS,
  TELEMETRY_LABELS,
  type LabSymptomReport,
  type SelectedRuntime,
} from './adapter'
import type { ClusterRunnerAdapter } from './clusterRunnerAdapter'
import type { ExternalBrowserK8sAdapter } from './externalK8sAdapter'
import type { FeauxbernetesAction, FeauxbernetesAdapter } from './feauxbernetesAdapter'
import styles from './LabWorkspace.module.css'
import type { NetpathAdapter } from './netpathAdapter'
import type { ActiveLabAdapter } from './registry'
import type { ShellMissionAdapter } from './terminalAdapter'
import type { LabRuntimeController } from './useLabRuntime'

export type LabWorkspaceProps = {
  readonly controller: LabRuntimeController
  readonly paused?: boolean
}

const SYMPTOM_COLUMNS: readonly TableColumn[] = [
  { id: 'symptom', header: 'Symptom' },
  { id: 'state', header: 'State' },
]

function symptomBadge(symptom: Symptom): { readonly label: string; readonly tone: BadgeTone } {
  switch (symptom.state) {
    case 'present':
      return { label: 'Active', tone: 'danger' }
    case 'absent':
      return { label: 'Cleared', tone: 'success' }
    case 'unknown':
      return { label: 'Pending', tone: 'neutral' }
    default:
      return assertNever(symptom.state)
  }
}

function RuntimeSummaryHeader({ selected }: { readonly selected: SelectedRuntime }) {
  const fallbackNotice = formatFallbackNotice(selected)
  return (
    <div className={styles.metaBlock}>
      <dl className={styles.metaList}>
        <div className={styles.metaRow}>
          <dt>Runtime</dt>
          <dd>{formatRuntimeLabel(selected.runtime)}</dd>
        </div>
        <div className={styles.metaRow}>
          <dt>Execution mode</dt>
          <dd>{MODE_LABELS[selected.mode]}</dd>
        </div>
        <div className={styles.metaRow}>
          <dt>Memory budget</dt>
          <dd>{selected.memoryBudgetMb} MB</dd>
        </div>
        <div className={styles.metaRow}>
          <dt>Telemetry</dt>
          <dd>{TELEMETRY_LABELS[selected.telemetry]}</dd>
        </div>
      </dl>
      {fallbackNotice && <p className={styles.fallbackNotice}>{fallbackNotice}</p>}
    </div>
  )
}

function SymptomSection({
  report,
  onRefresh,
  disabled,
}: {
  readonly report: LabSymptomReport
  readonly onRefresh: () => void
  readonly disabled: boolean
}) {
  return (
    <div className={styles.subsection}>
      <div className={styles.subsectionHeader}>
        <Heading level={3} size="sm">
          Symptom checks
        </Heading>
        <Button variant="secondary" size="small" onClick={onRefresh} disabled={disabled}>
          Check symptoms
        </Button>
      </div>
      <p className={styles.hint} aria-live="polite">
        {report.summary}
      </p>
      <Table
        caption="Current lab symptom checks"
        columns={SYMPTOM_COLUMNS}
        rowHeader="symptom"
        rows={report.symptoms.map((symptom) => {
          const badge = symptomBadge(symptom)
          return {
            id: symptom.id,
            cells: {
              symptom: <span className={styles.mono}>{symptom.id}</span>,
              state: <Badge tone={badge.tone}>{badge.label}</Badge>,
            },
          }
        })}
      />
    </div>
  )
}

function FeauxbernetesPanel({
  adapter,
  disabled,
  onAction,
}: {
  readonly adapter: FeauxbernetesAdapter
  readonly disabled: boolean
  readonly onAction: (action: FeauxbernetesAction) => Promise<void>
}) {
  const cluster = adapter.getClusterState()
  if (!cluster) return null

  const apps = Object.keys(cluster.wishes)
  const offlineBoxes = cluster.boxes.filter((box) => !box.on)

  return (
    <div className={styles.subsection}>
      <Heading level={3} size="sm">
        Simulated cluster
      </Heading>
      <ul className={styles.list}>
        {apps.map((app) => {
          const appSummary = summary(cluster, app)
          const appHealth = health(cluster, app)
          const version = cluster.wishes[app]?.version ?? 'unknown'
          const tone: BadgeTone =
            appHealth === 'Healthy' ? 'success' : appHealth === 'Progressing' ? 'accent' : 'danger'
          return (
            <li key={app} className={styles.listRow}>
              <div className={styles.listRowInfo}>
                <span className={styles.mono}>
                  {app}@{version}
                </span>
                <Badge tone={tone}>{appHealth}</Badge>
                <span className={styles.hint}>
                  wants {appSummary.wants}, has {appSummary.has}
                </span>
              </div>
              <Button
                variant="secondary"
                size="small"
                disabled={disabled}
                onClick={() => void onAction({ type: 'rollback', app })}
              >
                Roll back {app}
              </Button>
            </li>
          )
        })}
      </ul>

      <div className={styles.actions}>
        <Button
          variant="secondary"
          size="small"
          disabled={disabled}
          onClick={() => void onAction({ type: 'reconcile' })}
        >
          Reconcile cluster
        </Button>
        {offlineBoxes.map((box) => (
          <Button
            key={box.id}
            variant="secondary"
            size="small"
            disabled={disabled}
            onClick={() => void onAction({ type: 'restore_box', boxId: box.id })}
          >
            Bring {box.name} online
          </Button>
        ))}
      </div>
    </div>
  )
}

type ShellTranscriptEntry = {
  readonly id: number
  readonly command: string
  readonly output: string
  readonly exitCode: number
}

function TerminalShellPanel({
  adapter,
  disabled,
  onRunCommand,
}: {
  readonly adapter: ShellMissionAdapter
  readonly disabled: boolean
  readonly onRunCommand: (command: string) => Promise<ShellResult | null>
}) {
  const inputId = useId()
  const [command, setCommand] = useState('')
  const [running, setRunning] = useState(false)
  const [transcript, setTranscript] = useState<readonly ShellTranscriptEntry[]>([])

  const mission = adapter.getMission()
  const seeded = adapter.getSeeded()
  const messages = seeded ? situationOf(mission, seeded) : []
  const goalParts = adapter.getGoalParts()

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = command.trim()
    if (!trimmed || running || disabled) return
    setRunning(true)
    setCommand('')
    const result = await onRunCommand(trimmed)
    setRunning(false)
    if (!result) return
    const combined = `${result.stdout}${result.stderr}`.trimEnd()
    setTranscript((previous) => [
      ...previous,
      {
        id: previous.length + 1,
        command: trimmed,
        output: combined.length > 0 ? combined : '(no output)',
        exitCode: result.exitCode,
      },
    ])
  }

  return (
    <div className={styles.subsection}>
      <Heading level={3} size="sm">
        Terminal mission: {mission.title}
      </Heading>
      {messages.length > 0 && (
        <ul className={styles.list}>
          {messages.map((message) => (
            <li key={message.text} className={styles.hint}>
              <strong>{message.from}:</strong> {message.text}
            </li>
          ))}
        </ul>
      )}

      {goalParts.length > 0 && (
        <ul className={styles.list} aria-label="Mission goals">
          {goalParts.map((part) => (
            <li key={part.id} className={styles.listRow}>
              <Badge tone={part.met ? 'success' : 'neutral'}>{part.met ? 'Done' : 'Pending'}</Badge>
              <span>{part.text}</span>
            </li>
          ))}
        </ul>
      )}

      <form className={styles.shellForm} onSubmit={(event) => void handleSubmit(event)}>
        <label htmlFor={inputId} className={styles.fieldLabel}>
          Shell command ({adapter.cwd()})
        </label>
        <div className={styles.shellInputRow}>
          <input
            id={inputId}
            type="text"
            className={styles.textInput}
            value={command}
            disabled={disabled || running}
            placeholder="cat /etc/inkwell/services/billing"
            onChange={(event) => setCommand(event.target.value)}
          />
          <Button type="submit" size="small" disabled={disabled || running}>
            {running ? 'Running…' : 'Run command'}
          </Button>
        </div>
      </form>

      {transcript.length > 0 && (
        <div className={styles.transcript} aria-label="Shell output">
          {transcript.map((entry) => (
            <div key={entry.id} className={styles.transcriptEntry}>
              <div className={styles.mono}>$ {entry.command}</div>
              <pre className={styles.commandCode}>{entry.output}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ClusterRunnerPanel({
  adapter,
  disabled,
  onRotateToken,
}: {
  readonly adapter: ClusterRunnerAdapter
  readonly disabled: boolean
  readonly onRotateToken: () => Promise<void>
}) {
  const [copiedKey, setCopiedKey] = useState<'start' | 'verify' | 'reset' | null>(null)
  const runnerState = adapter.getRunnerState()
  if (!runnerState.token || !runnerState.commands) return null

  const commandRows: readonly {
    readonly key: 'start' | 'verify' | 'reset'
    readonly label: string
    readonly command: string
  }[] = [
    { key: 'start', label: 'Start lab', command: runnerState.commands.start },
    { key: 'verify', label: 'Verify symptoms', command: runnerState.commands.verify },
    { key: 'reset', label: 'Reset lab', command: runnerState.commands.reset },
  ]

  const copyCommand = async (key: 'start' | 'verify' | 'reset', command: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(command)
      }
      setCopiedKey(key)
    } catch {
      setCopiedKey(key)
    }
  }

  return (
    <div className={styles.subsection}>
      <div className={styles.subsectionHeader}>
        <Heading level={3} size="sm">
          Cluster runner handoff
        </Heading>
        <Button
          variant="secondary"
          size="small"
          disabled={disabled}
          onClick={() => void onRotateToken()}
        >
          Rotate token
        </Button>
      </div>
      <p className={styles.hint}>
        Run these commands against your own cluster. This handoff uses a short-lived attempt token
        only and never asks for your kubeconfig or cloud credentials.
      </p>
      <div className={styles.commandList}>
        {commandRows.map((row) => (
          <div key={row.key} className={styles.commandCard}>
            <div className={styles.commandHeader}>
              <span className={styles.fieldLabel}>{row.label}</span>
              <Button
                variant="secondary"
                size="small"
                disabled={disabled}
                onClick={() => void copyCommand(row.key, row.command)}
              >
                {copiedKey === row.key ? 'Copied' : `Copy ${row.label.toLowerCase()}`}
              </Button>
            </div>
            <pre className={styles.commandCode}>{row.command}</pre>
          </div>
        ))}
      </div>
    </div>
  )
}

function ExternalK8sPanel({ adapter }: { readonly adapter: ExternalBrowserK8sAdapter }) {
  return (
    <div className={styles.subsection}>
      <Heading level={3} size="sm">
        External browser cluster: {adapter.providerName}
      </Heading>
      <p className={styles.hint}>
        Connected through the browser Kubernetes adapter interface. Swapping or replacing this
        provider does not change the exercise definition.
      </p>
    </div>
  )
}

function NetpathPanel({
  adapter,
  disabled,
  onAction,
}: {
  readonly adapter: NetpathAdapter
  readonly disabled: boolean
  readonly onAction: (action: PathAction) => Promise<void>
}) {
  const scenario = adapter.getScenario()
  const current = adapter.getCase()
  if (!scenario || !current) return null

  return (
    <fieldset className={styles.plainFieldset} disabled={disabled}>
      <legend className={styles.fieldLabel}>Follow the packet</legend>
      <CasePlayer
        model={adapter.model}
        scenario={scenario}
        number={1}
        current={current}
        act={(action) => void onAction(action)}
      />
    </fieldset>
  )
}

function ActiveAdapterPanel({
  active,
  runGeneration,
  disabled,
  controller,
}: {
  readonly active: ActiveLabAdapter
  readonly runGeneration: number
  readonly disabled: boolean
  readonly controller: LabRuntimeController
}) {
  switch (active.kind) {
    case 'feauxbernetes':
      return (
        <FeauxbernetesPanel
          key={runGeneration}
          adapter={active.adapter}
          disabled={disabled}
          onAction={controller.runFeauxbernetesAction}
        />
      )
    case 'linux-shell':
      return (
        <TerminalShellPanel
          key={runGeneration}
          adapter={active.adapter}
          disabled={disabled}
          onRunCommand={controller.runShellCommand}
        />
      )
    case 'cluster-runner':
      return (
        <ClusterRunnerPanel
          key={runGeneration}
          adapter={active.adapter}
          disabled={disabled}
          onRotateToken={controller.rotateRunnerToken}
        />
      )
    case 'browser-k8s':
      return <ExternalK8sPanel key={runGeneration} adapter={active.adapter} />
    case 'netpath':
      return (
        <NetpathPanel
          key={runGeneration}
          adapter={active.adapter}
          disabled={disabled}
          onAction={controller.runNetpathAction}
        />
      )
    case 'v86-linux':
      return (
        <p className={styles.hint}>
          v86 Linux missions run in Node tests and are not served directly in the browser.
        </p>
      )
    default:
      return assertNever(active)
  }
}

export function LabWorkspace({ controller, paused = false }: LabWorkspaceProps) {
  const { state } = controller

  return (
    <Card as="section" aria-labelledby="lab-workspace-title">
      <div className={styles.workspace}>
        <div className={styles.header}>
          <Heading level={2} id="lab-workspace-title">
            Lab environment
          </Heading>
          {state.phase === 'ready' && (
            <Button
              variant="secondary"
              size="small"
              disabled={paused}
              onClick={() => void controller.resetLab()}
            >
              Reset lab
            </Button>
          )}
        </div>

        {state.phase === 'unsupported' &&
          (isClusterRunnerUnavailable(state.selectionError) ? (
            <div className={styles.subsection}>
              <div className={styles.subsectionHeader}>
                <Heading level={3} size="sm">
                  Cluster lab runner unavailable
                </Heading>
                <Badge tone="neutral">Not available yet</Badge>
              </div>
              <p className={styles.hint}>
                This exercise needs the lab runner on your own Kubernetes cluster, and the runner is
                not available yet. Once it ships, this workspace will connect to your cluster and
                verify your fix before you submit.
              </p>
            </div>
          ) : (
            <p className={styles.errorText} role="alert">
              {formatSelectionError(state.selectionError)}
            </p>
          ))}

        {state.phase === 'idle' && (
          <>
            <RuntimeSummaryHeader selected={state.selected} />
            <p className={styles.hint}>Start the exercise to launch the lab environment.</p>
          </>
        )}

        {state.phase === 'starting' && (
          <>
            <RuntimeSummaryHeader selected={state.selected} />
            <p className={styles.hint}>Starting lab environment…</p>
          </>
        )}

        {state.phase === 'error' && (
          <>
            <RuntimeSummaryHeader selected={state.selected} />
            <p className={styles.errorText} role="alert">
              {formatRuntimeError(state.error)}
            </p>
          </>
        )}

        {state.phase === 'ready' && (
          <>
            <RuntimeSummaryHeader selected={state.selected} />
            <p className={styles.summary}>{state.snapshot.summary}</p>
            {state.actionError && (
              <p className={styles.errorText} role="alert">
                {formatRuntimeError(state.actionError)}
              </p>
            )}
            <ActiveAdapterPanel
              active={state.active}
              runGeneration={state.runGeneration}
              disabled={paused}
              controller={controller}
            />
            <SymptomSection
              report={state.symptoms}
              onRefresh={() => void controller.checkSymptoms()}
              disabled={paused}
            />
          </>
        )}
      </div>
    </Card>
  )
}
