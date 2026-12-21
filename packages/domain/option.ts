import { flow } from './fn'
import { err, ok, type Result } from './result'

export type Some<T> = { readonly kind: 'some'; readonly value: T }
export type None = { readonly kind: 'none' }
export type Option<T> = Some<T> | None

export const some = <T>(value: T): Some<T> => ({ kind: 'some', value })

export const none: None = { kind: 'none' }

export const isSome = <T>(option: Option<T>): option is Some<T> => option.kind === 'some'

export const isNone = <T>(option: Option<T>): option is None => option.kind === 'none'

export const fromNullable = <T>(value: T | null | undefined): Option<T> =>
  value === null || value === undefined ? none : some(value)

export const match =
  <T, U>(cases: { readonly some: (value: T) => U; readonly none: () => U }) =>
  (option: Option<T>): U =>
    option.kind === 'some' ? cases.some(option.value) : cases.none()

export const flatMap =
  <T, U>(f: (value: T) => Option<U>) =>
  (option: Option<T>): Option<U> =>
    option.kind === 'some' ? f(option.value) : option

export const map = <T, U>(f: (value: T) => U) => flatMap(flow(f, some))

export const getOrElse =
  <T>(fallback: () => T) =>
  (option: Option<T>): T =>
    option.kind === 'some' ? option.value : fallback()

export const all = <T>(options: readonly Option<T>[]): Option<readonly T[]> =>
  options.reduce<Option<readonly T[]>>(
    (collected, option) =>
      collected.kind === 'some' && option.kind === 'some'
        ? some([...collected.value, option.value])
        : none,
    some([])
  )

export const toResult =
  <E>(onNone: () => E) =>
  <T>(option: Option<T>): Result<T, E> =>
    option.kind === 'some' ? ok(option.value) : err(onNone())

export const fromResult = <T, E>(result: Result<T, E>): Option<T> =>
  result.kind === 'ok' ? some(result.value) : none
