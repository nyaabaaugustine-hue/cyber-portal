import { NextResponse } from 'next/server'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { getPlanEntitlements, checkCapability, type UsageType } from '@/lib/entitlements'
import {
  getUsageOverview,
  getUsageBreakdown,
  getCostBreakdown,
  type UsageDimension,
  type UsagePeriod
} from '@/lib/usage'

export const runtime = 'nodejs'

const DIMENSIONS: UsageDimension[] = ['employee', 'model', 'provider', 'type', 'workspace', 'day']
const QUOTA_TYPES: UsageType[] = ['ai_workforce', 'workspaces', 'team_members', 'channels']

/** Converts a `YYYY-MM` query param into a half-open period. */
function periodFromMonth(month: string | null): Partial<UsagePeriod> | undefined {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return undefined
  const [year, monthIndex] = month.split('-').map(Number)
  const start = new Date(Date.UTC(year, monthIndex - 1, 1))
  const end = new Date(Date.UTC(year, monthIndex, 1))
  return { start: start.toISOString(), end: end.toISOString() }
}

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })

  const url = new URL(request.url)
  const period = periodFromMonth(url.searchParams.get('month'))
  const dimensionParam = url.searchParams.get('dimension')
  const withCosts = url.searchParams.get('costs') === '1'

  const entitlements = await getPlanEntitlements(membership.organisation_id)
  const overview = await getUsageOverview(membership.organisation_id, {
    planCode: entitlements.planCode,
    period
  })

  const capabilities = await Promise.all(
    QUOTA_TYPES.map((type) => checkCapability(membership.organisation_id, type))
  )
  const quotas: Record<string, unknown> = {}
  QUOTA_TYPES.forEach((type, index) => {
    quotas[type] = capabilities[index]
  })

  const payload: Record<string, unknown> = {
    period: overview.period,
    plan: {
      code: entitlements.planCode,
      name: entitlements.planName,
      status: entitlements.subscriptionStatus,
      isTrialing: entitlements.isTrialing,
      currentPeriodEnd: entitlements.currentPeriodEnd
    },
    quotas,
    usage: {
      totals: overview.totals,
      allowances: overview.allowances,
      tokenAllowancePercent: overview.tokenAllowancePercent,
      thresholdLevel: overview.thresholdLevel
    }
  }

  if (dimensionParam && (DIMENSIONS as string[]).includes(dimensionParam)) {
    payload.breakdown = {
      dimension: dimensionParam,
      rows: await getUsageBreakdown(
        membership.organisation_id,
        overview.period,
        dimensionParam as UsageDimension
      )
    }
  }

  if (withCosts) {
    payload.costs = await getCostBreakdown(membership.organisation_id, overview.period)
  }

  return NextResponse.json(payload)
}
