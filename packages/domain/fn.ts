export function pipe<A>(value: A): A
export function pipe<A, B>(value: A, ab: (a: A) => B): B
export function pipe<A, B, C>(value: A, ab: (a: A) => B, bc: (b: B) => C): C
export function pipe<A, B, C, D>(value: A, ab: (a: A) => B, bc: (b: B) => C, cd: (c: C) => D): D
export function pipe<A, B, C, D, E>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E
): E
export function pipe<A, B, C, D, E, F>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F
): F
export function pipe<A, B, C, D, E, F, G>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F,
  fg: (f: F) => G
): G
export function pipe<A, B, C, D, E, F, G, H>(
  value: A,
  ab: (a: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F,
  fg: (f: F) => G,
  gh: (g: G) => H
): H
export function pipe(value: unknown, ...fns: readonly ((x: unknown) => unknown)[]): unknown {
  return fns.reduce((acc, f) => f(acc), value)
}

export function flow<A extends readonly unknown[], B>(ab: (...args: A) => B): (...args: A) => B
export function flow<A extends readonly unknown[], B, C>(
  ab: (...args: A) => B,
  bc: (b: B) => C
): (...args: A) => C
export function flow<A extends readonly unknown[], B, C, D>(
  ab: (...args: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D
): (...args: A) => D
export function flow<A extends readonly unknown[], B, C, D, E>(
  ab: (...args: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E
): (...args: A) => E
export function flow<A extends readonly unknown[], B, C, D, E, F>(
  ab: (...args: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F
): (...args: A) => F
export function flow<A extends readonly unknown[], B, C, D, E, F, G>(
  ab: (...args: A) => B,
  bc: (b: B) => C,
  cd: (c: C) => D,
  de: (d: D) => E,
  ef: (e: E) => F,
  fg: (f: F) => G
): (...args: A) => G
export function flow(
  first: (...args: readonly unknown[]) => unknown,
  ...rest: readonly ((x: unknown) => unknown)[]
): (...args: readonly unknown[]) => unknown {
  return (...args) => rest.reduce((acc, f) => f(acc), first(...args))
}
