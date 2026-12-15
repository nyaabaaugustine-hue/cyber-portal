import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { getPlanPricing } from '@/lib/billing'
import { startTrial } from '@/lib/lifecycle'
import { issueOrRefreshLicence } from '@/lib/licences'

export const runtime = 'nodejs'

const REASON_STATUS: Record<string, number> = {
  plan_not_found: 404,
  organisation_not_found: 404,
  trials_disabled: 400,
  trial_already_used: 409,
  subscription_exists: 409
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership || membership.role !== 'owner') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: { planCode?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const planCode = body.planCode ?? ''

  const plan = await getPlanPricing(planCode)
  if (!plan || !plan.active) return NextResponse.json({ error: 'plan_not_found' }, { status: 404 })
  if (plan.monthlyPriceMinor <= 0) return NextResponse.json({ error: 'contact_sales' }, { status: 400 })

  const client = await db().connect()
  try {
    await client.query('begin')
    const started = await startTrial(client, {
      organisationId: membership.organisation_id,
      planCode,
      actorId: user.id
    })
    if (!started.ok) {
      await client.query('rollback')
      return NextResponse.json({ error: started.reason }, { status: REASON_STATUS[started.reason] ?? 400 })
    }
    await issueOrRefreshLicence(client, {
      organisationId: membership.organisation_id,
      subscriptionId: started.subscriptionId,
      expiresAt: started.trialEndsAt,
      maxInstallations: plan.maxInstallations
    })
    await client.query('commit')
    return NextResponse.json({
      ok: true,
      subscriptionId: started.subscriptionId,
      trialEndsAt: started.trialEndsAt
    })
  } catch (error) {
    try {
      await client.query('rollback')
    } catch {
      // no open transaction
    }
    console.error('start trial failed', error)
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  } finally {
    client.release()
  }
}
