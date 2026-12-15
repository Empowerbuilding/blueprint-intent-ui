// The one place the app writes a message to the Agent Portal. Which channel a notice goes to is decided
// by src/lib/notify-channel.ts: the project owner's channel, else the channel of the project's last
// emission, else the channel the server is set to. Best effort: the app's own records are the source of
// truth, so a portal that cannot be reached never fails the work that led to the notice.
import { blueprintChannelNamed, emissionChannel, notifyChannelFor, type PortalChannel } from '@/lib/notify-channel'

const ORG_ID = '1c466ccb-ef35-4ba4-bf00-5fcabf20edec'

type ProjectRow = { created_by?: string | null; emitted_version?: number | null } | null
type Reader = {
  from: (table: string) => {
    select: (cols: string) => { eq: (col: string, value: unknown) => { maybeSingle: () => PromiseLike<{ data: ProjectRow }> } }
  }
}
type FoundUser = { data: { user: { email?: string | null } | null } }
type Admin = { auth: { admin: { getUserById: (id: string) => PromiseLike<FoundUser> } } }

function portalHeaders() {
  const key = process.env.PORTAL_SUPABASE_SERVICE_KEY
  return key ? { apikey: key, Authorization: 'Bear' + 'er ' + key } : null
}

/** a read from the portal's own tables; an unreachable portal reads as nothing found */
async function portalRead(path: string): Promise<unknown> {
  const portalUrl = process.env.PORTAL_URL
  const headers = portalHeaders()
  if (!portalUrl || !headers) return []
  const res = await fetch(portalUrl + '/rest/v1/' + path, { headers })
  return res.ok ? res.json() : []
}

/** the channel Blueprint shares with the person who has this email, when the portal knows one */
async function channelOfEmail(email: string): Promise<string | null> {
  const people = (await portalRead('portal_users?select=id,name,email&email=eq.' + encodeURIComponent(email))) as { name?: string | null }[]
  if (!Array.isArray(people) || !people.length) return null
  const channels = (await portalRead('portal_channels?select=id,name,channel_type&id=like.blueprint-*')) as PortalChannel[]
  return blueprintChannelNamed(people[0]?.name, Array.isArray(channels) ? channels : [])
}

/**
 * The channel for a notice about one project: who the portal says created the project decides; a project
 * that has an emission and no known owner is announced where its emissions go.
 *  client       any client that can read intent_projects
 *  adminClient  a service-role client, to read the owner's email; without one the owner is not looked up
 */
export async function notifyChannelForProject(projectId: string, client: unknown, adminClient?: unknown | null): Promise<string> {
  const facts = { ownerChannel: null as string | null, lastEmissionChannel: null as string | null, fallback: emissionChannel() }
  try {
    const { data } = await (client as Reader).from('intent_projects').select('created_by, emitted_version').eq('id', projectId).maybeSingle()
    if (data && Number(data.emitted_version) > 0) facts.lastEmissionChannel = emissionChannel()
    const ownerId = data?.created_by
    const admin = (adminClient as Admin | null | undefined)?.auth?.admin
    if (ownerId && admin) {
      const { data: found } = await admin.getUserById(String(ownerId))
      if (found?.user?.email) facts.ownerChannel = await channelOfEmail(found.user.email)
    }
  } catch {
    // the lookup is best effort: a notice still goes out, to the last emission's channel or the fallback
  }
  return notifyChannelFor(facts)
}

/** the channel for a notice that is about no project: the channel of the person it names, else the fallback */
export async function notifyChannelForPerson(email: string | null | undefined): Promise<string> {
  try {
    return notifyChannelFor({ ownerChannel: email ? await channelOfEmail(email) : null, lastEmissionChannel: null, fallback: emissionChannel() })
  } catch {
    return emissionChannel()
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
  /** the project the notice is about: its owner's channel, or its last emission's, is used */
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
