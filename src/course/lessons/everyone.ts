import type { SimulationLesson } from '../types'
import HOW_RELIABLE_BRIEF from './briefs/how-reliable-is-enough.md?raw'
import SPENDING_THE_ERROR_BUDGET_BRIEF from './briefs/spending-the-error-budget.md?raw'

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

export const SPENDING_THE_ERROR_BUDGET: SimulationLesson = {
  id: 'spending-the-error-budget',
  title: 'The error budget',
  summary:
    'Set a quarterly SLO for Inkwell Notebooks, watch planned launches and a risky migration spend the error budget on purpose, and see what happens when an accidental outage overspends it.',
  brief: SPENDING_THE_ERROR_BUDGET_BRIEF,
  do: {
    kind: 'simulation',
    tool: 'slo',
    scenario: 'notebooks-quarter-budget',
    summary:
      'Set a target for Inkwell Notebooks and replay a 90-day quarter. Watch how a planned feature launch, a risky migration, and an accidental outage spend the same budget — then compare loosening the target against deferring a planned spend.',
  },
  check: [
    {
      id: 'budget-is-allowance',
      text: 'Explain how an SLO target turns into a concrete quarterly error budget, and why tightening the target shrinks what the team can spend',
      from: 'notebooks-quarter-budget/target',
    },
    {
      id: 'spend-on-purpose',
      text: 'Explain why spending part of an error budget on a planned launch or risky migration is the point of having a budget, not a failure',
      from: 'notebooks-quarter-budget/planned-comments-launch',
    },
    {
      id: 'planned-and-accidental-share',
      text: 'Show how planned spends and unexpected incidents draw from the same quarterly budget, and why spending most of the budget early leaves less cushion for an accident',
      from: 'notebooks-quarter-budget/accidental-config-outage',
    },
    {
      id: 'after-overspending',
      text: 'Say what changes for the product roadmap once the quarterly error budget hits zero or goes negative',
      from: 'notebooks-quarter-budget/accidental-config-outage',
    },
    {
      id: 'two-ways-to-stay-in-budget',
      text: 'Name the two spending levers a product owner has when a quarter overspends: setting a looser target or deferring a risky planned change',
      from: 'notebooks-quarter-budget/planned-search-migration',
    },
  ],
  reading: [
    {
      title: 'The Site Reliability Workbook, chapter 2: Implementing SLOs',
      href: 'https://sre.google/workbook/implementing-slos/',
      note: 'how an SLO target translates into a measurable error budget over a time window',
    },
    {
      title: 'Site Reliability Engineering, chapter 3: Embracing Risk',
      href: 'https://sre.google/sre-book/embracing-risk/',
      note: 'how product and engineering share one error budget to balance release velocity against reliability',
    },
  ],
}

export const EVERYONE_LESSONS = [HOW_RELIABLE_IS_ENOUGH, SPENDING_THE_ERROR_BUDGET]
