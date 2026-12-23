import type { Course as DomainCourse } from '@sra/domain/course'
import { nextModule } from '@sra/domain/course'
import { sampleScenarios } from '@sra/domain/__fixtures__/sampleScenarios'
import { describe, expect, expectTypeOf, it } from 'vitest'

import { sampleAct, sampleModule } from './__fixtures__/sampleAct'
import { formatFileError, parse, parseFiles, unsampledAnswerKeys } from './parse'
import { ExerciseSchema, ModuleSchema, type Course } from './schema'

const errorsOf = <E>(result: { readonly kind: string; readonly error?: E }): E | undefined =>
  result.error

describe('the content schemas', () => {
  it('derive a course the domain functions accept', () => {
    expectTypeOf<Course>().toExtend<DomainCourse>()
  })

  it('tell the three kinds of exercise apart by pressure', () => {
    expect(ExerciseSchema.safeParse(sampleAct(1).final).success).toBe(true)
    expect(ExerciseSchema.safeParse({ ...sampleAct(1).final, pressure: 'exam' }).success).toBe(
      false
    )
  })
})

describe('parse', () => {
  it('returns the course for valid content', () => {
    const result = parse({ acts: [sampleAct(1), sampleAct(2)] })

    expect(result.kind).toBe('ok')
    expect(result.kind === 'ok' && result.value.acts.map((act) => act.title)).toEqual([
      'Act 1',
      'Act 2',
    ])
  })

  it('returns a course the domain can walk', () => {
    const result = parse({ acts: [sampleAct(1), sampleAct(2)] })
    const first = result.kind === 'ok' ? result.value.acts[0]?.modules[1] : undefined

    expect(
      result.kind === 'ok' && first !== undefined && nextModule(result.value, first.id)
    ).toMatchObject({ kind: 'some', value: { title: 'Module 2-1' } })
  })

  it('names the field of a value of the wrong type', () => {
    const act = sampleAct(1)
    const result = parse({ acts: [{ ...act, modules: [{ ...sampleModule('1-1', 1), title: 7 }] }] })

    expect(errorsOf(result)).toEqual([
      { field: 'acts.0.modules.0.title', message: expect.stringContaining('expected string') },
    ])
  })

  it('reports every problem, not only the first', () => {
    const result = parse({
      acts: [
        {
          ...sampleAct(1),
          title: undefined,
          modules: [
            { ...sampleModule('1-1', 1), runsIn: 'mainframe', rounds: [] },
            { ...sampleModule('1-2', 2), outage: { pressure: 'practice' }, extra: true },
          ],
        },
      ],
    })

    expect(errorsOf(result)?.map((error) => error.field)).toEqual([
      'acts.0.title',
      'acts.0.modules.0.runsIn',
      'acts.0.modules.0.rounds',
      'acts.0.modules.1.outage.pressure',
      'acts.0.modules.1.outage.id',
      'acts.0.modules.1.outage.title',
      'acts.0.modules.1.outage.summary',
      'acts.0.modules.1',
    ])
  })

  it('rejects a blank title, an empty id and a fractional number', () => {
    const result = parse({ acts: [{ ...sampleAct(1), id: '', number: 1.5, title: '  ' }] })

    expect(errorsOf(result)?.map((error) => error.field)).toEqual([
      'acts.0.id',
      'acts.0.number',
      'acts.0.title',
    ])
  })

  it('names the root when the content is not a course at all', () => {
    expect(errorsOf(parse('acts'))).toEqual([
      { field: '(root)', message: expect.stringContaining('expected object') },
    ])
  })

  it('reports an act or a module numbered out of its place', () => {
    const result = parse({
      acts: [{ ...sampleAct(2), modules: [sampleModule('2-1', 1), sampleModule('2-2', 3)] }],
    })

    expect(errorsOf(result)).toEqual([
      { field: 'acts.0.number', message: 'expected 1, its place in the list, but got 2' },
      { field: 'acts.0.modules.1.number', message: 'expected 2, its place in the list, but got 3' },
    ])
  })

  it('reports an id used twice, at the second use', () => {
    const second = sampleAct(2)
    const result = parse({
      acts: [
        sampleAct(1),
        {
          ...second,
          id: 'act-1',
          modules: [sampleModule('1-1', 1), sampleModule('2-2', 2)],
          final: { ...second.final, id: 'outage-1-2' },
        },
      ],
    })

    expect(errorsOf(result)).toEqual([
      { field: 'acts.1.id', message: 'duplicate act id "act-1"' },
      { field: 'acts.1.modules.0.id', message: 'duplicate module id "module-1-1"' },
      { field: 'acts.1.modules.0.lectures.0.id', message: 'duplicate lecture id "lecture-1-1"' },
      {
        field: 'acts.1.modules.0.lectures.0.exercise.id',
        message: 'duplicate exercise id "exercise-1-1"',
      },
      { field: 'acts.1.modules.0.outage.id', message: 'duplicate exercise id "outage-1-1"' },
      { field: 'acts.1.final.id', message: 'duplicate exercise id "outage-1-2"' },
    ])
  })

  it('lets a module and an exercise share an id, since they are different kinds', () => {
    const act = sampleAct(1)

    expect(parse({ acts: [{ ...act, final: { ...act.final, id: 'module-1-1' } }] }).kind).toBe('ok')
  })

  it('validates lecture briefs, transcripts, and comprehension quizzes', () => {
    const act = sampleAct(1)
    const module = sampleModule('1-1', 1)
    const lecture = module.lectures[0]!
    const validQuiz = [
      {
        id: 'q-1',
        prompt: 'What does an SLO measure?',
        options: [
          { id: 'opt-a', label: 'A target over a user-facing SLI' },
          { id: 'opt-b', label: 'The number of servers in a cluster' },
        ],
        correctOptionId: 'opt-a',
        explanation: 'SLOs set reliability targets over user-facing SLIs.',
      },
    ]

    const valid = parse({
      acts: [
        {
          ...act,
          modules: [
            {
              ...module,
              lectures: [
                {
                  ...lecture,
                  brief: '### The one thing\n\nKeep the target tied to users.',
                  transcript: 'Today we talk about SLOs.',
                  quiz: validQuiz,
                },
              ],
            },
            sampleModule('1-2', 2),
          ],
        },
      ],
    })
    expect(valid.kind).toBe('ok')

    const broken = parse({
      acts: [
        {
          ...act,
          modules: [
            {
              ...module,
              lectures: [
                {
                  ...lecture,
                  quiz: [
                    {
                      id: 'q-1',
                      prompt: 'First',
                      options: [
                        { id: 'opt-a', label: 'Option A' },
                        { id: 'opt-a', label: 'Duplicate A' },
                      ],
                      correctOptionId: 'opt-missing',
                      explanation: 'Because A.',
                    },
                    {
                      id: 'q-1',
                      prompt: 'Duplicate question id',
                      options: [
                        { id: 'opt-a', label: 'Option A' },
                        { id: 'opt-b', label: 'Option B' },
                      ],
                      correctOptionId: 'opt-b',
                      explanation: 'Because B.',
                    },
                  ],
                },
              ],
            },
            sampleModule('1-2', 2),
          ],
        },
      ],
    })

    expect(errorsOf(broken)).toEqual([
      {
        field: 'acts.0.modules.0.lectures.0.quiz.0.options.1.id',
        message: 'duplicate quiz option id "opt-a"',
      },
      {
        field: 'acts.0.modules.0.lectures.0.quiz.0.correctOptionId',
        message: 'correctOptionId "opt-missing" does not match any option',
      },
      {
        field: 'acts.0.modules.0.lectures.0.quiz.1.id',
        message: 'duplicate quiz question id "q-1"',
      },
    ])
  })
})

describe('parseFiles', () => {
  it('builds the course from one act per file, in order', () => {
    const result = parseFiles([
      { file: 'act-1.json', raw: sampleAct(1) },
      { file: 'act-2.json', raw: sampleAct(2) },
    ])

    expect(result.kind === 'ok' && result.value.acts.map((act) => act.id)).toEqual([
      'act-1',
      'act-2',
    ])
  })

  it('names the file and the field of every malformed value', () => {
    const result = parseFiles([
      { file: 'act-1.json', raw: { ...sampleAct(1), title: null } },
      { file: 'act-2.json', raw: { ...sampleAct(2), final: undefined } },
    ])

    expect(errorsOf(result)?.map(formatFileError)).toEqual([
      expect.stringMatching(/^act-1\.json: title: .*expected string/),
      expect.stringMatching(/^act-2\.json: final: .*expected object/),
    ])
  })

  it('names the file that repeats an id or breaks the numbering', () => {
    const result = parseFiles([
      { file: 'act-1.json', raw: sampleAct(1) },
      { file: 'copy.json', raw: sampleAct(1) },
    ])

    expect(errorsOf(result)?.map(formatFileError)).toContain(
      'copy.json: number: expected 2, its place in the list, but got 1'
    )
    expect(errorsOf(result)?.map(formatFileError)).toContain(
      'copy.json: modules.1.outage.id: duplicate exercise id "outage-1-2"'
    )
    expect(errorsOf(result)?.every((error) => error.file === 'copy.json')).toBe(true)
  })
})

describe('where a module runs', () => {
  it('is one of the places a scenario pack can name', () => {
    const module = sampleModule('1-1', 1)

    expect(
      sampleScenarios.map(
        ({ pack }) => ModuleSchema.safeParse({ ...module, runsIn: pack.runsIn }).success
      )
    ).toEqual([true, true])
    expect(ModuleSchema.safeParse({ ...module, runsIn: 'mainframe' }).success).toBe(false)
  })
})

describe('unsampledAnswerKeys', () => {
  const [sample] = sampleScenarios
  const realKey = { ...sample?.key, sample: false }

  it('passes the sample answer keys and files that hold no key', () => {
    expect(
      unsampledAnswerKeys([
        ...sampleScenarios.map(({ keyFile, rawKey }) => ({ file: keyFile, raw: rawKey })),
        ...sampleScenarios.map(({ file, rawPack }) => ({ file, raw: rawPack })),
        { file: 'packages/content/outline/act-1.json', raw: sampleAct(1) },
      ])
    ).toEqual([])
  })

  it('rejects an answer key that is not a sample, outside __fixtures__', () => {
    expect(
      unsampledAnswerKeys([{ file: 'content/outage-1-1.json', raw: realKey }]).map(formatFileError)
    ).toEqual([
      'content/outage-1-1.json: (root): an answer key that is not marked "sample": true; real answer keys belong in the private sra-assessments repository',
    ])
  })

  it('rejects one under __fixtures__ too, and one nested in a larger file', () => {
    expect(
      unsampledAnswerKeys([
        { file: 'packages/domain/__fixtures__/scenarios/real.key.json', raw: realKey },
        { file: 'bundle.json', raw: { keys: [sample?.rawKey, realKey] } },
      ]).map(({ file, field }) => [file, field])
    ).toEqual([
      ['packages/domain/__fixtures__/scenarios/real.key.json', '(root)'],
      ['bundle.json', 'keys.1'],
    ])
  })
})
