import type { Result } from '@sra/domain/result'

import act1 from './outline/act-1.json'
import act2 from './outline/act-2.json'
import act3 from './outline/act-3.json'
import act4 from './outline/act-4.json'
import act5 from './outline/act-5.json'
import act6 from './outline/act-6.json'
import epilogue from './outline/epilogue.json'
import { parseFiles, type ContentFile, type ContentFileError } from './parse'
import type { Course } from './schema'

export const outlineFiles: readonly ContentFile[] = [
  { file: 'packages/content/outline/act-1.json', raw: act1 },
  { file: 'packages/content/outline/act-2.json', raw: act2 },
  { file: 'packages/content/outline/act-3.json', raw: act3 },
  { file: 'packages/content/outline/act-4.json', raw: act4 },
  { file: 'packages/content/outline/act-5.json', raw: act5 },
  { file: 'packages/content/outline/act-6.json', raw: act6 },
  { file: 'packages/content/outline/epilogue.json', raw: epilogue },
]

export const loadOutline = (): Result<Course, readonly ContentFileError[]> =>
  parseFiles(outlineFiles)
