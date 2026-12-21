import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Vitest runs without globals, so Testing Library can't register its own cleanup.
afterEach(() => {
  cleanup()
})

// jsdom doesn't scroll.
Element.prototype.scrollIntoView ??= () => {}

// jsdom has no modal dialogs: it parses <dialog> and reflects `open`, and nothing more.
HTMLDialogElement.prototype.showModal ??= function showModal() {
  // eslint-disable-next-line no-restricted-syntax -- a DOM method stub receives its element as `this`
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close ??= function close() {
  // eslint-disable-next-line no-restricted-syntax -- a DOM method stub receives its element as `this`
  this.removeAttribute('open')
  // eslint-disable-next-line no-restricted-syntax -- a DOM method stub receives its element as `this`
  this.dispatchEvent(new Event('close'))
}
