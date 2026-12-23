import { pipe } from '@sra/domain/fn'
import { parseWith, type ParseIssue } from '@sra/domain/parse'
import { err, flatMap, mapErr, ok, type Result } from '@sra/domain/result'
import { answerKeysIn } from '@sra/domain/scenario'

import { ActSchema, CourseSchema, type Act, type Course } from './schema'

export type ContentError = {
  readonly field: string
  readonly message: string
}

export type ContentFile = {
  readonly file: string
  readonly raw: unknown
}

export type ContentFileError = ContentError & { readonly file: string }

type Path = readonly PropertyKey[]

type ActProblem = {
  readonly act: number
  readonly path: Path
  readonly message: string
}

type Identified = {
  readonly kind: 'act' | 'module' | 'lecture' | 'exercise'
  readonly id: string
  readonly act: number
  readonly path: Path
}

const fieldOf = (path: Path): string => (path.length === 0 ? '(root)' : path.map(String).join('.'))

const fromIssue = (issue: ParseIssue): ContentError => ({
  field: fieldOf(issue.path),
  message: issue.message,
})

const outOfPlace = (
  act: number,
  path: Path,
  number: number,
  place: number
): readonly ActProblem[] =>
  number === place
    ? []
    : [{ act, path, message: `expected ${place}, its place in the list, but got ${number}` }]

const misnumbered = (acts: readonly Act[]): readonly ActProblem[] =>
  acts.flatMap((act, actIndex) => [
    ...outOfPlace(actIndex, ['number'], act.number, actIndex + 1),
    ...act.modules.flatMap((module, moduleIndex) =>
      outOfPlace(actIndex, ['modules', moduleIndex, 'number'], module.number, moduleIndex + 1)
    ),
  ])

const identified = (acts: readonly Act[]): readonly Identified[] =>
  acts.flatMap((act, actIndex): readonly Identified[] => [
    { kind: 'act', id: act.id, act: actIndex, path: ['id'] },
    ...act.modules.flatMap((module, moduleIndex): readonly Identified[] => [
      { kind: 'module', id: module.id, act: actIndex, path: ['modules', moduleIndex, 'id'] },
      ...module.lectures.flatMap((lecture, lectureIndex): readonly Identified[] => [
        {
          kind: 'lecture',
          id: lecture.id,
          act: actIndex,
          path: ['modules', moduleIndex, 'lectures', lectureIndex, 'id'],
        },
        {
          kind: 'exercise',
          id: lecture.exercise.id,
          act: actIndex,
          path: ['modules', moduleIndex, 'lectures', lectureIndex, 'exercise', 'id'],
        },
      ]),
      {
        kind: 'exercise',
        id: module.outage.id,
        act: actIndex,
        path: ['modules', moduleIndex, 'outage', 'id'],
      },
    ]),
    { kind: 'exercise', id: act.final.id, act: actIndex, path: ['final', 'id'] },
  ])

const duplicated = (acts: readonly Act[]): readonly ActProblem[] => {
  const all = identified(acts)
  return all.flatMap((entry, index) =>
    all.slice(0, index).some((earlier) => earlier.kind === entry.kind && earlier.id === entry.id)
      ? [{ act: entry.act, path: entry.path, message: `duplicate ${entry.kind} id "${entry.id}"` }]
      : []
  )
}

const quizProblems = (acts: readonly Act[]): readonly ActProblem[] =>
  acts.flatMap((act, actIndex): readonly ActProblem[] =>
    act.modules.flatMap((module, moduleIndex): readonly ActProblem[] =>
      module.lectures.flatMap((lecture, lectureIndex): readonly ActProblem[] => {
        const questions = lecture.quiz ?? []
        return questions.flatMap((question, questionIndex): readonly ActProblem[] => {
          const basePath: Path = [
            'modules',
            moduleIndex,
            'lectures',
            lectureIndex,
            'quiz',
            questionIndex,
          ]
          const duplicateQuestion: readonly ActProblem[] = questions
            .slice(0, questionIndex)
            .some((earlier) => earlier.id === question.id)
            ? [
                {
                  act: actIndex,
                  path: [...basePath, 'id'],
                  message: `duplicate quiz question id "${question.id}"`,
                },
              ]
            : []
          const duplicateOptions: readonly ActProblem[] = question.options.flatMap(
            (option, optionIndex) =>
              question.options.slice(0, optionIndex).some((earlier) => earlier.id === option.id)
                ? [
                    {
                      act: actIndex,
                      path: [...basePath, 'options', optionIndex, 'id'],
                      message: `duplicate quiz option id "${option.id}"`,
                    },
                  ]
                : []
          )
          const missingCorrect: readonly ActProblem[] = question.options.some(
            (option) => option.id === question.correctOptionId
          )
            ? []
            : [
                {
                  act: actIndex,
                  path: [...basePath, 'correctOptionId'],
                  message: `correctOptionId "${question.correctOptionId}" does not match any option`,
                },
              ]
          return [...duplicateQuestion, ...duplicateOptions, ...missingCorrect]
        })
      })
    )
  )

const problemsIn = (acts: readonly Act[]): readonly ActProblem[] => [
  ...misnumbered(acts),
  ...duplicated(acts),
  ...quizProblems(acts),
]

export const parse = (raw: unknown): Result<Course, readonly ContentError[]> =>
  pipe(
    parseWith(CourseSchema)(raw),
    mapErr((issues) => issues.map(fromIssue)),
    flatMap((course): Result<Course, readonly ContentError[]> => {
      const problems = problemsIn(course.acts)
      return problems.length === 0
        ? ok(course)
        : err(
            problems.map(({ act, path, message }) => ({
              field: fieldOf(['acts', act, ...path]),
              message,
            }))
          )
    })
  )

export const parseFiles = (
  files: readonly ContentFile[]
): Result<Course, readonly ContentFileError[]> => {
  const parsed = files.map(({ file, raw }) =>
    pipe(
      parseWith(ActSchema)(raw),
      mapErr((issues) => issues.map((issue) => ({ file, ...fromIssue(issue) })))
    )
  )
  const acts = parsed.flatMap((result) => (result.kind === 'ok' ? [result.value] : []))
  const problems = problemsIn(acts)
  const errors = [
    ...parsed.flatMap((result) => (result.kind === 'err' ? result.error : [])),
    ...(acts.length === files.length
      ? files.flatMap(({ file }, index) =>
          problems
            .filter(({ act }) => act === index)
            .map(({ path, message }) => ({ file, field: fieldOf(path), message }))
        )
      : []),
  ]
  return errors.length === 0 ? ok({ acts }) : err(errors)
}

export const unsampledAnswerKeys = (files: readonly ContentFile[]): readonly ContentFileError[] =>
  files.flatMap(({ file, raw }) =>
    answerKeysIn(raw)
      .filter(({ sample }) => !sample)
      .map(({ path }) => ({
        file,
        field: fieldOf(path),
        message:
          'an answer key that is not marked "sample": true; real answer keys belong in the private sra-assessments repository',
      }))
  )

export const formatFileError = ({ file, field, message }: ContentFileError): string =>
  `${file}: ${field}: ${message}`
