// Which portal channel a notice goes to (work order of 14 December 2026). One rule, used everywhere
// the app writes to the portal:
//   1. the channel the project's owner works with Blueprint on;
//   2. else the channel the server is set to.
// Before this, four of the five places that wrote to the portal were set to Blueprint's channel with
// Mitch, so a notice about Michael's project landed in Mitch's channel.
//
// PURE: no database, no clock, no environment read here except serverChannel(). Relative imports
// and erasable types only.

export type NotifyChannelFacts = {
  /** the channel the project's owner works with Blueprint on, when the portal knows it */
  ownerChannel: string | null
  /** where a notice goes when the owner is not known: the channel the server is set to */
  fallback: string
}

/** the owner's channel first; else the fallback */
export function notifyChannelFor(facts: NotifyChannelFacts): string {
  return facts.ownerChannel || facts.fallback
}

/** the channel the server is set to (INTENT_NOTIFY_CHANNEL), else Blueprint's channel with Michael */
export function serverChannel(): string {
  return process.env.INTENT_NOTIFY_CHANNEL || 'blueprint-michael'
}

export type PortalChannel = { id: string; name: string; channel_type?: string | null }

/**
 * Blueprint's channel with one person. Blueprint has one channel per person it works with, named for
 * that person (blueprint-michael, blueprint-mitch). The portal's own membership lists do not tell
 * people apart — the same people sit in both — so the name is the match: a full first name, or the
 * start of one that is at least four letters (Mitchell → mitch).
 */
export function blueprintChannelNamed(fullName: string | null | undefined, channels: PortalChannel[]): string | null {
  const first = String(fullName || '').trim().split(/\s+/)[0]?.toLowerCase() || ''
  if (!first) return null
  const named = channels.filter((c) => (c.channel_type || 'dm') === 'dm' && typeof c.name === 'string')
  const hit = named.find((c) => c.name === first) || named.find((c) => c.name.length >= 4 && first.startsWith(c.name))
  return hit ? hit.id : null
}
