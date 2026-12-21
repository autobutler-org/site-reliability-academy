export const assertNever = (value: never): never => {
  // eslint-disable-next-line no-restricted-syntax -- reaching this line is a bug: the compiler proved every case was handled
  throw new Error(`Unhandled case: ${JSON.stringify(value)}`)
}
