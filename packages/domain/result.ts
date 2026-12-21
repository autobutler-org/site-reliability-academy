import { flow } from './fn'

export type Ok<T> = { readonly kind: 'ok'; readonly value: T }
export type Err<E> = { readonly kind: 'err'; readonly error: E }
export type Result<T, E> = Ok<T> | Err<E>

export const ok = <T>(value: T): Ok<T> => ({ kind: 'ok', value })

export const err = <E>(error: E): Err<E> => ({ kind: 'err', error })

export const isOk = <T, E>(result: Result<T, E>): result is Ok<T> => result.kind === 'ok'

export const isErr = <T, E>(result: Result<T, E>): result is Err<E> => result.kind === 'err'

export const match =
  <T, E, U>(cases: { readonly ok: (value: T) => U; readonly err: (error: E) => U }) =>
  (result: Result<T, E>): U =>
    result.kind === 'ok' ? cases.ok(result.value) : cases.err(result.error)

export const flatMap =
  <T, U, E2>(f: (value: T) => Result<U, E2>) =>
  <E>(result: Result<T, E>): Result<U, E | E2> =>
    result.kind === 'ok' ? f(result.value) : result

export const map = <T, U>(f: (value: T) => U) => flatMap(flow(f, ok))

export const mapErr =
  <E, E2>(f: (error: E) => E2) =>
  <T>(result: Result<T, E>): Result<T, E2> =>
    result.kind === 'ok' ? result : err(f(result.error))

export const getOrElse =
  <E, T>(fallback: (error: E) => T) =>
  (result: Result<T, E>): T =>
    result.kind === 'ok' ? result.value : fallback(result.error)

export const all = <T, E>(results: readonly Result<T, E>[]): Result<readonly T[], E> =>
  results.reduce<Result<readonly T[], E>>(
    (collected, result) =>
      collected.kind === 'err'
        ? collected
        : result.kind === 'err'
          ? result
          : ok([...collected.value, result.value]),
    ok([])
  )
