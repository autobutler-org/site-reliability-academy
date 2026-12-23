import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { findVideo, type Lesson, type VideoManifest } from '../course'
import type { StorageLike } from '../progress/store'
import { VIDEO_POSITIONS_KEY } from '../progress/videoPosition'
import { axeViolations } from '../test/axe'
import { Watch } from './Watch'

const LESSON: Lesson = {
  id: 'inkwell-boxes',
  title: 'Boxes that come back',
  summary: '',
  brief: 'The one thing: a copy that dies **comes back**.',
  do: { kind: 'text', summary: '' },
  check: [],
}

const MANIFEST: VideoManifest = {
  'inkwell-boxes': {
    src: 'https://videos.example/inkwell-boxes.mp4',
    captions: 'https://videos.example/inkwell-boxes.vtt',
    transcript: 'Someone unplugged a server, and **nobody noticed**.',
    duration: 600,
    chapters: [
      { title: 'The hook', start: 0 },
      { title: 'Desired and actual', start: 125 },
      { title: 'Over to you', start: 540 },
    ],
  },
}

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function renderWatch(
  storage: StorageLike = memoryStorage(),
  manifest: VideoManifest = MANIFEST,
  lesson: Lesson = LESSON
) {
  const view = render(
    <Watch lesson={lesson} video={findVideo(manifest, lesson.id)} storage={storage} />
  )
  return { storage, ...view }
}

const player = () => screen.getByLabelText<HTMLVideoElement>('Video: Boxes that come back')

describe('the Watch step with a video', () => {
  it('shows the player with its captions track in place of the brief', async () => {
    const { container } = renderWatch()
    expect(player()).toHaveAttribute('src', 'https://videos.example/inkwell-boxes.mp4')
    expect(player()).toHaveAttribute('controls')
    const track = container.querySelector('track')
    expect(track).toHaveAttribute('kind', 'captions')
    expect(track).toHaveAttribute('src', 'https://videos.example/inkwell-boxes.vtt')
    expect(track).toHaveAttribute('srclang', 'en')
    expect(screen.queryByText(/The one thing/)).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('lists the chapters, and one seeks the video from the keyboard', async () => {
    const user = userEvent.setup()
    renderWatch()
    const chapters = within(screen.getByRole('navigation', { name: 'Video chapters' }))
    expect(chapters.getAllByRole('button').map((button) => button.textContent)).toEqual([
      '0:00The hook',
      '2:05Desired and actual',
      '9:00Over to you',
    ])
    expect(chapters.getByRole('button', { name: /The hook/ })).toHaveAttribute('aria-current')

    chapters.getByRole('button', { name: /Desired and actual/ }).focus()
    await user.keyboard('{Enter}')
    expect(player().currentTime).toBe(125)
    expect(chapters.getByRole('button', { name: /Desired and actual/ })).toHaveAttribute(
      'aria-current',
      'true'
    )
    expect(chapters.getByRole('button', { name: /The hook/ })).not.toHaveAttribute('aria-current')
  })

  it('shows no chapter list for a video without chapters', () => {
    renderWatch(memoryStorage(), {
      'inkwell-boxes': { ...MANIFEST['inkwell-boxes'], chapters: [] },
    })
    expect(player()).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Video chapters' })).not.toBeInTheDocument()
  })

  it('has the transcript on the page', async () => {
    const user = userEvent.setup()
    renderWatch()
    await user.click(screen.getByText('Transcript'))
    expect(screen.getByText('Transcript').closest('details')).toHaveAttribute('open')
    expect(screen.getByText('nobody noticed')).toBeVisible()
  })

  it('restores the position after a remount', () => {
    const { storage, unmount } = renderWatch()
    player().currentTime = 200.7
    fireEvent.timeUpdate(player())
    unmount()

    renderWatch(storage)
    expect(player().currentTime).toBe(0)
    fireEvent.loadedMetadata(player())
    expect(player().currentTime).toBe(200)
    expect(screen.getByRole('button', { name: /Desired and actual/ })).toHaveAttribute(
      'aria-current',
      'true'
    )
  })

  it('restores the position a chapter seek left', () => {
    const { storage, unmount } = renderWatch()
    fireEvent.click(screen.getByRole('button', { name: /Over to you/ }))
    unmount()

    renderWatch(storage)
    fireEvent.loadedMetadata(player())
    expect(player().currentTime).toBe(540)
  })

  it('starts from the top again once the video has ended', () => {
    const { storage, unmount } = renderWatch()
    player().currentTime = 599
    fireEvent.pause(player())
    fireEvent.ended(player())
    unmount()

    renderWatch(storage)
    fireEvent.loadedMetadata(player())
    expect(player().currentTime).toBe(0)
  })

  it('ignores a remembered position past the end of a replaced, shorter video', () => {
    const storage = memoryStorage()
    storage.setItem(
      VIDEO_POSITIONS_KEY,
      JSON.stringify({ version: 1, positions: { 'inkwell-boxes': 500 } })
    )
    renderWatch(storage)
    Object.defineProperty(player(), 'duration', { value: 300 })
    fireEvent.loadedMetadata(player())
    expect(player().currentTime).toBe(0)
  })

  it('keeps one position per lesson', () => {
    const { storage, unmount } = renderWatch()
    player().currentTime = 200
    fireEvent.timeUpdate(player())
    unmount()

    const other: Lesson = { ...LESSON, id: 'inkwell-nines', title: 'Nines' }
    renderWatch(storage, { 'inkwell-nines': MANIFEST['inkwell-boxes'] }, other)
    fireEvent.loadedMetadata(screen.getByLabelText<HTMLVideoElement>('Video: Nines'))
    expect(screen.getByLabelText<HTMLVideoElement>('Video: Nines').currentTime).toBe(0)
  })
})

describe('the Watch step without a video', () => {
  it('shows the written brief, as it does once an entry is removed', () => {
    const { container } = renderWatch(memoryStorage(), {})
    expect(container.querySelector('video')).not.toBeInTheDocument()
    expect(container.querySelector('.brief')).toHaveTextContent(
      'The one thing: a copy that dies comes back.'
    )
  })

  it('says a video is coming when the lesson has no brief either', () => {
    renderWatch(memoryStorage(), {}, { ...LESSON, brief: undefined })
    expect(screen.getByText(/Video coming/)).toBeInTheDocument()
  })
})
