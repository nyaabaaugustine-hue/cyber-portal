import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { verifyWebhookSignature } from '@/lib/paystack'
import { activatePaymentByReference } from '@/lib/payments'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const rawBody = await request.text()
  const signature = request.headers.get('x-paystack-signature')
  if (!verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 401 })
  }
  let event: { event?: string; data?: { reference?: string; id?: number | string; status?: string } }
  try {
    event = JSON.parse(rawBody) as typeof event
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const eventType = event.event ?? ''
  const reference = event.data?.reference ?? ''
  const eventKey = `${eventType}:${event.data?.id ?? reference}`
  const inserted = await query<{ id: string }>(
    `insert into payment_events (event_key, event_type) values ($1, $2)
     on conflict (event_key) do nothing returning id`,
    [eventKey, eventType]
  )
  if (!inserted[0]) return NextResponse.json({ ok: true, duplicate: true })

  try {
    if (eventType === 'charge.success' && reference) {
      const result = await activatePaymentByReference(reference)
      if (!result.ok) console.warn('paystack webhook activation skipped', reference, result.reason)
    }
  } catch (error) {
    // Allow Paystack to retry on server errors.
    await query('delete from payment_events where event_key = $1', [eventKey])
    console.error('paystack webhook failed', error)
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
