import { chooser, contentOf, fact, shellSetup } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const CONF_PATH = '/etc/inkwell/auto-drain.conf'
const POLICY_PATH = '/srv/automation/POLICY.md'
const SCRIPT_PATH = '/srv/automation/drain-unhealthy.sh'

const SERVICES = ['web', 'billing', 'search', 'export-worker']
const CAPS = [15, 20, 25]
const INTERVALS = [30, 45, 60]

const readSetting = (text: string, key: string): string | undefined => {
  const line = text.split('\n').find((candidate) => candidate.trim().startsWith(`${key} =`))
  return line?.slice(line.indexOf('=') + 1).trim()
}

export const AUTOMATION_GUARDRAIL: Mission = {
  id: 'automation-guardrail',
  runtime: 'shell',
  title: 'Configure blast-radius and dry-run guardrails',
  situation: [
    {
      from: 'Kai',
      text: 'Before we let `/srv/automation/drain-unhealthy.sh` run against staging, check `/srv/automation/POLICY.md` and `/etc/inkwell/auto-drain.conf`. Put the required safety guardrails in place without turning the script completely off or changing its target service and check interval.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const targetService = c.pick('service', SERVICES)
    const cap = c.pick('cap', CAPS)
    const interval = c.pick('interval', INTERVALS)

    return {
      seed,
      facts: { targetService, cap, interval },
      setup: shellSetup({
        [POLICY_PATH]: [
          '# Safe Automation Policy',
          '',
          '1. Every new remediation script starts with `dry_run = true` for one week.',
          `2. Never drain more than \`max_percent = ${cap}\` of healthy targets in a single run.`,
          '3. Keep `kill_switch = false` during dry-run validation so audit logs exercise the decision path.',
          '',
        ].join('\n'),
        [SCRIPT_PATH]: [
          '#!/bin/sh',
          '# Reads /etc/inkwell/auto-drain.conf',
          '# Aborts immediately if kill_switch = true',
          '# Logs planned drains without mutating state when dry_run = true',
          '# Refuses to act when unhealthy ratio exceeds max_percent',
          '',
        ].join('\n'),
        [CONF_PATH]: [
          '# auto-drain configuration',
          `target_service = ${targetService}`,
          `check_interval_sec = ${interval}`,
          'dry_run = false',
          'max_percent = 100',
          'kill_switch = false',
          '',
        ].join('\n'),
      }),
    }
  },

  probes: () => ({ conf: { kind: 'file', path: CONF_PATH } }),

  goal(seeded: Seeded, observed: Observed) {
    const text = contentOf(observed, 'conf') ?? ''
    const dryRun = readSetting(text, 'dry_run') === 'true'
    const cap = fact(seeded, 'cap')
    const maxPercentRaw = readSetting(text, 'max_percent')
    const maxPercent = maxPercentRaw === undefined ? NaN : Number.parseInt(maxPercentRaw, 10)
    const capped = Number.isInteger(maxPercent) && maxPercent > 0 && maxPercent <= Number(cap)
    const killSwitchOff = readSetting(text, 'kill_switch') === 'false'
    const targetOk = readSetting(text, 'target_service') === fact(seeded, 'targetService')
    const intervalOk = readSetting(text, 'check_interval_sec') === fact(seeded, 'interval')
    const intact = killSwitchOff && targetOk && intervalOk

    return [
      {
        id: 'dry-run',
        met: dryRun,
        text: dryRun
          ? '`dry_run = true` is enabled so planned drains are audited before mutating state.'
          : '`dry_run` is still `false`; enable dry-run mode before rollout.',
      },
      {
        id: 'blast-radius',
        met: capped,
        text: capped
          ? `\`max_percent\` is capped at ${maxPercent}% (within the ${cap}% policy limit).`
          : `\`max_percent\` must be a positive cap at or below ${cap} per \`/srv/automation/POLICY.md\`.`,
      },
      {
        id: 'config-intact',
        met: intact,
        text: intact
          ? 'Target service, check interval and `kill_switch = false` remain intact for dry-run validation.'
          : !killSwitchOff
            ? '`kill_switch` was set to `true`, which skips dry-run validation completely.'
            : 'Keep `target_service` and `check_interval_sec` unchanged.',
      },
    ]
  },

  hints: [
    'Read `/srv/automation/POLICY.md` to find the required `dry_run`, `max_percent` and `kill_switch` values.',
    'Use `sed -i` on `/etc/inkwell/auto-drain.conf` to set `dry_run = true` and lower `max_percent` to the policy limit.',
  ],

  solution: [
    {
      look: () => `cat ${POLICY_PATH} && cat ${CONF_PATH}`,
      act: (s) =>
        `sed -i 's/^dry_run = .*/dry_run = true/; s/^max_percent = .*/max_percent = ${fact(s, 'cap')}/' ${CONF_PATH}`,
      done: (s, o) => {
        const text = contentOf(o, 'conf') ?? ''
        return (
          readSetting(text, 'dry_run') === 'true' &&
          readSetting(text, 'max_percent') === fact(s, 'cap') &&
          readSetting(text, 'kill_switch') === 'false'
        )
      },
      why: {
        look: 'read the automation policy and current auto-drain configuration',
        act: 'enable dry-run mode and cap max_percent to the policy limit',
      },
    },
  ],
}
