import { describe, expect, it } from 'vitest'

import {
  ActIdSchema,
  ActReviewSummarySchema,
  BillingPortalResponseSchema,
  CheckoutSessionRequestSchema,
  CheckoutSessionResponseSchema,
  CommitShaSchema,
  DeleteAccountRequestSchema,
  DeleteAccountResponseSchema,
  EntitlementListResponseSchema,
  FavorIdSchema,
  FavorListResponseSchema,
  ForkConnectionSchema,
  GitHubIdentitySchema,
  GradeRecordListResponseSchema,
  GradeRecordSchema,
  HttpsUrlSchema,
  LectureIdSchema,
  LectureQuizResultSchema,
  LogoutRequestSchema,
  LogoutResponseSchema,
  PostmortemCheckResultSchema,
  PostmortemSubmissionSchema,
  PreventionStatusSchema,
  RematchRecordSchema,
  RematchSubmissionSchema,
  SessionSchema,
  SignedPlaybackResponseSchema,
  SubmitAttemptRequestSchema,
  SubmitLectureQuizRequestSchema,
  VideoManifestEntrySchema,
  VideoManifestResponseSchema,
} from './index'

const sha1 = 'a'.repeat(40)
const sha256 = 'b'.repeat(64)

const score = {
  sloTarget: 0.999,
  timeToDetectMs: 60_000,
  timeToMitigateMs: 600_000,
  budgetSpentPercent: 24.8,
  budgetRemainingMs: 1_819_200,
}

const session = {
  learner: { id: 'learner-1', displayName: 'Ada', seed: 42 },
  github: { id: 583_231, login: 'ada-l', avatarUrl: 'https://avatars.example.test/u/583231' },
  fork: { status: 'connected', repo: 'ada-l/sra-labs', lastSyncedAt: 1_700_000_000_000 },
  csrf: { token: 'csrf-token-1', headerName: 'X-CSRF-Token', expiresAt: 1_700_000_900_000 },
  expiresAt: 1_700_043_200_000,
}

const outageGrade = {
  component: 'outage',
  exerciseId: 'outage-1-1',
  outcome: 'passed',
  commitSha: sha1,
  errorBudget: score,
  gradedBy: 'api',
  gradedAt: 1_700_000_000_000,
}

const postmortem = {
  summary: 'Checkout failed for coupon users for ten minutes.',
  impact: '1,400 failed checkouts; a quarter of the monthly error budget.',
  timeline: [
    { at: 1_700_000_000_000, description: 'Burn-rate alert fired' },
    { at: 1_700_000_300_000, description: 'Rolled back billing' },
  ],
  contributingFactors: ['The canary did not exercise coupons'],
  actionItems: [{ description: 'Add a coupon checkout to the canary' }],
  commitSha: sha256,
}

const videoEntry = {
  kind: 'video',
  lectureId: 'lecture-1-1-1',
  durationMs: 420_000,
  chapters: [
    { title: 'What a pod is', startMs: 0 },
    { title: 'Why it restarts', startMs: 95_000 },
  ],
  captionsUrl: 'https://video.example.test/lecture-1-1-1/captions.vtt',
  transcriptUrl: 'https://video.example.test/lecture-1-1-1/transcript.md',
}

describe('wire contract ids and urls added for the platform', () => {
  it('accepts valid act, lecture and favor ids and rejects empty ones', () => {
    expect(ActIdSchema.safeParse('act-1').success).toBe(true)
    expect(ActIdSchema.safeParse('').success).toBe(false)
    expect(LectureIdSchema.safeParse('lecture-1-1-1').success).toBe(true)
    expect(LectureIdSchema.safeParse('').success).toBe(false)
    expect(FavorIdSchema.safeParse('favor-1').success).toBe(true)
    expect(FavorIdSchema.safeParse('').success).toBe(false)
  })

  it('accepts a full SHA-1 or SHA-256 commit id and nothing shorter or uppercase', () => {
    expect(CommitShaSchema.safeParse(sha1).success).toBe(true)
    expect(CommitShaSchema.safeParse(sha256).success).toBe(true)
    expect(CommitShaSchema.safeParse('abc1234').success).toBe(false)
    expect(CommitShaSchema.safeParse('A'.repeat(40)).success).toBe(false)
    expect(CommitShaSchema.safeParse(`${sha1}\nextra`).success).toBe(false)
    expect(SubmitAttemptRequestSchema.safeParse({ note: '', commitSha: sha1 }).success).toBe(true)
    expect(SubmitAttemptRequestSchema.safeParse({ note: '', commitSha: 'main' }).success).toBe(
      false
    )
  })

  it('accepts only https urls', () => {
    expect(HttpsUrlSchema.safeParse('https://billing.example.test/portal').success).toBe(true)
    expect(HttpsUrlSchema.safeParse('http://billing.example.test/portal').success).toBe(false)
    expect(HttpsUrlSchema.safeParse('javascript:alert(1)').success).toBe(false)
    expect(HttpsUrlSchema.safeParse('/portal').success).toBe(false)
  })
})

describe('wire contract session schemas', () => {
  it('parses a session with a connected fork and with none', () => {
    expect(SessionSchema.safeParse(session)).toEqual({ success: true, data: session })
    const unconnected = { ...session, fork: { status: 'not_connected' } }
    expect(SessionSchema.safeParse(unconnected)).toEqual({ success: true, data: unconnected })
  })

  it('rejects a malformed identity, fork or CSRF token', () => {
    expect(GitHubIdentitySchema.safeParse({ ...session.github, id: 0 }).success).toBe(false)
    expect(GitHubIdentitySchema.safeParse({ ...session.github, login: '' }).success).toBe(false)
    expect(
      GitHubIdentitySchema.safeParse({ ...session.github, avatarUrl: 'http://a.test/x' }).success
    ).toBe(false)
    expect(ForkConnectionSchema.safeParse({ status: 'connected' }).success).toBe(false)
    expect(ForkConnectionSchema.safeParse({ ...session.fork, repo: 'sra-labs' }).success).toBe(
      false
    )
    expect(ForkConnectionSchema.safeParse({ status: 'pending' }).success).toBe(false)
    expect(SessionSchema.safeParse({ ...session, csrf: { token: '' } }).success).toBe(false)
    expect(SessionSchema.safeParse({ ...session, github: undefined }).success).toBe(false)
  })

  it('parses the sign-out and account deletion payloads and rejects stray fields', () => {
    expect(LogoutRequestSchema.safeParse({}).success).toBe(true)
    expect(LogoutRequestSchema.safeParse({ token: 'x' }).success).toBe(false)
    expect(LogoutResponseSchema.safeParse({ sessionsEnded: 3 }).success).toBe(true)
    expect(LogoutResponseSchema.safeParse({ sessionsEnded: 0 }).success).toBe(false)
    expect(DeleteAccountRequestSchema.safeParse({ confirmLogin: 'ada-l' }).success).toBe(true)
    expect(DeleteAccountRequestSchema.safeParse({ confirmLogin: '' }).success).toBe(false)
    expect(
      DeleteAccountRequestSchema.safeParse({ confirmLogin: 'ada-l', password: 'x' }).success
    ).toBe(false)
    expect(DeleteAccountResponseSchema.safeParse({ deletedAt: 1 }).success).toBe(true)
    expect(DeleteAccountResponseSchema.safeParse({}).success).toBe(false)
  })
})

describe('wire contract grade schemas', () => {
  it('parses a grade record for every component, keyed by exercise or by lecture', () => {
    const records = [
      outageGrade,
      { ...outageGrade, component: 'exercise', errorBudget: undefined, commitSha: undefined },
      { ...outageGrade, component: 'postmortem', gradedBy: 'human' },
      { ...outageGrade, component: 'prevention' },
      {
        component: 'lecture_quiz',
        lectureId: 'lecture-1-1-1',
        outcome: 'failed',
        gradedBy: 'api',
        gradedAt: 1_700_000_000_000,
      },
    ]
    records.forEach((record) => {
      expect(GradeRecordSchema.safeParse(record).success).toBe(true)
    })
    expect(GradeRecordListResponseSchema.safeParse({ grades: records }).success).toBe(true)
  })

  it('rejects a grade record with the wrong key, component, grader, commit or score', () => {
    expect(GradeRecordSchema.safeParse({ ...outageGrade, exerciseId: undefined }).success).toBe(
      false
    )
    expect(GradeRecordSchema.safeParse({ ...outageGrade, component: 'lecture_quiz' }).success).toBe(
      false
    )
    expect(GradeRecordSchema.safeParse({ ...outageGrade, component: 'favor' }).success).toBe(false)
    expect(GradeRecordSchema.safeParse({ ...outageGrade, gradedBy: 'ai' }).success).toBe(false)
    expect(GradeRecordSchema.safeParse({ ...outageGrade, commitSha: 'HEAD' }).success).toBe(false)
    expect(GradeRecordSchema.safeParse({ ...outageGrade, outcome: 'helped' }).success).toBe(false)
    expect(
      GradeRecordSchema.safeParse({ ...outageGrade, errorBudget: { ...score, sloTarget: 1 } })
        .success
    ).toBe(false)
  })

  it('parses a postmortem, even an unfinished one, and its check result', () => {
    expect(PostmortemSubmissionSchema.safeParse(postmortem)).toEqual({
      success: true,
      data: postmortem,
    })
    expect(
      PostmortemSubmissionSchema.safeParse({
        summary: '',
        impact: '',
        timeline: [],
        contributingFactors: [],
        actionItems: [],
      }).success
    ).toBe(true)
    expect(PostmortemSubmissionSchema.safeParse({ ...postmortem, timeline: 'later' }).success).toBe(
      false
    )
    expect(PostmortemSubmissionSchema.safeParse({ ...postmortem, commitSha: 'x' }).success).toBe(
      false
    )

    const result = {
      attemptId: 'attempt-1',
      checkedAt: 1_700_000_400_000,
      outcome: 'failed',
      checks: [
        { id: 'summary', passed: true, message: 'Says what happened' },
        { id: 'action-items', passed: false, message: 'Lists a concrete action item' },
      ],
    }
    expect(PostmortemCheckResultSchema.safeParse(result)).toEqual({ success: true, data: result })
    expect(
      PostmortemCheckResultSchema.safeParse({
        ...result,
        checks: [{ id: 'Not A Slug', passed: true, message: 'x' }],
      }).success
    ).toBe(false)
    expect(PostmortemCheckResultSchema.safeParse({ ...result, outcome: 'pending' }).success).toBe(
      false
    )
  })

  it('parses lecture quiz submissions and graded results', () => {
    const submission = {
      answers: [
        { questionId: 'q-1', selectedOptionId: 'opt-a' },
        { questionId: 'q-2', selectedOptionId: 'opt-b' },
      ],
    }
    expect(SubmitLectureQuizRequestSchema.safeParse(submission)).toEqual({
      success: true,
      data: submission,
    })
    expect(SubmitLectureQuizRequestSchema.safeParse({ answers: [] }).success).toBe(false)
    expect(
      SubmitLectureQuizRequestSchema.safeParse({
        answers: [{ questionId: 'Not A Slug', selectedOptionId: 'opt-a' }],
      }).success
    ).toBe(false)

    const graded = {
      lectureId: 'lecture-1-1-1',
      gradedAt: 1_700_000_500_000,
      outcome: 'failed',
      correctCount: 1,
      totalCount: 2,
      results: [
        {
          questionId: 'q-1',
          selectedOptionId: 'opt-a',
          correct: true,
          explanation: 'An SLO is a target for a user-facing SLI.',
        },
        {
          questionId: 'q-2',
          selectedOptionId: 'opt-b',
          correct: false,
          explanation: 'Error budget is 1 minus the SLO target over the window.',
        },
      ],
    }
    expect(LectureQuizResultSchema.safeParse(graded)).toEqual({ success: true, data: graded })
    expect(LectureQuizResultSchema.safeParse({ ...graded, totalCount: 0 }).success).toBe(false)
    expect(LectureQuizResultSchema.safeParse({ ...graded, results: [] }).success).toBe(false)
  })

  it('parses a rematch comparison and its record', () => {
    const comparison = {
      whereAiWasFaster: 'It found the bad deploy from the log in one step.',
      whereAiWasWrong: 'It was sure the database was down. It was not.',
    }
    expect(RematchSubmissionSchema.safeParse(comparison).success).toBe(true)
    expect(RematchSubmissionSchema.safeParse({ whereAiWasFaster: 'x' }).success).toBe(false)
    expect(
      RematchRecordSchema.safeParse({ attemptId: 'attempt-1', submittedAt: 1, comparison }).success
    ).toBe(true)
    expect(
      RematchRecordSchema.safeParse({ attemptId: '', submittedAt: 1, comparison }).success
    ).toBe(false)
  })

  it('parses every prevention status and rejects a replay with no commit', () => {
    const replayed = { exerciseId: 'outage-3-1', commitSha: sha1, submittedAt: 10 }
    const statuses = [
      { exerciseId: 'outage-3-1', status: 'not_submitted' },
      { ...replayed, status: 'pending' },
      { ...replayed, status: 'caught', verifiedAt: 20 },
      { ...replayed, status: 'missed', verifiedAt: 20 },
    ]
    statuses.forEach((status) => {
      expect(PreventionStatusSchema.safeParse(status)).toEqual({ success: true, data: status })
    })
    expect(
      PreventionStatusSchema.safeParse({ exerciseId: 'outage-3-1', status: 'pending' }).success
    ).toBe(false)
    expect(PreventionStatusSchema.safeParse({ ...replayed, status: 'caught' }).success).toBe(false)
    expect(PreventionStatusSchema.safeParse({ ...replayed, status: 'verified' }).success).toBe(
      false
    )
  })

  it('parses an act review and rejects negative numbers', () => {
    const review = {
      actId: 'act-2',
      outagesReviewed: 9,
      meanTimeToDetectMs: 90_000,
      meanTimeToMitigateMs: 840_000,
      pagesTaken: 31,
      budgetSpentPercent: 212.5,
      toilHours: 6.5,
    }
    expect(ActReviewSummarySchema.safeParse(review)).toEqual({ success: true, data: review })
    expect(ActReviewSummarySchema.safeParse({ ...review, pagesTaken: -1 }).success).toBe(false)
    expect(ActReviewSummarySchema.safeParse({ ...review, toilHours: -0.5 }).success).toBe(false)
    expect(ActReviewSummarySchema.safeParse({ ...review, pagesTaken: 1.5 }).success).toBe(false)
    expect(ActReviewSummarySchema.safeParse({ ...review, actId: '' }).success).toBe(false)
  })
})

describe('wire contract favor schemas', () => {
  it('lists favors and has no field a grade is read from', () => {
    const favor = {
      id: 'favor-1',
      attemptId: 'attempt-1',
      coworkerId: 'support-lead',
      ask: 'Can you check my query?',
      outcome: 'declined_well',
      recordedAt: 5,
    }
    expect(FavorListResponseSchema.safeParse({ favors: [favor] })).toEqual({
      success: true,
      data: { favors: [favor] },
    })
    expect(
      FavorListResponseSchema.safeParse({ favors: [{ ...favor, outcome: 'passed' }] }).success
    ).toBe(false)
    expect(GradeRecordSchema.safeParse({ ...favor, exerciseId: 'outage-1-1' }).success).toBe(false)
  })
})

describe('wire contract video schemas', () => {
  it('parses a video entry and a brief-only entry', () => {
    const brief = { kind: 'brief', lectureId: 'lecture-1-1-2' }
    expect(VideoManifestResponseSchema.safeParse({ entries: [videoEntry, brief] })).toEqual({
      success: true,
      data: { entries: [videoEntry, brief] },
    })
  })

  it('rejects a video with no captions, a bad chapter or an unknown kind', () => {
    expect(
      VideoManifestEntrySchema.safeParse({ ...videoEntry, captionsUrl: undefined }).success
    ).toBe(false)
    expect(
      VideoManifestEntrySchema.safeParse({ ...videoEntry, transcriptUrl: 'transcript.md' }).success
    ).toBe(false)
    expect(
      VideoManifestEntrySchema.safeParse({
        ...videoEntry,
        chapters: [{ title: '', startMs: 0 }],
      }).success
    ).toBe(false)
    expect(
      VideoManifestEntrySchema.safeParse({
        ...videoEntry,
        chapters: [{ title: 'Intro', startMs: -1 }],
      }).success
    ).toBe(false)
    expect(VideoManifestEntrySchema.safeParse({ ...videoEntry, durationMs: 0 }).success).toBe(false)
    expect(VideoManifestEntrySchema.safeParse({ ...videoEntry, kind: 'audio' }).success).toBe(false)
  })

  it('parses a signed playback url with its expiry', () => {
    const signed = {
      lectureId: 'lecture-1-1-1',
      url: 'https://video.example.test/lecture-1-1-1/playlist.m3u8?expires=1&signature=sample',
      expiresAt: 1_700_000_300_000,
    }
    expect(SignedPlaybackResponseSchema.safeParse(signed)).toEqual({ success: true, data: signed })
    expect(
      SignedPlaybackResponseSchema.safeParse({ ...signed, expiresAt: undefined }).success
    ).toBe(false)
    expect(
      SignedPlaybackResponseSchema.safeParse({ ...signed, url: 'http://v.test/a' }).success
    ).toBe(false)
  })
})

describe('wire contract entitlement and billing schemas', () => {
  it('lists entitlements with and without an expiry', () => {
    const entitlements = [
      { capability: 'office_hours', grantedAt: 1, expiresAt: 2 },
      { capability: 'graded_finals', grantedAt: 1 },
    ]
    expect(EntitlementListResponseSchema.safeParse({ entitlements })).toEqual({
      success: true,
      data: { entitlements },
    })
    expect(
      EntitlementListResponseSchema.safeParse({ entitlements: [{ capability: '', grantedAt: 1 }] })
        .success
    ).toBe(false)
  })

  it('carries a redirect url and nothing else, in either direction', () => {
    const redirect = { url: 'https://billing.example.test/session' }
    expect(CheckoutSessionRequestSchema.safeParse({ capability: 'office_hours' }).success).toBe(
      true
    )
    expect(
      CheckoutSessionRequestSchema.safeParse({ capability: 'office_hours', cardNumber: '4242' })
        .success
    ).toBe(false)
    expect(CheckoutSessionResponseSchema.safeParse(redirect)).toEqual({
      success: true,
      data: redirect,
    })
    expect(BillingPortalResponseSchema.safeParse(redirect)).toEqual({
      success: true,
      data: redirect,
    })
    expect(
      CheckoutSessionResponseSchema.safeParse({ ...redirect, cardNumber: '4242' }).success
    ).toBe(false)
    expect(BillingPortalResponseSchema.safeParse({ ...redirect, last4: '4242' }).success).toBe(
      false
    )
    expect(CheckoutSessionResponseSchema.safeParse({ url: 'javascript:alert(1)' }).success).toBe(
      false
    )
    expect(BillingPortalResponseSchema.safeParse({ url: 'http://billing.test' }).success).toBe(
      false
    )
  })
})
