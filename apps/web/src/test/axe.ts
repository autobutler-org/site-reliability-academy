import axe from 'axe-core'

/**
 * Every axe violation in the rendered document, as `id: help` lines. Two rules are off because a
 * jsdom test can't answer them: `color-contrast` needs layout (src/ui/tokens.test.ts checks the
 * token pairs instead), and `region` is about a whole page's landmarks, not one component.
 */
export async function axeViolations(): Promise<readonly string[]> {
  const results = await axe.run(document.body, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  })
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`)
}
