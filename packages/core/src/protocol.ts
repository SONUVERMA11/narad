/**
 * Narad wire protocol — shared by clients and the signaling server (Akash).
 * The signaling server never sees content: only presence and SDP/ICE blobs.
 */

export type DeviceType = 'desktop' | 'mobile' | 'tablet'

export interface DeviceInfo {
  os: string
  browser: string
  type: DeviceType
}

export interface PeerInfo {
  /** Session-unique id: `${deviceId}:${tabSuffix}` */
  id: string
  /** Stable per-browser identity (hash of identity public key) */
  deviceId: string
  name: string
  device: DeviceInfo
}

// ---- Signaling (WebSocket, one socket per room) ----

export type ClientSignalMsg =
  | { t: 'join'; peer: PeerInfo; license?: string }
  | { t: 'signal'; to: string; data: SignalData }
  | { t: 'ping' }
  /** This tab went to the background (or came back). If its socket then goes quiet or breaks, peers are told it is away, not gone. */
  | { t: 'presence'; away: boolean }

export type ServerSignalMsg =
  | { t: 'joined'; room: string; kind: RoomKind; you: string; peers: PeerInfo[] }
  | { t: 'peer-joined'; peer: PeerInfo }
  /** `away`: it went quiet or its connection broke (a phone app minimised, a frozen tab), so it is likely to be back. */
  | { t: 'peer-left'; id: string; away?: boolean }
  | { t: 'signal'; from: string; data: SignalData }
  | { t: 'pong' }
  | { t: 'error'; message: string }

export type RoomKind = 'sabha' | 'code'

/** `a` is the connection-attempt id: both ends stamp every signal with it, so signals of a new attempt never reach a stale connection. */
export type SignalData =
  | { kind: 'description'; description: { type: string; sdp?: string }; a?: string }
  | { kind: 'candidate'; candidate: RTCIceCandidateInit | null; a?: string }
  /** Several ICE candidates gathered within a few milliseconds, sent as one message (null = end of candidates). */
  | { kind: 'candidates'; candidates: (RTCIceCandidateInit | null)[]; a?: string }

// ---- DataChannel control messages (encrypted after `hello`) ----

export interface FileMeta {
  index: number
  name: string
  size: number
  type: string
  lastModified?: number
  /** Relative path inside a sent folder, e.g. "photos/2026/a.jpg". Absent for loose files. */
  path?: string
  /** 'text': not a real file but text sent as one, so a live or view-once share can wipe it like any file. */
  kind?: 'text'
}

/**
 * How the receiver may keep what it gets.
 *  - download: an ordinary transfer, saved like any file (the default when absent).
 *  - live: viewable while the sender keeps sharing; held in memory only and wiped when the sender stops (`revoke`)
 *    or is gone. `allowDownload` lets the receiver also save it.
 *  - once: opens one time; wiped when the viewer closes, and the sender is told (`viewed`).
 * A browser cannot stop screenshots or screen recording: these modes keep files off the disk and out of reach
 * afterwards, they do not make copying impossible.
 */
export type ShareMode = 'download' | 'live' | 'once'
export interface ShareOpts {
  mode: ShareMode
  allowDownload?: boolean
}

export type ControlMsg =
  | { t: 'hello'; pub: string; name: string; deviceId: string } // plaintext; repeated until the peer answers with an encrypted frame
  /** First encrypted frame after key agreement: proves to the peer that its hello arrived. Handled inside the connection. */
  | { t: 'ready' }
  | { t: 'text'; id: string; body: string; ts: number }
  /** Receiver → sender: this chat message arrived (sent once per message, also for a repeat). */
  | { t: 'text-ack'; id: string }
  | { t: 'clip'; body: string; ts: number }
  | { t: 'offer-files'; id: string; seq: number; files: FileMeta[]; opts?: ShareOpts }
  /** Sender → receiver: the live share is over; delete what you hold of this transfer. */
  | { t: 'revoke'; id: string }
  /** Receiver → sender: a view-once item was opened and is now deleted. */
  | { t: 'viewed'; id: string; index: number }
  | { t: 'accept'; id: string; /** receiver will send `ack`s: the sender may window on them */ flow?: 1 }
  | { t: 'reject'; id: string }
  | { t: 'file-start'; id: string; index: number }
  | { t: 'file-end'; id: string; index: number }
  | { t: 'done'; id: string }
  /** Receiver → sender: every byte is in the sink and all files are closed. Only then does the sender show "done". */
  | { t: 'received'; id: string }
  | { t: 'cancel'; id: string; reason?: string }
  /** Receiver → sender flow control: `bytes` more have been written to the sink since the last ack (for channel epoch `seq`). */
  | { t: 'ack'; id: string; seq: number; bytes: number }
  // ---- resume after a dropped connection ----
  | { t: 'resume-offer'; id: string }
  | { t: 'resume-request'; id: string; fromFile: number; fromOffset: number; flow?: 1 }
  | { t: 'resume-reject'; id: string }
  // ---- share-by-code: the receiver asks to keep the sender as a contact (both sides already ran SPAKE2 on the code) ----
  | { t: 'contact-add' }
  | { t: 'resume-ack'; id: string; seq: number; fromFile: number; fromOffset: number }
  // ---- pairing (SPAKE2) ----
  | { t: 'pake'; role: 'A' | 'B'; msg: string }
  | { t: 'pake-confirm'; mac: string }
  | { t: 'pair-info'; deviceId: string; name: string; identityPub: string }
  | { t: 'pair-fail'; reason: string }

/** Frame type byte (first byte of every DataChannel message). */
export const FRAME = {
  PLAIN_JSON: 0x00,
  ENC_JSON: 0x01,
  ENC_CHUNK: 0x02,
} as const

/** Chunk plaintext header: u16 seq | u16 fileIndex | u32 chunkIndex */
export const CHUNK_HEADER = 8
/** Keep ciphertext comfortably under the 64 KiB cross-browser SCTP message limit. */
export const CHUNK_DATA = 65536 - 128
export const PROTOCOL_VERSION = 1
