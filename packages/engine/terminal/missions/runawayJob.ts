import { crontabOf, linuxSetup, named, processesOf } from '../linux'
import { chooser, fact } from '../seeding'
import type { Mission, Observed, Seeded } from '../types'

const JOBS = ['report', 'rollup', 'digest']
const CRONTAB = '/etc/crontabs/root'

const running = (seeded: Seeded, observed: Observed) =>
  named(processesOf(observed, 'processes'), fact(seeded, 'job'))

const scheduled = (seeded: Seeded, observed: Observed) =>
  crontabOf(observed, 'crontab').some(
    (line) => !line.trim().startsWith('#') && line.includes(`/usr/local/bin/${fact(seeded, 'job')}`)
  )

export const RUNAWAY_JOB: Mission = {
  id: 'runaway-job',
  runtime: 'linux',
  title: 'The box is slow',
  situation: [
    { from: 'PagerDoody', text: 'CPU on the batch box has been high for 20 minutes.' },
    {
      from: 'Kai',
      text: 'The nightly `backup` is on that box and it’s meant to be busy. Leave it alone. Whatever else is spinning, make it stop and stay stopped.',
    },
  ],

  seed(seed: number): Seeded {
    const c = chooser(seed)
    const job = c.pick('job', JOBS)
    const heavy = c.pick('heavy', ['job', 'backup'])
    const light = c.int('light', 12, 18)
    const facts = {
      job,
      job_busy: heavy === 'job' ? light + 10 : light,
      backup_busy: heavy === 'backup' ? light + 10 : light,
    }
    return { seed, facts, setup: linuxSetup('runaway-job', facts) }
  },

  probes: () => ({
    processes: { kind: 'processes' },
    crontab: { kind: 'crontab', user: 'root' },
  }),

  goal(seeded: Seeded, observed: Observed) {
    const job = fact(seeded, 'job')
    const stopped = running(seeded, observed).length === 0
    const unscheduled = !scheduled(seeded, observed)
    const backup = named(processesOf(observed, 'processes'), 'backup').length > 0
    return [
      {
        id: 'stopped',
        met: stopped,
        text: stopped ? `No \`${job}\` is running.` : `\`${job}\` is still running.`,
      },
      {
        id: 'unscheduled',
        met: unscheduled,
        text: unscheduled
          ? `Nothing starts \`${job}\` again.`
          : `\`crond\` starts \`${job}\` again every minute.`,
      },
      {
        id: 'backup',
        met: backup,
        text: backup
          ? 'The nightly `backup` is still running.'
          : 'The nightly `backup` was stopped, and it was meant to be busy.',
      },
    ]
  },

  hints: [
    'If you stop it and it comes back, what starts it?',
    'A process’s parent PID says who started it. `crontab -l` lists what runs on a schedule; a `#` at the start of a line turns that line off.',
  ],

  solution: [
    {
      look: () => 'ps aux --sort=-%cpu | head -n 8',
      done: (s, o) => running(s, o).length === 0 && !scheduled(s, o),
      why: { look: 'the processes using the most CPU, busiest first' },
    },
    {
      look: () => 'crontab -l',
      act: (s) => `sed -i '/bin\\/${fact(s, 'job')} /s/^/# /' ${CRONTAB}`,
      done: (s, o) => !scheduled(s, o),
      why: {
        look: 'what crond runs, and how often',
        act: 'comment the line out, so crond stops starting the job',
      },
    },
    {
      look: (s) => `pgrep -a ${fact(s, 'job')}`,
      act: (s) => `pkill -x ${fact(s, 'job')}`,
      done: (s, o) => running(s, o).length === 0,
      why: {
        look: 'the copy that is running now',
        act: 'stop it; with the crontab line off, it stays stopped',
      },
    },
  ],
}
