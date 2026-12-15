import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'

export const runtime = 'nodejs'

/** Records a support request for the signed-in organisation. */
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)

  let body: { subject?: string; body?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const subject = (body.subject ?? '').trim()
  const message = (body.body ?? '').trim()
  if (!subject) return NextResponse.json({ error: 'subject_required' }, { status: 400 })
  if (!message) return NextResponse.json({ error: 'message_required' }, { status: 400 })

  await query(
    `insert into support_requests (organisation_id, user_id, subject, body)
     values ($1, $2, $3, $4)`,
    [membership?.organisation_id ?? null, user.id, subject.slice(0, 160), message.slice(0, 4000)]
  )
  return NextResponse.json({ ok: true })
}
