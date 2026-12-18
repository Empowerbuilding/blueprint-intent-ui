// The one place the app writes a message to the Agent Portal. Which channel a notice goes to is decided
// by src/lib/notify-channel.ts: the project owner's channel, else the channel the server is set to.
// Best effort: the app's own records are the source of
// truth, so a portal that cannot be reached never fails the work that led to the notice.
// The owner's channel is read by src/lib/owner-channel.ts (17 December 2026): the channel stored on the
// project first; the look-up in the portal's list of users only as a fall-back, which that file reports.
import { serverChannel, notifyChannelFor } from '@/lib/notify-channel'
import { channelOfEmail, ownerChannelOfProject } from '@/lib/owner-channel'

const ORG_ID = '1c466ccb-ef35-4ba4-bf00-5fcabf20edec'

function portalHeaders() {
  const key = process.env.PORTAL_SUPABASE_SERVICE_KEY
  return key ? { apikey: key, Authorization: 'Bear' + 'er ' + key } : null
}

/**
 * The channel for a notice about one project: the owner's channel stored on the project; when none is
 * stored, the one looked up from who created it (reported by src/lib/owner-channel.ts); else the channel
 * the server is set to.
 *  client       any client that can read intent_projects
 *  adminClient  a service-role client, to read the creator's email for the look-up; without one only the
 *               stored channel is read
 */
export async function notifyChannelForProject(projectId: string, client: unknown, adminClient?: unknown | null): Promise<string> {
  const facts = { ownerChannel: null as string | null, fallback: serverChannel() }
  try {
    facts.ownerChannel = (await ownerChannelOfProject(projectId, client, adminClient)).channel
  } catch {
    // best effort: a notice still goes out, to the channel the server is set to
  }
  return notifyChannelFor(facts)
}

/** the channel for a notice that is about no project: the channel of the person it names, else the fallback */
export async function notifyChannelForPerson(email: string | null | undefined): Promise<string> {
  try {
    return notifyChannelFor({ ownerChannel: email ? await channelOfEmail(email) : null, fallback: serverChannel() })
  } catch {
    return serverChannel()
  }
}

/** Writes one message to a portal channel. Returns true when the portal accepted it. */
export async function postNotice(channel: string, content: string): Promise<boolean> {
  const portalUrl = process.env.PORTAL_URL
  const headers = portalHeaders()
  if (!portalUrl || !headers) return false
  try {
    const res = await fetch(portalUrl + '/rest/v1/portal_messages', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ channel_id: channel, org_id: ORG_ID, sender_type: 'user', sender_name: 'WorkOrderUI', content, processed: false }),
    })
    return res.ok
  } catch {
    return false
  }
}

export type NoticeOptions = {
  /** the project the notice is about: its owner's channel, else the channel the server is set to, is used */
  projectId?: string | null
  /** a client that can read intent_projects; needed with projectId */
  client?: unknown
  /** a service-role client, to look up the project owner; optional */
  adminClient?: unknown | null
  /** for a notice about no project: the person it follows */
  email?: string | null
}

/** Wake Blueprint where the notice belongs. Returns true when the message was accepted. */
export async function notifyBlueprint(text: string, opts: NoticeOptions = {}): Promise<boolean> {
  const channel = opts.projectId && opts.client ? await notifyChannelForProject(opts.projectId, opts.client, opts.adminClient) : await notifyChannelForPerson(opts.email)
  return postNotice(channel, text)
}
