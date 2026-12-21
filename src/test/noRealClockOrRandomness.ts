import { refuse } from './realWorld'

globalThis.Date = new Proxy(Date, {
  construct: (target, args: readonly unknown[], newTarget) =>
    args.length === 0
      ? refuse('the real clock (new Date())')()
      : (Reflect.construct(target, args, newTarget) as object), // Reflect.construct returns any
  apply: refuse('the real clock (Date())'),
  get: (target, property, receiver) =>
    property === 'now'
      ? refuse('the real clock (Date.now())')
      : (Reflect.get(target, property, receiver) as unknown), // Reflect.get returns any
})

Math.random = refuse('real randomness (Math.random())')
globalThis.crypto.getRandomValues = refuse('real randomness (crypto.getRandomValues())')
globalThis.crypto.randomUUID = refuse('real randomness (crypto.randomUUID())')
