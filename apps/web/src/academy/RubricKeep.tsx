import { useId, useState } from 'react'

import type { RubricItem } from '../course'
import { Markdown } from '../features/shared/Markdown'
import { Field } from '../ui'
import styles from './RubricKeep.module.css'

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
    <div className={styles.root}>
      <p className={styles.description}>{description}</p>
      <fieldset className={styles.rubric}>
        <legend>Score your work: tick each check that is a yes</legend>
        <ul className={styles.checklist}>
          {rubric.map((item) => (
            <li key={item.id} className={styles.checkItem}>
              <input
                id={`${id}-${item.id}`}
                type="checkbox"
                className={styles.checkbox}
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
                <p id={`${id}-${item.id}-when`} className={styles.hint}>
                  Yes when: <Markdown inline source={item.yesWhen} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      </fieldset>
      <div className={styles.whereWrap}>
        <Field
          label="Where your work is (optional: a link or a note)"
          type="text"
          value={where}
          onChange={(event) => setWhere(event.target.value)}
        />
      </div>
      <div role="status" className={styles.status}>
        {missing.length === 0 ? (
          <p className={styles.kept}>
            All {rubric.length} are yes: your work is finished{where && ` (${where})`}.
          </p>
        ) : (
          <>
            <p className={styles.kept}>
              {rubric.length - missing.length} of {rubric.length} are yes.
            </p>
            {yes.length > 0 && (
              <>
                <p className={styles.missingHeading}>Still to add:</p>
                <ul className={styles.missingList}>
                  {missing.map((item) => (
                    <li key={item.id}>{item.check}</li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
      <p className={styles.hint}>
        This score is kept while the page is open and is not saved. Keep the work itself, and note
        your score on it.
      </p>
    </div>
  )
}
