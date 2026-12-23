export type PolicyNotice =
  'ai-policy' | 'ai-policy-reminder' | 'ai-policy-flip' | 'ai-policy-everyone'

export interface PolicyText {
  readonly title: string
  readonly paragraphs: readonly string[]
}

const WHY =
  "Nobody can supervise an agent doing a job they can't do themselves. What this course builds is the habit of forming your own hypothesis and testing it, and you only get that by doing the work."

export const AI_POLICY: Readonly<Record<PolicyNotice, PolicyText>> = {
  'ai-policy': {
    title: 'Bring your own AI for learning; off during outages',
    paragraphs: [
      'Bring your own AI assistant while you learn concepts, read code, and build through practice exercises. When an outage, incident drill, or assessment begins, turn AI off and diagnose the failure yourself.',
      WHY,
      'Later in the course (Act VI in Acts and Modules, and weeks 27–28 in this preserved track), you build and evaluate your own on-call AI SRE agent against incidents you have already solved by hand.',
    ],
  },
  'ai-policy-reminder': {
    title: 'A reminder before you take the pager',
    paragraphs: [
      'Phase 4 is drills and outages. Keep AI assistants turned off during incidents and postmortems, just like module outages in Acts and Modules.',
      WHY,
      "That's what lets you judge an agent's investigation later, when you already know the causal chain it should have found.",
    ],
  },
  'ai-policy-flip': {
    title: 'Building and supervising an AI SRE agent',
    paragraphs: [
      'Here you design your own AI SRE agent and test it against incidents you already understand, matching Act VI of Acts and Modules. Judgment stays with you: you approve anything it changes, and you are accountable for what it concludes.',
    ],
  },
  'ai-policy-everyone': {
    title: 'A note on AI assistants',
    paragraphs: [
      'Bring your own AI assistant to explore ideas and vocabulary, then make the incident and trade-off calls yourself before asking AI. Module 9 looks at what AI is good and bad at in incident response.',
    ],
  },
}
