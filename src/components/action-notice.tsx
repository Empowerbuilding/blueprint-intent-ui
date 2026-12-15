import { cookies } from 'next/headers'
import { ACTION_ERROR_COOKIE } from '@/app/action-failure'
import { ActionNoticeBanner } from '@/components/action-notice-banner'

// The failure of a server action, shown once on the page the person is on (src/app/action-failure.ts).
// This reads the reason from the cookie and hands it to the banner, which clears the cookie as soon as
// it has shown it, so a refresh does not show it again.

type Failure = { what?: string; reason?: string }

export async function ActionNotice() {
  let failure: Failure | null = null
  try {
    const raw = (await cookies()).get(ACTION_ERROR_COOKIE)?.value
    if (raw) failure = JSON.parse(raw) as Failure
  } catch {
    failure = null
  }
  if (!failure || typeof failure !== 'object') return null
  const what = typeof failure.what === 'string' && failure.what ? failure.what : 'That change'
  const reason = typeof failure.reason === 'string' && failure.reason ? failure.reason : 'the database gave no reason'
  // Each failure gets a banner of its own (the key): one that was dismissed does not hide the next.
  return <ActionNoticeBanner key={crypto.randomUUID()} cookie={ACTION_ERROR_COOKIE} what={what} reason={reason} />
}
