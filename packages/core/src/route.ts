/**
 * Where does an incoming signal go? Signals are addressed to a peer, but a peer can have had several
 * connection attempts (one side reconnects before the other has noticed the old connection is dead).
 * Every signal carries its attempt id; this decides what to do when it does not match what we hold.
 */
export interface HeldConnection {
  attempt: string
  /** We started this attempt. */
  initiator: boolean
  everConnected: boolean
  polite: boolean
  /** Not closed or failed. */
  live: boolean
}

export type SignalRoute =
  /** Hand it to the connection we hold. */
  | 'deliver'
  /** The other side started over: create a connection for the new attempt, then close ours. */
  | 'replace'
  /** No usable connection: create one for this attempt. */
  | 'create'
  /** Stale, or we are winning a simultaneous start: ignore. */
  | 'drop'

export function routeSignal(have: HeldConnection | undefined, incoming: { attempt?: string; isOffer: boolean }): SignalRoute {
  if (!have || !have.live) {
    // Only an offer can open a connection. A stray answer or candidate belongs to something already gone.
    // (Signals without an attempt id come from older clients: keep the old behaviour for them.)
    return incoming.attempt && !incoming.isOffer ? 'drop' : 'create'
  }
  if (!incoming.attempt || incoming.attempt === have.attempt) return 'deliver'
  if (!incoming.isOffer) return 'drop'
  // An offer for a different attempt. If we are also mid-way through starting one, exactly one must win:
  // the impolite side keeps its own, the polite side yields.
  if (have.initiator && !have.everConnected && !have.polite) return 'drop'
  // Otherwise the peer has abandoned the connection we still hold (it failed on their side first).
  return 'replace'
}
