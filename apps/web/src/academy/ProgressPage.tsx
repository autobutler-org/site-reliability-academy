import { useState, type ChangeEvent } from 'react'

import { COURSE, lessonsOf } from '../course'
import {
  lessonStatus,
  parseProgress,
  serializeProgress,
  type LessonStatus,
} from '../progress/progress'
import { useProgress, useProgressStore } from '../progress/react'
import { Button, Card, Dialog, Heading } from '../ui'
import styles from './ProgressPage.module.css'
import { RouteLink } from './RouteLink'

/**
 * `#/progress`: a summary, plus export and import. There's no sign-in, so a file is the only way
 * to move progress to another browser (#40).
 */
export function ProgressPage() {
  const store = useProgressStore()
  const progress = useProgress()
  const [message, setMessage] = useState<string>()
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)

  function exportFile() {
    const blob = new Blob([serializeProgress(progress)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'site-reliability-academy-progress.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const imported = parseProgress(await file.text())
    if (!imported) {
      setMessage("That file isn't a progress file this version of the academy can read.")
      return
    }
    store.replace(imported)
    setMessage('Progress imported.')
  }

  function confirmClear() {
    store.clear()
    setConfirmClearOpen(false)
    setMessage('Progress cleared.')
  }

  return (
    <article className={styles.page}>
      <Heading level={1}>Your progress</Heading>
      <p className={styles.paragraph}>
        <RouteLink to="/portfolio">View your portfolio</RouteLink>
      </p>
      <p className={styles.paragraph}>
        Progress is saved in this browser only. There's no account. To move it to another browser or
        computer, export it here and import it there.
      </p>
      {store.discardedOnLoad && (
        <p className={styles.notice} role="status">
          Your saved progress couldn't be read, so the academy started fresh. The old save is kept
          in this browser under <code>sra:progress:v1:discarded</code>.
        </p>
      )}
      {store.saveFailed && (
        <p className={styles.notice} role="status">
          This browser isn't letting the academy save, so progress will be lost when you close the
          tab. Private browsing often does this.
        </p>
      )}

      <ul className={styles.summary}>
        {COURSE.tracks.map((track) => {
          const statuses = lessonsOf(track).map((lesson) => lessonStatus(progress, lesson.id))
          const count = (wanted: LessonStatus) =>
            statuses.filter((status) => status === wanted).length
          const placedOut = count('placed-out')
          return (
            <Card as="li" key={track.id}>
              <strong>{track.title}:</strong> {count('complete')} of {statuses.length} lessons
              complete
              {placedOut > 0 && `, ${placedOut} placed out by a placement check`} so far. More are
              being written.
            </Card>
          )
        })}
      </ul>

      <div className={styles.actions}>
        <Button onClick={exportFile}>Export progress</Button>
        <label className={styles.fileLabel}>
          Import progress
          <input
            type="file"
            accept="application/json,.json"
            className={styles.visuallyHidden}
            onChange={importFile}
          />
        </label>
        <Button variant="danger" onClick={() => setConfirmClearOpen(true)}>
          Clear progress
        </Button>
      </div>
      {message && (
        <p role="status" className={styles.notice}>
          {message}
        </p>
      )}
      <Dialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Clear all progress?"
      >
        <div className={styles.dialogBody}>
          <p className={styles.paragraph}>
            Clear all your course progress in this browser? This can’t be undone.
          </p>
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={() => setConfirmClearOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmClear}>
              Clear progress
            </Button>
          </div>
        </div>
      </Dialog>
    </article>
  )
}
