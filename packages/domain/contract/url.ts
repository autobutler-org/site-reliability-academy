import { z } from 'zod'

export const HttpsUrlSchema = z.url({ protocol: /^https$/ })
export type HttpsUrl = z.infer<typeof HttpsUrlSchema>
