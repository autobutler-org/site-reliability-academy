import type { SimulationLesson } from '../types'
import DISTRIBUTED_SYSTEMS_BRIEF from './briefs/distributed-systems-failure-models.md?raw'
import DISTRIBUTED_SYSTEMS_NOTES from './notes/distributed-systems-failure-models.md?raw'

export const DISTRIBUTED_SYSTEMS_FAILURE_MODELS: SimulationLesson = {
  id: 'distributed-systems-failure-models',
  title: 'Replication, quorums, and failure domains',
  summary:
    'Predict how six replicated Inkwell data stores behave under zone partitions, leader crashes, quorum misconfigurations, and shared failure domains, then compare your predictions against deterministic runs. Leave able to reason about majority quorums, async failover loss, stale reads, and real failure domains before a design review or a 2 a.m. page.',
  brief: DISTRIBUTED_SYSTEMS_BRIEF,
  notes: DISTRIBUTED_SYSTEMS_NOTES,
  do: {
    kind: 'simulation',
    tool: 'replicas',
    scenario: 'on-call-failure-models',
    summary:
      'Six on-call incidents across Inkwell’s replicated stores. Inspect the replication mode, placement across zones or node pools, and planned fault sequence, then predict the outcome before running the simulation. Meet the goal by predicting at least five of six scenarios correctly.',
  },
  check: [
    {
      id: 'why-majority-not-enough',
      text: 'Explain why a quorum requires a strict majority of all replicas — not just "enough" healthy nodes — and why an even 2-vs-2 split cannot safely elect a leader',
      from: 'on-call-failure-models/even-split-no-quorum',
    },
    {
      id: 'async-failover-customer-view',
      text: 'Trace how an asynchronous single-leader failover drops an acknowledged write and describe what the customer sees before and after failover',
      from: 'on-call-failure-models/async-failover-data-loss',
    },
    {
      id: 'quorum-overlap-stale-reads',
      text: 'Use R + W > N to predict whether a leaderless store can return stale reads under partition, and say what happens on the minority side when strict overlap holds',
      from: 'on-call-failure-models/leaderless-stale-read',
    },
    {
      id: 'why-adding-replica-changes-math',
      text: 'Explain why adding a fourth replica without updating W and R can silently introduce stale reads and split brain',
      from: 'on-call-failure-models/add-replica-breaks-quorum',
    },
    {
      id: 'real-failure-domains',
      text: 'Verify whether a cluster’s real placement matches its architecture diagram, and explain why two of three replicas on one node pool lose quorum in a single outage',
      from: 'on-call-failure-models/shared-node-pool-outage',
    },
  ],
  reading: [
    {
      title:
        'Site Reliability Engineering, chapter 23: Managing Critical State: Distributed Consensus for Reliability',
      href: 'https://sre.google/sre-book/managing-critical-state/',
      note: 'why ad-hoc failover breaks under network partitions, how quorum consensus prevents split brain, and how replica placement determines fault tolerance',
    },
    {
      title:
        'Site Reliability Engineering, chapter 26: Data Integrity: What You Read Is What You Wrote',
      href: 'https://sre.google/sre-book/data-integrity/',
      note: 'why replication is not a backup, how data loss happens across layers, and why stateful recovery takes far longer than restarting stateless services',
    },
    {
      title: 'GitHub Engineering: October 21 post-incident analysis',
      href: 'https://github.blog/news-insights/company-news/oct21-post-incident-analysis/',
      note: 'a real 43-second partition and asynchronous MySQL failover that turned into 24 hours of careful state reconciliation',
    },
    {
      title: 'Designing Data-Intensive Applications (Martin Kleppmann), chapters 5, 8, and 9',
      href: 'https://dataintensive.net/',
      note: 'deep dive into replication lag, leaderless quorums, the trouble with unreliable networks and clocks, and consistency and consensus',
    },
  ],
}

export const PHASE_6_LESSONS = [DISTRIBUTED_SYSTEMS_FAILURE_MODELS]
