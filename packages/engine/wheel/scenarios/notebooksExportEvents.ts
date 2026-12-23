import type { IncidentEvent } from '../types'

export const NOTEBOOKS_EXPORT_INCIDENT = {
  id: 'notebooks-export-outage',
  incidentNumber: 'INC-204',
  channel: '#inc-204-notebook-saves',
  title: 'The May 12 Notebooks export outage',
  service: 'notebooks',
  severity: 'SEV2' as const,
  summary:
    'A batch PDF export saturates the shared database pool and blocks live saves for 6,400 writers during spring exam prep, while server crash graphs stay green.',
  setting:
    'Tuesday, May 12, 10:26 UTC at Inkwell. Maplewood Unified started a 1,200-notebook PDF export ahead of spring exams, and writers across Inkwell Notebooks are seeing save errors.',
  defaultSeed: 403,
}

export const NOTEBOOKS_EXPORT_EVENTS: readonly IncidentEvent[] = [
  {
    id: 'ev-onset',
    timeLabel: '10:26 UTC',
    title: 'Live notebook saves fail while crash graphs stay green',
    facts:
      'At 10:14 UTC Argh CD synced a configuration change raising the PDF export worker limit from 4 to 40 across all regions. At 10:18 UTC Maplewood Unified started a 1,200-notebook batch PDF export, filling the shared database connection pool within 90 seconds. Alerts only watched server crashes, so Support flagged the outage in #platform at 10:26 UTC.',
    customerImpact:
      'Roughly 6,400 active writers see "Could not save — try again" during spring exam prep. Previously stored notebooks remain intact, reading still works, and open browser tabs preserve unsaved local edits until closed.',
    systemState:
      '0 crashed web copies, 38% web CPU, 100% database connection pool utilization, 42% live save failure rate.',
  },
  {
    id: 'ev-coordination',
    timeLabel: '10:34 UTC',
    title: 'Responders trace the shared pool while leadership asks for an ETA',
    facts:
      'Morgan Diaz holds Incident Commander in #inc-204-notebook-saves. Kai Nakamura is tracing the database connection pool lockup and preparing a revert pull request in GitNub, too busy to answer side messages. The VP of Product and Maplewood Unified are pressing for an exact recovery time.',
    customerImpact:
      'Support tickets pass 90. Teachers are closing and refreshing broken browser tabs hoping saves recover, which discards unsaved local drafts.',
    systemState:
      'Responders correlated the save failure spike with the 10:14 UTC export-limit deploy; no guaranteed minute ETA exists until the revert syncs and connections drain.',
  },
  {
    id: 'ev-mitigation',
    timeLabel: '10:44 UTC',
    title: 'Export worker revert rolls out through Argh CD',
    facts:
      'Morgan Diaz confirms the revert pull request (40 back to 4 export workers) is merging and syncing through Argh CD. Queued export connections need several minutes to drain before saves recover.',
    customerImpact:
      'Support tickets pass 150. Writers who keep their browser tabs open preserve unsaved edits until saves recover; writers who close or refresh tabs lose local drafts.',
    systemState:
      'Argh CD is syncing the 4-worker limit; database pool remains at 96% utilization until active export jobs finish draining.',
  },
  {
    id: 'ev-recovery',
    timeLabel: '11:06 UTC',
    title: 'Database pool drains and live saves recover to 99.98%',
    facts:
      '47 minutes after live saves began failing (10:19–11:06 UTC), export connections drain to baseline and save success returns to 99.98%. Support logged 180 tickets total. Postmortem INC-204 opens.',
    customerImpact:
      'No previously stored notebooks were lost, and writers who kept tabs open saved their drafts cleanly. Schools and executives want to know what happened and what changes before next week’s exams.',
    systemState:
      'Export concurrency back at 4 workers, database connection pool at 29%, live save success at 99.98%.',
  },
]
