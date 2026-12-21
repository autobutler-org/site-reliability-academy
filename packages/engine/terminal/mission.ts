import type { GoalPart, Message, Mission, Observed, Seeded } from './types'

export const isDone = (parts: readonly GoalPart[]): boolean =>
  parts.length > 0 && parts.every((part) => part.met)

export const fill = (text: string, seeded: Seeded): string =>
  text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) =>
    key in seeded.facts ? String(seeded.facts[key]) : match
  )

export const situationOf = (mission: Mission, seeded: Seeded): readonly Message[] =>
  mission.situation.map((message) => ({ ...message, text: fill(message.text, seeded) }))

export interface Suggestion {
  readonly key: string
  readonly comment: string
  readonly command: string
}

export function nextSuggestion(
  mission: Mission,
  seeded: Seeded,
  observed: Observed,
  shown: ReadonlySet<string>
): Suggestion | undefined {
  const suggestions = mission.solution.flatMap((step, index): Suggestion[] => {
    if (step.done(seeded, observed)) return []
    if (!shown.has(`${index}:look`)) {
      return [
        { key: `${index}:look`, comment: step.why.look, command: step.look(seeded, observed) },
      ]
    }
    if (!step.act) return []
    return [
      {
        key: `${index}:act`,
        comment: step.why.act ?? step.why.look,
        command: step.act(seeded, observed),
      },
    ]
  })
  return suggestions[0]
}
