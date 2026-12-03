/**
 * Which public network is this device on? The signaling server groups devices by the address it sees, but on a
 * dual-stack Wi-Fi one device may reach it over IPv6 and another over IPv4 (or through iCloud Private Relay),
 * and then devices in the same room never see each other. A STUN query tells the device its own public IPv4,
 * which is the same for every device behind one router, and the server can group by that instead.
 */

/** True for an IPv4 address that can be a router's public address (not private, loopback, CGNAT, link-local, multicast…). */
export function isPublicIPv4(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 100 && b >= 64 && b <= 127) return false // carrier-grade NAT
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  if (a === 192 && b === 0) return false
  if (a === 198 && (b === 18 || b === 19)) return false
  return true
}

/** This device's public IPv4 as a STUN server sees it, or undefined (no WebRTC, UDP blocked, IPv6 only, timeout). */
export async function publicIPv4(iceServers: RTCIceServer[], timeoutMs = 1500): Promise<string | undefined> {
  if (typeof RTCPeerConnection === 'undefined') return undefined
  const urls = iceServers.flatMap((s) => [s.urls].flat()).filter((u): u is string => typeof u === 'string' && /^stun:/.test(u))
  if (!urls.length) return undefined
  let pc: RTCPeerConnection
  try {
    pc = new RTCPeerConnection({ iceServers: [{ urls }] })
  } catch {
    return undefined
  }
  return new Promise((resolve) => {
    let settled = false
    const done = (ip?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        pc.close()
      } catch {
        /* already closed */
      }
      resolve(ip)
    }
    const timer = setTimeout(() => done(undefined), timeoutMs)
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate) return done(undefined)
      const m = /\s((?:\d{1,3}\.){3}\d{1,3})\s\d+\s+typ\s+srflx/.exec(candidate.candidate)
      if (m && isPublicIPv4(m[1]!)) done(m[1])
    }
    pc.createDataChannel('probe')
    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer))
      .catch(() => done(undefined))
  })
}
