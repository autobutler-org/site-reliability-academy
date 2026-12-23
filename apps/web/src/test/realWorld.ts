import { afterEach, expect } from 'vitest'

const touched: string[] = []

export const takeTouched = (): readonly string[] => touched.splice(0)

export const refuse = (what: string) => (): never => {
  touched.push(what)
  throw new Error(
    `A test touched ${what}. Pass it in as an argument, or fake it with vi.setSystemTime, vi.spyOn or vi.stubGlobal.`
  )
}

afterEach(() => {
  expect(takeTouched(), 'a test touched the real world and swallowed the error').toEqual([])
})
