import { useId, type ReactNode } from 'react'

import {
  allRewritesPicked,
  blamingSentencesOf,
  POSTMORTEM_SECTIONS,
  REWRITE_FLAW_CATALOG,
  SECTION_LABELS,
  type PostmortemMetadata,
  type PostmortemSentence,
  type PostmortemState,
} from '@sra/engine/postmortem'
import { Badge, Button, Card, Heading } from '../../ui'
import styles from './PostmortemPlayer.module.css'

export interface BlamelessDraftProps {
  readonly metadata: PostmortemMetadata
  readonly sentences: readonly PostmortemSentence[]
  readonly progress: Pick<
    PostmortemState,
    | 'markedIds'
    | 'markEvaluation'
    | 'marksDirty'
    | 'candidateOrder'
    | 'rewritePicks'
    | 'rewriteEvaluation'
    | 'rewritesDirty'
  >
  readonly onToggleMark: (sentenceId: string) => void
  readonly onCheckMarks: () => void
  readonly onPickRewrite: (sentenceId: string, candidateId: string) => void
  readonly onCheckRewrites: () => void
  readonly actionItemsHeading: string
  readonly children: ReactNode
}

export function BlamelessDraft({
  metadata,
  sentences,
  progress,
  onToggleMark,
  onCheckMarks,
  onPickRewrite,
  onCheckRewrites,
  actionItemsHeading,
  children,
}: BlamelessDraftProps) {
  const groupPrefix = useId()
  const blamingSentences = blamingSentencesOf({ sentences })
  const markedSet = new Set(progress.markedIds)
  const markEval = progress.markEvaluation
  const rewriteEval = progress.rewriteEvaluation
  const falsePositiveById = new Map(
    (markEval?.falsePositiveFeedback ?? []).map((item) => [item.sentenceId, item.explanation])
  )
  const rewriteFeedbackById = new Map(
    (rewriteEval?.feedback ?? []).map((item) => [item.sentenceId, item])
  )
  const marksUnlocked = markEval?.marksCorrect ?? false
  const rewritesPickedCount = blamingSentences.filter(
    (sentence) => progress.rewritePicks[sentence.id]
  ).length
  const readyToCheckRewrites = allRewritesPicked({ sentences }, progress.rewritePicks)

  return (
    <>
      <Card as="section" aria-label="Read the postmortem and mark blaming sentences">
        <Heading level={3} size="md">
          1. Read the postmortem and mark the {blamingSentences.length} blaming sentences
        </Heading>
        <p className={styles.sectionIntro}>
          Read the draft incident write-up below from top to bottom. Check each sentence that blames
          a person or team instead of describing what failed in the system, then check your marks.
        </p>

        <article className={styles.document} aria-label={`Postmortem ${metadata.incidentId}`}>
          <header className={styles.docHeader}>
            <div className={styles.docTitleRow}>
              <Badge tone="neutral">{metadata.incidentId}</Badge>
              <Badge tone="danger">{metadata.severity}</Badge>
              <Heading level={4} size="md">
                {metadata.title}
              </Heading>
            </div>
            <dl className={styles.metaGrid}>
              <div>
                <dt>Date</dt>
                <dd>{metadata.date}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{metadata.durationMinutes} minutes</dd>
              </div>
              <div>
                <dt>Services</dt>
                <dd>{metadata.services.join(', ')}</dd>
              </div>
              <div>
                <dt>Authors</dt>
                <dd>{metadata.authors.join(', ')}</dd>
              </div>
            </dl>
          </header>

          {POSTMORTEM_SECTIONS.map((sectionId) => {
            const sectionSentences = sentences.filter((sentence) => sentence.section === sectionId)
            const ListTag = sectionId === 'timeline' ? 'ol' : 'ul'
            return (
              <section
                key={sectionId}
                className={styles.docSection}
                aria-labelledby={`${groupPrefix}-sec-${sectionId}`}
              >
                <h4 id={`${groupPrefix}-sec-${sectionId}`} className={styles.docSectionHeading}>
                  {SECTION_LABELS[sectionId]}
                </h4>
                <ListTag className={styles.sentenceList}>
                  {sectionSentences.map((sentence) => {
                    const marked = markedSet.has(sentence.id)
                    const falsePositiveReason = falsePositiveById.get(sentence.id)
                    const rewriteFb = rewriteFeedbackById.get(sentence.id)
                    const rewritten = rewriteFb?.status === 'good'
                    const foundConfirmed =
                      Boolean(markEval) && marked && sentence.kind === 'blaming'

                    return (
                      <li key={sentence.id} className={styles.sentenceItem}>
                        <label
                          className={marked ? styles.sentenceLabelMarked : styles.sentenceLabel}
                        >
                          <input
                            type="checkbox"
                            checked={marked}
                            onChange={() => onToggleMark(sentence.id)}
                          />
                          <span className={styles.sentenceBody}>
                            <span className={styles.sentenceText}>{sentence.text}</span>
                            {marked && (
                              <span className={styles.sentenceTags}>
                                <Badge
                                  tone={
                                    rewritten ? 'success' : foundConfirmed ? 'accent' : 'neutral'
                                  }
                                >
                                  {rewritten
                                    ? 'Rewritten'
                                    : foundConfirmed
                                      ? 'Blaming sentence found'
                                      : 'Marked as blaming'}
                                </Badge>
                              </span>
                            )}
                          </span>
                        </label>

                        {falsePositiveReason && (
                          <div className={styles.feedbackMiss}>
                            <div className={styles.feedbackHeading}>
                              <Badge tone="danger">Already blameless</Badge>
                            </div>
                            <p className={styles.feedbackText}>{falsePositiveReason}</p>
                          </div>
                        )}

                        {rewritten && (
                          <div className={styles.feedbackGood}>
                            <div className={styles.feedbackHeading}>
                              <Badge tone="success">Blameless rewrite</Badge>
                            </div>
                            <p className={styles.feedbackText}>{rewriteFb.rewrittenText}</p>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ListTag>
              </section>
            )
          })}

          <section
            className={styles.docSection}
            aria-labelledby={`${groupPrefix}-sec-action-items`}
          >
            <h4 id={`${groupPrefix}-sec-action-items`} className={styles.docSectionHeading}>
              {actionItemsHeading}
            </h4>
            <ul className={styles.actionPreviewList}>{children}</ul>
          </section>
        </article>

        <div className={styles.actionRow}>
          <Button variant="primary" onClick={onCheckMarks}>
            Check marked sentences
          </Button>
          <span className={styles.counter}>
            {progress.markedIds.length} marked · {blamingSentences.length} blaming sentences to find
          </span>
        </div>

        {progress.marksDirty && (
          <p className={styles.note}>
            You updated your marks — click Check marked sentences to re-check.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {markEval && (
            <div className={markEval.marksCorrect ? styles.feedbackGood : styles.feedbackMiss}>
              <p className={styles.feedbackText}>
                <strong>{markEval.marksCorrect ? 'Marks complete: ' : 'Keep looking: '}</strong>
                {markEval.summary}
              </p>
            </div>
          )}
        </div>
      </Card>

      <Card as="section" aria-label="Rewrite each blaming sentence">
        <Heading level={3} size="md">
          2. Rewrite each blaming sentence
        </Heading>
        {!marksUnlocked ? (
          <p className={styles.sectionIntro}>
            Find all {blamingSentences.length} blaming sentences in the postmortem above (with no
            blameless sentences marked) to unlock the rewrite choices.
          </p>
        ) : (
          <>
            <p className={styles.sectionIntro}>
              For each blaming sentence you found, choose the rewrite that removes blame while
              keeping every concrete fact needed to prevent a repeat.
            </p>

            <div className={styles.rewriteGroups}>
              {blamingSentences.map((sentence, index) => {
                const candidateIds =
                  progress.candidateOrder[sentence.id] ?? sentence.candidates.map((c) => c.id)
                const pickedId = progress.rewritePicks[sentence.id]
                const fb = rewriteFeedbackById.get(sentence.id)
                const radioName = `${groupPrefix}-rw-${sentence.id}`

                return (
                  <fieldset key={sentence.id} className={styles.fieldset}>
                    <legend className={styles.legend}>
                      {index + 1}. {SECTION_LABELS[sentence.section]} — replace blaming sentence
                    </legend>
                    <p className={styles.originalQuote}>
                      <strong>Original draft:</strong> “{sentence.text}”
                    </p>
                    <p className={styles.blameHint}>{sentence.blameReason}</p>

                    <div className={styles.candidateList}>
                      {candidateIds.map((candidateId) => {
                        const candidate = sentence.candidates.find((c) => c.id === candidateId)
                        if (!candidate) return null
                        const checked = pickedId === candidate.id
                        return (
                          <label
                            key={candidate.id}
                            className={checked ? styles.optionCardSelected : styles.optionCard}
                          >
                            <input
                              type="radio"
                              name={radioName}
                              value={candidate.id}
                              checked={checked}
                              onChange={() => onPickRewrite(sentence.id, candidate.id)}
                            />
                            <span className={styles.optionText}>{candidate.text}</span>
                          </label>
                        )
                      })}
                    </div>

                    {fb && fb.status === 'good' && (
                      <div className={styles.feedbackGood}>
                        <div className={styles.feedbackHeading}>
                          <Badge tone="success">Blameless and factual</Badge>
                        </div>
                        <p className={styles.feedbackText}>{fb.explanation}</p>
                      </div>
                    )}

                    {fb && fb.status === 'flawed' && (
                      <div className={styles.feedbackMiss}>
                        <div className={styles.feedbackHeading}>
                          <Badge tone="danger">{REWRITE_FLAW_CATALOG[fb.flaw].label}</Badge>
                        </div>
                        <p className={styles.feedbackText}>{fb.explanation}</p>
                      </div>
                    )}
                  </fieldset>
                )
              })}
            </div>

            <div className={styles.actionRow}>
              <Button variant="primary" disabled={!readyToCheckRewrites} onClick={onCheckRewrites}>
                Check rewrites
              </Button>
              <span className={styles.counter}>
                {rewritesPickedCount} of {blamingSentences.length} rewrites picked
              </span>
            </div>

            {progress.rewritesDirty && (
              <p className={styles.note}>
                You changed a rewrite pick — click Check rewrites to re-score.
              </p>
            )}

            <div role="status" className={styles.feedbackRegion}>
              {rewriteEval && (
                <>
                  <div className={rewriteEval.allGood ? styles.feedbackGood : styles.feedbackMiss}>
                    <p className={styles.feedbackText}>
                      <strong>{rewriteEval.allGood ? 'Part 1 met: ' : 'Revise rewrites: '}</strong>
                      {rewriteEval.summary}
                    </p>
                  </div>

                  {rewriteEval.flawsEncountered.length > 0 && (
                    <div>
                      <Heading level={4} size="sm">
                        Rewrite traps spotted in this check
                      </Heading>
                      <ul className={styles.flawList} aria-label="Rewrite traps spotted">
                        {rewriteEval.flawsEncountered.map((flawId) => {
                          const flaw = REWRITE_FLAW_CATALOG[flawId]
                          return (
                            <li key={flawId} className={styles.flawItem}>
                              <strong>{flaw.label}:</strong> {flaw.summary}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </Card>
    </>
  )
}
