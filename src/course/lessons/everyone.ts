import type { SimulationLesson } from '../types'
import HOW_RELIABLE_BRIEF from './briefs/how-reliable-is-enough.md?raw'

/**
 * Reliability for Everyone lessons that belong to this track alone (module 1 shares Phase 1 by
 * reference).
 */

export const HOW_RELIABLE_IS_ENOUGH: SimulationLesson = {
  id: 'how-reliable-is-enough',
  title: 'How reliable is reliable enough?',
  summary:
    'Run Inkwell Notebooks for a simulated year, quarter by quarter. Weigh features, cloud costs, a school-district SLA, and what customers actually notice to see why 100% is the wrong target.',
  brief: HOW_RELIABLE_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'decision',
    scenario: 'nines-year',
    summary:
      'Play four quarters as product owner for Inkwell Notebooks. Each quarter, pick one card: ship a feature, buy the next nine, drop a nine, or promise 100%. Play more than once with the same luck to compare underspending, overspending, and finding the right target.',
  },
  check: [
    {
      id: 'underspend-cost',
      text: 'Explain why staying at 99% hurt the business even though the team shipped a feature every quarter',
      from: 'nines-year/ship',
    },
    {
      id: 'business-moves-target',
      text: 'Say why 99.99% paid for itself once Maplewood’s 99.95% SLA arrived, and why the internal target sits above the contract number',
      from: 'nines-year/buyNine',
    },
    {
      id: 'diminishing-returns',
      text: 'Explain why buying the fifth nine (99.999%) lost money without noticeably improving what customers experienced',
      from: 'nines-year/buyNine',
    },
    {
      id: 'why-not-100-year',
      text: 'Explain why 100% is the wrong target: what promising it did to the roadmap and budget, and why the year still ended below 100%',
      from: 'nines-year/promise100',
    },
    {
      id: 'step-down-tradeoff',
      text: 'Say what happens to running cost, past engineering time, and an active SLA when a team drops a nine',
      from: 'nines-year/dropNine',
    },
  ],
  reading: [
    {
      title: 'Site Reliability Engineering, chapter 3: Embracing Risk',
      href: 'https://sre.google/sre-book/embracing-risk/',
      note: 'why reliability is a business trade-off rather than a race to 100%, and how error budgets make that explicit',
    },
  ],
}

export const EVERYONE_LESSONS = [HOW_RELIABLE_IS_ENOUGH]
