import { describe, expect, expectTypeOf, it } from 'vitest'

import { assertNever } from './exhaustive'

type Shape =
  | { readonly kind: 'circle'; readonly radius: number }
  | { readonly kind: 'square'; readonly side: number }

const area = (shape: Shape): number => {
  switch (shape.kind) {
    case 'circle':
      return Math.PI * shape.radius ** 2
    case 'square':
      return shape.side ** 2
    default:
      return assertNever(shape)
  }
}

describe('assertNever', () => {
  it('closes a switch that handles every case', () => {
    expect(area({ kind: 'square', side: 3 })).toBe(9)
    expect(area({ kind: 'circle', radius: 1 })).toBe(Math.PI)
  })

  it('accepts only a value the compiler has narrowed to never', () => {
    expectTypeOf(assertNever).parameter(0).toBeNever()
  })

  it('throws, naming the value, when a case reaches it at run time', () => {
    const stray: unknown = { kind: 'triangle' }
    // @ts-expect-error -- a value the types do not allow, as bad data past a boundary would be
    expect(() => area(stray)).toThrow('Unhandled case: {"kind":"triangle"}')
  })
})
