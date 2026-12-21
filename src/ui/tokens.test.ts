import { describe, expect, it } from 'vitest'

import css from '../index.css?raw'

type Tokens = Readonly<Record<string, string>>

function block(selector: string): Tokens {
  const start = css.indexOf(`${selector} {`)
  expect(start, `no "${selector}" block in src/index.css`).toBeGreaterThanOrEqual(0)
  const body = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()])
  )
}

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(foreground: string, background: string): number {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

const LIGHT = block(':root')
const DARK = block(":root[data-theme='dark']")
const DARK_AUTO = block(":root[data-theme='auto']")

const BACKGROUNDS = ['--paper', '--surface', '--chrome']
const TEXT = ['--text', '--text-muted', '--accent', '--danger-text', '--success-text']
const NON_TEXT = ['--border-control', '--focus']

describe.each([
  ['light', LIGHT],
  ['dark', { ...LIGHT, ...DARK }],
])('the %s theme', (_, tokens) => {
  it.each(TEXT.flatMap((text) => BACKGROUNDS.map((background) => [text, background])))(
    'has text contrast (4.5:1) for %s on %s',
    (text, background) => {
      expect(contrast(tokens[text], tokens[background])).toBeGreaterThanOrEqual(4.5)
    }
  )

  it.each(NON_TEXT.flatMap((edge) => BACKGROUNDS.map((background) => [edge, background])))(
    'has non-text contrast (3:1) for %s on %s',
    (edge, background) => {
      expect(contrast(tokens[edge], tokens[background])).toBeGreaterThanOrEqual(3)
    }
  )

  it('has text contrast for a primary button', () => {
    expect(contrast(tokens['--accent-text'], tokens['--accent'])).toBeGreaterThanOrEqual(4.5)
  })
})

describe('the dark theme', () => {
  it('holds the same values whether a page asks for it or follows the operating system', () => {
    expect(DARK_AUTO).toEqual(DARK)
  })

  it('overrides every color the light theme defines', () => {
    const colors = Object.keys(LIGHT).filter((name) => /^(#|rgb)/.test(LIGHT[name]))

    expect(Object.keys(DARK)).toEqual(expect.arrayContaining(colors))
  })
})
