import { describe, expect, it } from 'vitest'
import { routeSignal, type HeldConnection } from '../src/route'

const held = (over: Partial<HeldConnection> = {}): HeldConnection => ({ attempt: 'a1', initiator: false, everConnected: true, polite: false, live: true, ...over })

describe('routing signals by connection attempt', () => {
  it('delivers signals of the attempt we hold', () => {
    expect(routeSignal(held(), { attempt: 'a1', isOffer: false })).toBe('deliver')
    expect(routeSignal(held(), { attempt: 'a1', isOffer: true })).toBe('deliver') // renegotiation / ICE restart
  })

  it('opens a connection only for an offer', () => {
    expect(routeSignal(undefined, { attempt: 'a2', isOffer: true })).toBe('create')
    expect(routeSignal(undefined, { attempt: 'a2', isOffer: false })).toBe('drop')
    expect(routeSignal(held({ live: false }), { attempt: 'a2', isOffer: true })).toBe('create')
    expect(routeSignal(held({ live: false }), { attempt: 'a2', isOffer: false })).toBe('drop')
  })

  it('never feeds a new attempt into the connection of an old one', () => {
    // The peer reconnected before we noticed the old connection was dead.
    expect(routeSignal(held(), { attempt: 'a2', isOffer: true })).toBe('replace')
    // Late answer/candidates from a connection the peer has since abandoned.
    expect(routeSignal(held(), { attempt: 'a0', isOffer: false })).toBe('drop')
  })

  it('lets exactly one attempt win when both devices start at the same time', () => {
    const mine = { initiator: true, everConnected: false }
    expect(routeSignal(held({ ...mine, polite: false }), { attempt: 'theirs', isOffer: true })).toBe('drop') // impolite keeps its own
    expect(routeSignal(held({ ...mine, polite: true }), { attempt: 'theirs', isOffer: true })).toBe('replace') // polite yields
  })

  it('an established connection always yields to a fresh offer, polite or not', () => {
    for (const polite of [true, false])
      for (const initiator of [true, false]) expect(routeSignal(held({ polite, initiator, everConnected: true }), { attempt: 'new', isOffer: true })).toBe('replace')
  })

  it('keeps working with clients that send no attempt id', () => {
    expect(routeSignal(undefined, { isOffer: false })).toBe('create')
    expect(routeSignal(held(), { isOffer: true })).toBe('deliver')
  })
})
