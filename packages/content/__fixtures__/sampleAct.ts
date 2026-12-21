export const sampleModule = (slug: string, number: number) => ({
  id: `module-${slug}`,
  number,
  title: `Module ${slug}`,
  runsIn: 'browser',
  rounds: ['troubleshooting'],
  lectures: [
    {
      id: `lecture-${slug}`,
      title: `Lecture ${slug}`,
      exercise: { pressure: 'practice', id: `exercise-${slug}`, title: `Exercise ${slug}` },
    },
  ],
  outage: {
    pressure: 'module_final',
    id: `outage-${slug}`,
    title: `Outage ${slug}`,
    summary: `The outage that ends module ${slug}.`,
  },
})

export const sampleAct = (number: number) => ({
  id: `act-${number}`,
  number,
  title: `Act ${number}`,
  modules: [sampleModule(`${number}-1`, 1), sampleModule(`${number}-2`, 2)],
  final: { pressure: 'act_final', id: `final-${number}`, title: `Act ${number} final` },
})
