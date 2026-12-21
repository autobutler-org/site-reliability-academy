import { describe, expectTypeOf, it } from 'vitest'

import type {
  Alert as DomainAlert,
  AttemptState as DomainAttemptState,
  Message as DomainMessage,
  RestartPolicy as DomainRestartPolicy,
} from './attempt'
import type {
  Alert as ContractAlert,
  AttemptId as ContractAttemptId,
  AttemptState as ContractAttemptState,
  ExerciseId as ContractExerciseId,
  Grade as ContractGrade,
  LearnerId as ContractLearnerId,
  Message as ContractMessage,
  Pressure as ContractPressure,
  RestartPolicy as ContractRestartPolicy,
  Seed as ContractSeed,
} from './contract'
import type { Grade as DomainGrade, Pressure as DomainPressure } from './course'
import type {
  AttemptId as DomainAttemptId,
  ExerciseId as DomainExerciseId,
  LearnerId as DomainLearnerId,
  Seed as DomainSeed,
} from './ids'

describe('wire contract compatibility with domain types', () => {
  it('matches the domain ids, course grades, and attempt state types', () => {
    expectTypeOf<ContractLearnerId>().toEqualTypeOf<DomainLearnerId>()
    expectTypeOf<ContractExerciseId>().toEqualTypeOf<DomainExerciseId>()
    expectTypeOf<ContractAttemptId>().toEqualTypeOf<DomainAttemptId>()
    expectTypeOf<ContractSeed>().toEqualTypeOf<DomainSeed>()
    expectTypeOf<ContractPressure>().toEqualTypeOf<DomainPressure>()
    expectTypeOf<ContractGrade>().toEqualTypeOf<DomainGrade>()
    expectTypeOf<ContractRestartPolicy>().toExtend<DomainRestartPolicy>()
    expectTypeOf<DomainRestartPolicy>().toExtend<ContractRestartPolicy>()
    expectTypeOf<ContractAlert>().toEqualTypeOf<DomainAlert>()
    expectTypeOf<ContractMessage>().toEqualTypeOf<DomainMessage>()
    expectTypeOf<ContractAttemptState>().toExtend<DomainAttemptState>()
    expectTypeOf<DomainAttemptState>().toExtend<ContractAttemptState>()
  })
})
