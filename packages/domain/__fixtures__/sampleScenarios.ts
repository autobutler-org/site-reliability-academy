import { pipe } from '../fn'
import type { ParseIssue } from '../parse'
import { getOrElse, type Result } from '../result'
import { parseAnswerKey, parseScenarioPack, type AnswerKey, type ScenarioPack } from '../scenario'

import actFinalKey from './scenarios/act-final.key.json'
import actFinalPack from './scenarios/act-final.pack.json'
import moduleOutageKey from './scenarios/module-outage.key.json'
import moduleOutagePack from './scenarios/module-outage.pack.json'

const valid = <T>(parsed: Result<T, readonly ParseIssue[]>): T =>
  pipe(
    parsed,
    getOrElse((issues: readonly ParseIssue[]): T => {
      // eslint-disable-next-line no-restricted-syntax -- a sample that does not match its schema is a bug in the fixture
      throw new Error(`Bad sample scenario: ${JSON.stringify(issues)}`)
    })
  )

export type SampleScenario = {
  readonly file: string
  readonly keyFile: string
  readonly rawPack: unknown
  readonly rawKey: unknown
  readonly pack: ScenarioPack
  readonly key: AnswerKey
}

const sample = (name: string, rawPack: unknown, rawKey: unknown): SampleScenario => ({
  file: `packages/domain/__fixtures__/scenarios/${name}.pack.json`,
  keyFile: `packages/domain/__fixtures__/scenarios/${name}.key.json`,
  rawPack,
  rawKey,
  pack: valid(parseScenarioPack(rawPack)),
  key: valid(parseAnswerKey(rawKey)),
})

export const sampleModuleOutage = sample('module-outage', moduleOutagePack, moduleOutageKey)

export const sampleActFinal = sample('act-final', actFinalPack, actFinalKey)

export const sampleScenarios: readonly SampleScenario[] = [sampleModuleOutage, sampleActFinal]
