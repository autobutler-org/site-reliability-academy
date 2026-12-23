import { z } from 'zod'

import { LectureIdSchema } from './ids'
import { HttpsUrlSchema } from './url'

export const VideoChapterSchema = z
  .object({
    title: z.string().min(1),
    startMs: z.int().nonnegative(),
  })
  .readonly()
export type VideoChapter = z.infer<typeof VideoChapterSchema>

export const BriefOnlyEntrySchema = z
  .object({
    kind: z.literal('brief'),
    lectureId: LectureIdSchema,
  })
  .readonly()

export const VideoEntrySchema = z
  .object({
    kind: z.literal('video'),
    lectureId: LectureIdSchema,
    durationMs: z.int().positive(),
    chapters: z.array(VideoChapterSchema).readonly(),
    captionsUrl: HttpsUrlSchema,
    transcriptUrl: HttpsUrlSchema,
  })
  .readonly()

export const VideoManifestEntrySchema = z.discriminatedUnion('kind', [
  BriefOnlyEntrySchema,
  VideoEntrySchema,
])
export type VideoManifestEntry = z.infer<typeof VideoManifestEntrySchema>

export const VideoManifestResponseSchema = z
  .object({
    entries: z.array(VideoManifestEntrySchema).readonly(),
  })
  .readonly()
export type VideoManifestResponse = z.infer<typeof VideoManifestResponseSchema>

export const SignedPlaybackResponseSchema = z
  .object({
    lectureId: LectureIdSchema,
    url: HttpsUrlSchema,
    expiresAt: z.number(),
  })
  .readonly()
export type SignedPlaybackResponse = z.infer<typeof SignedPlaybackResponseSchema>
