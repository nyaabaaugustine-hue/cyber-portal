import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { activatePaymentByReference } from '@/lib/payments'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })
  let body: { reference?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const reference = body.reference ?? ''
  const rows = await query<{ id: string }>(
    'select id from payments where provider_reference = $1 and organisation_id = $2 limit 1',
    [reference, membership.organisation_id]
  )
  if (!rows[0]) return NextResponse.json({ error: 'payment_not_found' }, { status: 404 })
  try {
    const result = await activatePaymentByReference(reference)
    return NextResponse.json(result)
  } catch (error) {
    console.error('payment verify failed', error)
    return NextResponse.json({ error: 'verification_failed' }, { status: 502 })
  }
}
