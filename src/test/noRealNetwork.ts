import { refuse } from './realWorld'

globalThis.fetch = refuse('the real network (fetch)')

if (typeof XMLHttpRequest === 'function') {
  globalThis.XMLHttpRequest = new Proxy(XMLHttpRequest, {
    construct: refuse('the real network (XMLHttpRequest)'),
  })
}

if (typeof WebSocket === 'function') {
  globalThis.WebSocket = new Proxy(WebSocket, {
    construct: refuse('the real network (WebSocket)'),
  })
}
