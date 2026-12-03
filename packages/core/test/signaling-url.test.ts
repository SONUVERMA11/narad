import { describe, expect, it } from 'vitest'
import { iceUrlFromSignaling, resolveSignalingUrl } from '../src/narad'

describe('signaling address', () => {
  it('leaves a full ws/wss URL exactly as written', () => {
    expect(resolveSignalingUrl('wss://signaling.example.com/ws', 'https://app.example.com/')).toBe('wss://signaling.example.com/ws')
    expect(resolveSignalingUrl('ws://127.0.0.1:8796/ws')).toBe('ws://127.0.0.1:8796/ws')
  })

  it('resolves a relative address against the page, with ws for http and wss for https', () => {
    // the one-origin bundle is built with VITE_SIGNALING_URL=/ws and then works on any host
    expect(resolveSignalingUrl('/ws', 'https://example.com/app/')).toBe('wss://example.com/ws')
    expect(resolveSignalingUrl('/ws', 'https://narad.someone.workers.dev/app/?room=x#code=1')).toBe('wss://narad.someone.workers.dev/ws')
    expect(resolveSignalingUrl('/ws', 'http://localhost:8794/app/')).toBe('ws://localhost:8794/ws')
    expect(resolveSignalingUrl('/ws', 'http://192.168.1.20:8794/app/')).toBe('ws://192.168.1.20:8794/ws')
    expect(resolveSignalingUrl('../ws', 'https://example.com/app/')).toBe('wss://example.com/ws')
  })

  it('refuses a relative address when there is no page to resolve it against', () => {
    expect(() => resolveSignalingUrl('/ws', undefined)).toThrow()
  })

  it('derives the /ice endpoint from either form', () => {
    expect(iceUrlFromSignaling('wss://signaling.example.com/ws')).toBe('https://signaling.example.com/ice')
    expect(iceUrlFromSignaling('ws://localhost:8794/ws?room=abc')).toBe('http://localhost:8794/ice')
    expect(iceUrlFromSignaling('/ws', 'https://example.com/app/')).toBe('https://example.com/ice')
    expect(iceUrlFromSignaling('/ws', 'http://127.0.0.1:8797/app/')).toBe('http://127.0.0.1:8797/ice')
  })
})
