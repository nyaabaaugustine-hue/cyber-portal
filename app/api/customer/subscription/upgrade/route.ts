import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { initializeTransaction } from '@/lib/paystack'
import { randomToken } from '@/lib/crypto'
import { resolveCharge, type BillingInterval } from '@/lib/billing'
import { formatMinorAmount, notify } from '@/lib/notifications'

export const runtime = 'nodejs'

const REASON_STATUS: Record<string, number> = {
  plan_not_found: 404,
  contact_sales: 400,
  coupon_missing: 400,
  coupon_not_found: 400,
  coupon_not_started: 400,
  coupon_expired: 400,
  coupon_not_applicable: 400,
  coupon_exhausted: 400,
  coupon_already_used: 400
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership || membership.role !== 'owner') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: { planCode?: string; interval?: BillingInterval; couponCode?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  const charge = await resolveCharge({
    planCode: body.planCode ?? '',
    interval: body.interval,
    couponCode: body.couponCode ?? null,
    organisationId: membership.organisation_id
  })
  if (!charge.ok) {
    return NextResponse.json({ error: charge.reason }, { status: REASON_STATUS[charge.reason] ?? 400 })
  }

  const reference = `cyb-${Date.now()}-${randomToken(6).toLowerCase()}`
  const subRes = await query<{ id: string }>(
    `insert into subscriptions
       (organisation_id, plan_id, status, provider_reference, billing_interval, amount_minor, discount_minor, coupon_id)
     values ($1, $2, 'pending', $3, $4, $5, $6, $7) returning id`,
    [
      membership.organisation_id,
      charge.plan.id,
      reference,
      charge.interval,
      charge.amountMinor,
      charge.discountMinor,
      charge.couponId
    ]
  )
  await query(
    `insert into payments (organisation_id, subscription_id, plan_id, provider_reference, amount_minor, currency, status)
     values ($1, $2, $3, $4, $5, $6, 'pending')`,
    [membership.organisation_id, subRes[0].id, charge.plan.id, reference, charge.amountMinor, charge.currency]
  )

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin
  try {
    const checkout = await initializeTransaction({
      email: user.email,
      amountMinor: charge.amountMinor,
      currency: charge.currency,
      reference,
      callbackUrl: `${baseUrl}/account/billing?reference=${encodeURIComponent(reference)}`,
      metadata: {
        organisationId: membership.organisation_id,
        planCode: charge.plan.code,
        interval: charge.interval,
        couponCode: charge.couponCode
      }
    })
    return NextResponse.json({
      authorizationUrl: checkout.authorizationUrl,
      reference,
      amountMinor: charge.amountMinor,
      discountMinor: charge.discountMinor
    })
  } catch (error) {
    await query("update payments set status = 'failed', updated_at = now() where provider_reference = $1", [reference])
    await notify({
      event: 'payment_failed',
      organisationId: membership.organisation_id,
      to: user.email,
      variables: {
        amount: formatMinorAmount(charge.amountMinor),
        currency: charge.currency,
        reference
      }
    })
    console.error('subscription upgrade checkout failed', error)
    return NextResponse.json({ error: 'checkout_unavailable' }, { status: 502 })
  }
}
