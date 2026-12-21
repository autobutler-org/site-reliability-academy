import { useId, useState } from 'react'

import type { RubricItem } from '../course'
import { Markdown } from '../features/shared/Markdown'

interface RubricKeepProps {
  readonly description: string
  readonly rubric: readonly RubricItem[]
}

/**
 * A Keep the learner makes away from the page and scores here against its rubric. The score and
 * the note live in this component only: no saved shape exists for them yet.
 */
export function RubricKeep({ description, rubric }: RubricKeepProps) {
  const id = useId()
  const [yes, setYes] = useState<readonly string[]>([])
  const [where, setWhere] = useState('')
  const missing = rubric.filter((item) => !yes.includes(item.id))

  return (
    <div className="rubric-keep">
      <p>{description}</p>
      <fieldset className="rubric">
        <legend>Score your diagram: tick each check that is a yes</legend>
        <ul className="checklist">
          {rubric.map((item) => (
            <li key={item.id}>
              <input
                id={`${id}-${item.id}`}
                type="checkbox"
                checked={yes.includes(item.id)}
                aria-describedby={`${id}-${item.id}-when`}
                onChange={(event) =>
                  setYes(
                    event.target.checked
                      ? [...yes, item.id]
                      : yes.filter((other) => other !== item.id)
                  )
                }
              />
              <div>
                <label htmlFor={`${id}-${item.id}`}>{item.check}</label>
                <p id={`${id}-${item.id}-when`} className="hint">
                  Yes when: <Markdown inline source={item.yesWhen} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      </fieldset>
      <p>
        <label htmlFor={`${id}-where`}>Where your diagram is (optional: a link or a note)</label>
        <br />
        <input
          id={`${id}-where`}
          type="text"
          className="rubric-where"
          value={where}
          onChange={(event) => setWhere(event.target.value)}
        />
      </p>
      <div role="status">
        {missing.length === 0 ? (
          <p className="kept">
            All {rubric.length} are yes: your diagram is finished{where && ` (${where})`}.
          </p>
        ) : (
          <>
            <p className="kept">
              {rubric.length - missing.length} of {rubric.length} are yes.
            </p>
            {yes.length > 0 && (
              <>
                <p>Still to add:</p>
                <ul>
                  {missing.map((item) => (
                    <li key={item.id}>{item.check}</li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
      <p className="hint">
        This score is kept while the page is open and is not saved. Keep the diagram itself, and
        note your score on it.
      </p>
    </div>
  )
}
