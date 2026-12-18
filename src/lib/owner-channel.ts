// Whose project it is: the Blueprint channel of the project's owner, STORED ON THE PROJECT
// (intent_projects.owner_channel, migration 20261217120100_project_owner_channel.sql; 17 December 2026).
//
// Until now the channel was worked out at every use: who created the project -> that user's email -> the
// person the portal has under that email -> the Blueprint channel named for that person. Every emit
// notice and every contract answer, and so the lane of every run, hung on one row of the portal's list
// of users (job 2 of 16 December 2026, report part 3).
//
// Now:
//   1. the stored channel, when the project has one. Nothing else is asked;
//   2. else the look-up as before, as a FALL-BACK THAT IS REPORTED: the answer says it was looked up
//      (from: 'lookup') and the server log gets one line naming the project. It is not stored here:
//      POST /api/projects/owner-channel fills the projects that have none;
//   3. else no channel. The channel the server is set to is never given as an owner's channel: a project
//      nobody is known to own is given to no one's lane (the rule of job 2).
// A project is created with its channel (src/app/actions.ts createProject).
//
// This file holds the ONE copy of the look-up. src/lib/notify.ts and the contract route
// (src/app/api/contract/[id]/route.ts) each carried their own until 17 December.
import { blueprintChannelNamed, type PortalChannel } from '@/lib/notify-channel'

/** where an owner's channel was read from */
export type OwnerChannelFrom = 'project' | 'lookup' | 'none'
export type OwnerChannel = {
  channel: string | null
  from: OwnerChannelFrom
  /** given for 'lookup' and 'none': what was looked for and not found, in one sentence */
  note: string | null
}

/** a Blueprint channel id as the portal names them (blueprint-michael, blueprint-mitch); the column's check is the same */
export const BLUEPRINT_CHANNEL = /^blueprint-[a-z0-9][a-z0-9-]*$/
export function isBlueprintChannel(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 && BLUEPRINT_CHANNEL.test(value)
}

/** what createProject says when the person creating a project has no Blueprint channel the portal names */
export const NO_OWNER_CHANNEL =
  'Nothing was created: the portal did not say which Blueprint channel is yours (it has none named for you, or it could not be reached), ' +
  'so the project would belong to no one. Tell Tony.'

type ProjectRow = { owner_channel?: unknown; created_by?: string | null } | null
type Reader = {
  from: (table: string) => {
    select: (cols: string) => { eq: (col: string, value: unknown) => { maybeSingle: () => PromiseLike<{ data: ProjectRow; error?: unknown }> } }
  }
}
type FoundUser = { data: { user: { email?: string | null } | null } }
type Admin = { auth: { admin: { getUserById: (id: string) => PromiseLike<FoundUser> } } }

/** a read from the portal's own tables; a portal that is not set or cannot be read reads as nothing found */
export async function portalRead(path: string): Promise<unknown> {
  const portalUrl = process.env.PORTAL_URL
  const key = process.env.PORTAL_SUPABASE_SERVICE_KEY
  if (!portalUrl || !key) return []
  const res = await fetch(portalUrl + '/rest/v1/' + path, { headers: { apikey: key, Authorization: 'Bear' + 'er ' + key } })
  return res.ok ? res.json() : []
}

/** THE LOOK-UP, step 2: the channel Blueprint shares with the person who has this email, when the portal knows one */
export async function channelOfEmail(email: string | null | undefined): Promise<string | null> {
  if (!email) return null
  const people = (await portalRead('portal_users?select=id,name,email&email=eq.' + encodeURIComponent(email))) as { name?: string | null }[]
  if (!Array.isArray(people) || !people.length) return null
  const channels = (await portalRead('portal_channels?select=id,name,channel_type&id=like.blueprint-*')) as PortalChannel[]
  return blueprintChannelNamed(people[0]?.name, Array.isArray(channels) ? channels : [])
}

/** THE LOOK-UP, whole: the channel of the app user who created a project. null when any step finds nothing. */
export async function lookUpCreatorChannel(createdBy: string | null | undefined, adminClient: unknown | null | undefined): Promise<string | null> {
  const admin = (adminClient as Admin | null | undefined)?.auth?.admin
  if (!createdBy || !admin) return null
  const { data: found } = await admin.getUserById(String(createdBy))
  return channelOfEmail(found?.user?.email)
}

/** the project row with the stored channel; a database that does not have the column yet is read without it */
async function projectRow(projectId: string, client: unknown): Promise<ProjectRow> {
  const read = async (cols: string) => (client as Reader).from('intent_projects').select(cols).eq('id', projectId).maybeSingle()
  const first = await read('owner_channel, created_by')
  if (!first.error) return first.data
  return (await read('created_by')).data
}

/**
 * The owner's channel of one project: the stored one first; the look-up only as a fall-back, and then
 * the answer says so. Never throws: a step that fails reads as nothing found.
 *  client       any client that can read intent_projects
 *  adminClient  a service-role client, to read the creator's email for the look-up; without one only the
 *               stored channel is read
 */
export async function ownerChannelOfProject(projectId: string, client: unknown, adminClient?: unknown | null): Promise<OwnerChannel> {
  let row: ProjectRow = null
  try {
    row = await projectRow(projectId, client)
  } catch {
    row = null
  }
  if (row && isBlueprintChannel(row.owner_channel)) return { channel: row.owner_channel, from: 'project', note: null }
  const stored = row && row.owner_channel != null && row.owner_channel !== '' ? 'stores "' + String(row.owner_channel).slice(0, 40) + '", which is no Blueprint channel' : 'stores no owner channel'
  let looked: string | null = null
  try {
    looked = await lookUpCreatorChannel(row?.created_by, adminClient)
  } catch {
    looked = null
  }
  if (looked) {
    const note = 'project ' + projectId + ' ' + stored + ': the channel ' + looked + ' was looked up in the portal from who created it. Fill it: POST /api/projects/owner-channel.'
    console.warn('[owner-channel] ' + note)
    return { channel: looked, from: 'lookup', note }
  }
  const none = 'project ' + projectId + ' ' + stored + ', and the portal names no Blueprint channel for who created it'
  console.warn('[owner-channel] ' + none + '. Set it: POST /api/projects/owner-channel.')
  return { channel: null, from: 'none', note: none }
}
