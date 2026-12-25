import type { ComponentType } from 'react'

import { AccountPage } from './AccountPage'
import { ActReviewPage } from './ActReviewPage'
import { ActsCourseMapPage } from './ActsCourseMap'
import { CourseMap } from './CourseMap'
import { ExercisePage } from './ExercisePage'
import { Landing } from './Landing'
import { LecturePage } from './LecturePage'
import { LessonPage } from './LessonPage'
import { NotFound } from './NotFound'
import { PlacementCheckPage } from './PlacementCheckPage'
import { ProgressPage } from './ProgressPage'
import { PortfolioPage } from './PortfolioPage'

export type AcademyRoute =
  | {
      readonly kind: 'page'
      readonly path: string
      readonly component: ComponentType
    }
  | {
      readonly kind: 'redirect'
      readonly path: string
      readonly to: string
    }

export const ACADEMY_ROUTES: readonly AcademyRoute[] = [
  { kind: 'page', path: '/', component: Landing },
  { kind: 'redirect', path: '/course', to: '/course/practitioner' },
  { kind: 'page', path: '/course/:trackId', component: CourseMap },
  { kind: 'page', path: '/acts', component: ActsCourseMapPage },
  { kind: 'page', path: '/acts/:actId/review', component: ActReviewPage },
  { kind: 'page', path: '/lecture/:lectureId', component: LecturePage },
  { kind: 'page', path: '/exercise/:exerciseId', component: ExercisePage },
  { kind: 'page', path: '/lesson/:lessonId', component: LessonPage },
  { kind: 'page', path: '/placement/:unitId', component: PlacementCheckPage },
  { kind: 'page', path: '/progress', component: ProgressPage },
  { kind: 'page', path: '/portfolio', component: PortfolioPage },
  { kind: 'page', path: '/account', component: AccountPage },
  { kind: 'page', path: '*', component: NotFound },
]
