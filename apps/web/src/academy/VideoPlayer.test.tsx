import {
  VideoManifestEntrySchema,
  type LectureId,
  type VideoManifestEntry,
} from '@sra/domain/contract'
import { parseLectureId } from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'
import { err, type Result } from '@sra/domain/result'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiProvider, createMemoryApiClient, type ApiClient } from '../api'
import {
  APP_STATE_KEY,
  AppStateProvider,
  getLectureState,
  selectLecturePlaybackExpired,
  selectVideoManifestEntry,
  useAppDispatch,
  useAppState,
  type StorageLike,
} from '../state'
import { axeViolations } from '../test/axe'
import { useLectureVideo } from './useLectureVideo'
import { VideoPlayer } from './VideoPlayer'

function must<T>(result: Result<T, unknown>): T {
  if (result.kind === 'err') throw new Error(`Bad fixture: ${JSON.stringify(result.error)}`)
  return result.value
}

const LECTURE_ID: LectureId = must(parseLectureId('lecture-1-1-1'))
const OTHER_LECTURE_ID: LectureId = must(parseLectureId('lecture-1-1-2'))

const BRIEF = `### The one thing

An SLO ties reliability targets to what users actually experience.

### Hook

A team had 100% server uptime while checkout returned 500s.

### Beats

1. **SLIs measure the user.** Latency and error rate at the edge.
2. **SLOs set the target.** Leave room for change.
3. **Error budgets govern pace.** Spend them deliberately.`

const TRANSCRIPT = 'Welcome to Module 1. Today we look at **user-facing SLIs**.'

const VIDEO_ENTRY: VideoManifestEntry = must(
  parseWith(VideoManifestEntrySchema)({
    kind: 'video',
    lectureId: LECTURE_ID,
    durationMs: 600_000,
    chapters: [
      { title: 'The hook', startMs: 0 },
      { title: 'SLIs measure the user', startMs: 125_000 },
      { title: 'Error budgets govern pace', startMs: 420_000 },
    ],
    captionsUrl: 'https://video.example.test/lecture-1-1-1/captions.vtt',
    transcriptUrl: 'https://video.example.test/lecture-1-1-1/transcript.md',
  })
)

const BRIEF_ENTRY: VideoManifestEntry = must(
  parseWith(VideoManifestEntrySchema)({
    kind: 'brief',
    lectureId: LECTURE_ID,
  })
)

function memoryStorage(): StorageLike & { readonly data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function ConnectedVideoHarness({
  lectureId = LECTURE_ID,
  title = 'What an SLO is',
  brief = BRIEF,
  transcript = TRANSCRIPT,
  now,
}: {
  readonly lectureId?: LectureId
  readonly title?: string
  readonly brief?: string
  readonly transcript?: string
  readonly now: number
}) {
  const state = useAppState()
  const dispatch = useAppDispatch()
  const lecture = getLectureState(state, lectureId)
  const manifestEntry = selectVideoManifestEntry(state, lectureId)
  const isExpired = selectLecturePlaybackExpired(lecture.playback, now)

  useLectureVideo({
    lectureId,
    manifestStatus: state.videoManifest.status,
    manifestEntry,
    playback: lecture.playback,
    isExpired,
    dispatch,
  })

  return (
    <VideoPlayer
      title={title}
      brief={brief}
      transcript={transcript}
      manifestStatus={state.videoManifest.status}
      manifestEntry={manifestEntry}
      manifestError={state.videoManifest.status === 'error' ? state.videoManifest.error : null}
      playback={lecture.playback}
      positionSeconds={lecture.positionSeconds}
      isExpired={isExpired}
      onRequestPlayback={() => dispatch({ type: 'lecture_playback_requested', lectureId })}
      onRetryManifest={() => dispatch({ type: 'video_manifest_requested' })}
      onPositionChange={(positionSeconds) =>
        dispatch({ type: 'lecture_video_position_changed', lectureId, positionSeconds })
      }
      onEnded={() =>
        dispatch({ type: 'lecture_video_position_changed', lectureId, positionSeconds: 0 })
      }
    />
  )
}

function renderConnected({
  api,
  storage = memoryStorage(),
  now = 1_700_000_000_000,
  lectureId = LECTURE_ID,
  title = 'What an SLO is',
  brief = BRIEF,
  transcript = TRANSCRIPT,
}: {
  readonly api: ApiClient
  readonly storage?: StorageLike
  readonly now?: number
  readonly lectureId?: LectureId
  readonly title?: string
  readonly brief?: string
  readonly transcript?: string
}) {
  const view = render(
    <ApiProvider client={api}>
      <AppStateProvider storage={storage}>
        <ConnectedVideoHarness
          lectureId={lectureId}
          title={title}
          brief={brief}
          transcript={transcript}
          now={now}
        />
      </AppStateProvider>
    </ApiProvider>
  )
  return {
    ...view,
    storage,
    rerenderAt: (nextNow: number) =>
      view.rerender(
        <ApiProvider client={api}>
          <AppStateProvider storage={storage}>
            <ConnectedVideoHarness
              lectureId={lectureId}
              title={title}
              brief={brief}
              transcript={transcript}
              now={nextNow}
            />
          </AppStateProvider>
        </ApiProvider>
      ),
  }
}

const player = () => screen.getByLabelText<HTMLVideoElement>('Video: What an SLO is')

describe('VideoPlayer with a published video manifest entry', () => {
  it('requests a signed playback URL and renders captions, keyboard chapters, and collapsible transcript', async () => {
    const user = userEvent.setup()
    let clock = 1_700_000_000_000
    const api = createMemoryApiClient({
      videos: [VIDEO_ENTRY],
      now: () => {
        clock += 1_000
        return clock
      },
    })

    const { container } = renderConnected({ api, now: 1_700_000_000_000 })

    await waitFor(() => {
      expect(player()).toBeInTheDocument()
    })

    expect(player()).toHaveAttribute(
      'src',
      expect.stringContaining('https://video.example.test/lecture-1-1-1/playlist.m3u8?expires=')
    )
    expect(player()).toHaveAttribute('controls')

    const track = container.querySelector('track')
    expect(track).toHaveAttribute('kind', 'captions')
    expect(track).toHaveAttribute('src', 'https://video.example.test/lecture-1-1-1/captions.vtt')
    expect(track).toHaveAttribute('srclang', 'en')

    const chapters = within(screen.getByRole('navigation', { name: 'Video chapters' }))
    expect(chapters.getAllByRole('button').map((button) => button.textContent)).toEqual([
      '0:00The hook',
      '2:05SLIs measure the user',
      '7:00Error budgets govern pace',
    ])
    expect(chapters.getByRole('button', { name: /The hook/ })).toHaveAttribute(
      'aria-current',
      'true'
    )

    chapters.getByRole('button', { name: /SLIs measure the user/ }).focus()
    await user.keyboard('{Enter}')
    expect(player().currentTime).toBe(125)
    expect(chapters.getByRole('button', { name: /SLIs measure the user/ })).toHaveAttribute(
      'aria-current',
      'true'
    )

    await user.click(screen.getByText('Transcript'))
    expect(screen.getByText('Transcript').closest('details')).toHaveAttribute('open')
    expect(screen.getByText('user-facing SLIs')).toBeVisible()
    expect(screen.getByRole('link', { name: /Open full transcript/ })).toHaveAttribute(
      'href',
      'https://video.example.test/lecture-1-1-1/transcript.md'
    )

    expect(await axeViolations()).toEqual([])
  })

  it('persists playback position in sra:app:v1 across remounts and resets on end', async () => {
    const storage = memoryStorage()
    const api = createMemoryApiClient({ videos: [VIDEO_ENTRY] })

    const { unmount } = renderConnected({ api, storage })
    await waitFor(() => expect(player()).toBeInTheDocument())

    player().currentTime = 215.6
    fireEvent.timeUpdate(player())

    const savedRaw = storage.data.get(APP_STATE_KEY)
    expect(savedRaw).toBeDefined()
    expect(JSON.parse(savedRaw!)).toMatchObject({
      version: 3,
      lectures: [{ lectureId: LECTURE_ID, positionSeconds: 215 }],
    })
    expect(storage.data.has('sra:progress:v1')).toBe(false)
    expect(storage.data.has('feauxbernetes:v1')).toBe(false)

    unmount()

    const remounted = renderConnected({ api, storage })
    await waitFor(() => expect(player()).toBeInTheDocument())

    fireEvent.loadedMetadata(player())
    expect(player().currentTime).toBe(215)
    expect(screen.getByRole('button', { name: /SLIs measure the user/ })).toHaveAttribute(
      'aria-current',
      'true'
    )

    fireEvent.ended(player())
    expect(JSON.parse(storage.data.get(APP_STATE_KEY)!)).toMatchObject({
      lectures: [{ lectureId: LECTURE_ID, positionSeconds: 0 }],
    })

    remounted.unmount()
  })

  it('refreshes an expired signed URL via ApiClient and preserves playback position', async () => {
    let clock = 1_700_000_000_000
    const baseApi = createMemoryApiClient({
      videos: [VIDEO_ENTRY],
      now: () => {
        clock += 1_000
        return clock
      },
    })
    const signSpy = vi.spyOn(baseApi, 'signPlayback')

    const { rerenderAt } = renderConnected({ api: baseApi, now: 1_700_000_000_000 })
    await waitFor(() => expect(player()).toBeInTheDocument())

    const firstSrc = player().getAttribute('src')
    expect(firstSrc).toBeTruthy()
    expect(signSpy).toHaveBeenCalledTimes(1)

    player().currentTime = 140
    fireEvent.timeUpdate(player())

    clock = 1_700_000_500_000
    rerenderAt(1_700_000_500_000)

    await waitFor(() => {
      expect(signSpy).toHaveBeenCalledTimes(2)
      expect(player().getAttribute('src')).not.toBe(firstSrc)
    })

    fireEvent.loadedMetadata(player())
    expect(player().currentTime).toBe(140)
    expect(await axeViolations()).toEqual([])
  })

  it('refreshes the signed URL when the video element fires an error', async () => {
    const baseApi = createMemoryApiClient({ videos: [VIDEO_ENTRY] })
    const signSpy = vi.spyOn(baseApi, 'signPlayback')

    renderConnected({ api: baseApi })
    await waitFor(() => expect(player()).toBeInTheDocument())
    const initialSrc = player().getAttribute('src')

    fireEvent.error(player())

    await waitFor(() => {
      expect(signSpy).toHaveBeenCalledTimes(2)
      expect(player().getAttribute('src')).not.toBe(initialSrc)
    })
  })
})

describe('VideoPlayer brief fallback and error recovery', () => {
  it('renders the written brief cleanly when the manifest marks a lecture as brief-only', async () => {
    const api = createMemoryApiClient({ videos: [BRIEF_ENTRY] })
    const { container } = renderConnected({ api })

    await waitFor(() => {
      expect(screen.getByText('Written brief')).toBeInTheDocument()
    })
    expect(container.querySelector('video')).not.toBeInTheDocument()
    expect(
      screen.getByText(/An SLO ties reliability targets to what users actually experience/)
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('falls back to the written brief when the video entry is removed from the manifest', async () => {
    const api = createMemoryApiClient({ videos: [] })
    const { container } = renderConnected({ api, lectureId: OTHER_LECTURE_ID })

    await waitFor(() => {
      expect(screen.getByText('Written brief')).toBeInTheDocument()
    })
    expect(container.querySelector('video')).not.toBeInTheDocument()
    expect(screen.getByText(/SLIs measure the user/)).toBeInTheDocument()
  })

  it('shows a placeholder when neither video nor written brief is present', async () => {
    const api = createMemoryApiClient({ videos: [BRIEF_ENTRY] })
    renderConnected({ api, brief: '' })

    await waitFor(() => {
      expect(screen.getByText(/Video coming/)).toBeInTheDocument()
    })
    expect(await axeViolations()).toEqual([])
  })

  it('falls back to the written brief and allows retry when manifest or signing fails', async () => {
    const user = userEvent.setup()
    const baseApi = createMemoryApiClient({ videos: [VIDEO_ENTRY] })
    let failSign = true
    const flakyApi: ApiClient = {
      ...baseApi,
      signPlayback: async (id) =>
        failSign
          ? err({ code: 'server_error', message: 'Playback signer temporarily unavailable' })
          : baseApi.signPlayback(id),
    }

    renderConnected({ api: flakyApi })

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Playback signer temporarily unavailable')
    })
    expect(screen.getByText('Written brief')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    failSign = false
    await user.click(screen.getByRole('button', { name: 'Retry video' }))
    await waitFor(() => {
      expect(player()).toBeInTheDocument()
    })
  })
})
