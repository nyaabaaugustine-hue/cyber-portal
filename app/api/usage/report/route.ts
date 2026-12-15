import { NextResponse } from 'next/server'
import { db, query } from '@/lib/db'
import { verifyToken } from '@/lib/crypto'
import { recordUsage, recordAiCost, getUsageOverview } from '@/lib/usage'
import { getPlanEntitlements, checkCapability, type UsageType } from '@/lib/entitlements'

export const runtime = 'nodejs'

const QUOTA_TYPES: UsageType[] = ['ai_workforce', 'workspaces', 'team_members', 'channels']
const MAX_EVENTS = 200
const MAX_STR = 200

const COST_SOURCES = ['estimated', 'provider_reported', 'external_api', 'infrastructure'] as const
type CostSource = (typeof COST_SOURCES)[number]

/**
 * Desktop → portal usage ingest (spec §6).
 *
 * The Electron app authenticates with the same signed short-lived licence
 * token it already presents to /api/license/validate; the portal verifies the
 * token, confirms the licence is active, records the reported usage and costs
 * against the owning organisation, and echoes back live quota/entitlements so
 * the client can enforce plan limits locally.
 *
 * The client is NEVER trusted for enforcement: quotas returned here are the
 * server's view, and the server rejects ingest while a licence is not valid.
 */

type StateRow = {
  license_id: string
  organization_id: string
  license_status: string
  license_expires_at: string | null
  subscription_status: string
  plan_code: string
  plan_name: string
  installation_id: string
  installation_row_id: string
  revoked_at: string | null
  grace_until: string | null
}

type UsageEvent = {
  usageType?: unknown
  workspaceId?: unknown
  employeeCode?: unknown
  userId?: unknown
  taskId?: unknown
  quantity?: unknown
  inputTokens?: unknown
  outputTokens?: unknown
  provider?: unknown
  model?: unknown
  toolCalls?: unknown
  apiCalls?: unknown
  durationMs?: unknown
  estimatedCostMinor?: unknown
  actualCostMinor?: unknown
  currency?: unknown
  recordedAt?: unknown
}

type CostEvent = {
  usageRecordIndex?: unknown
  provider?: unknown
  model?: unknown
  amountMinor?: unknown
  currency?: unknown
  source?: unknown
  recordedAt?: unknown
}

async function loadState(licenseId: string, installationId: string): Promise<StateRow | null> {
  const rows = await query<StateRow>(
    `select l.id as license_id, l.organisation_id as organization_id, l.status as license_status,
            l.expires_at as license_expires_at, s.status as subscription_status, p.code as plan_code,
            p.name as plan_name, i.installation_id, i.id as installation_row_id, i.revoked_at, s.grace_until
       from licenses l
       join subscriptions s on s.id = l.subscription_id
       join plans p on p.id = s.plan_id
       join installations i on i.license_id = l.id
      where l.id = $1 and i.installation_id = $2
      limit 1`,
    [licenseId, installationId]
  )
  return rows[0] ?? null
}

/** Mirrors the validity rules used by /api/license/validate. */
function evaluateState(state: StateRow): { valid: boolean; reason: string | null } {
  const now = Date.now()
  const expired = state.license_expires_at ? new Date(state.license_expires_at).getTime() <= now : false
  const graceOk = state.grace_until ? new Date(state.grace_until).getTime() > now : false
  const revoked = state.revoked_at !== null
  const statusOk = state.license_status === 'active' && state.subscription_status === 'active'
  const valid = !revoked && statusOk && !expired
  return {
    valid,
    reason: revoked
      ? 'installation_revoked'
      : !statusOk
        ? `license_${state.license_status}`
        : expired
          ? graceOk
            ? 'in_grace'
            : 'license_expired'
          : null
  }
}

function nonNegInt(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.floor(n)
}

function optionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, MAX_STR) : null
}

function sanitizeTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** Sends live quota/entitlements so the client can enforce plan limits locally. */
async function quotaSnapshot(organizationId: string) {
  const entitlements = await getPlanEntitlements(organizationId)
  const overview = await getUsageOverview(organizationId, { planCode: entitlements.planCode })
  const capabilities = await Promise.all(QUOTA_TYPES.map((type) => checkCapability(organizationId, type)))
  const quotas: Record<string, unknown> = {}
  QUOTA_TYPES.forEach((type, index) => {
    quotas[type] = capabilities[index]
  })
  return {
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
}

export async function POST(request: Request) {
  let body: {
    installationId?: string
    accessToken?: string
    leaseToken?: string
    events?: UsageEvent[]
    costs?: CostEvent[]
  }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  // The desktop may present either the access token or the short-lived lease.
  const token = verifyToken(body.accessToken ?? body.leaseToken ?? '')
  if (!token || !body.installationId || token.inst !== body.installationId) {
    return NextResponse.json({ valid: false, reason: 'invalid_token' }, { status: 401 })
  }

  const state = await loadState(token.lic, token.inst)
  if (!state) return NextResponse.json({ valid: false, reason: 'not_activated' }, { status: 404 })

  const { valid, reason } = evaluateState(state)
  if (!valid) {
    return NextResponse.json({ valid: false, reason: reason ?? 'not_entitled' }, { status: 403 })
  }

  const events = Array.isArray(body.events) ? body.events : []
  const costs = Array.isArray(body.costs) ? body.costs : []
  if (events.length > MAX_EVENTS || costs.length > MAX_EVENTS) {
    return NextResponse.json({ error: 'too_many_events' }, { status: 400 })
  }

  const organizationId = state.organization_id
  let acceptedUsage = 0
  let acceptedCosts = 0

  const client = await db().connect()
  try {
    await client.query('begin')

    const usageIds: (string | null)[] = []
    for (const event of events) {
      const usageType = optionalString(event.usageType)
      if (!usageType) {
        usageIds.push(null)
        continue
      }
      const id = await recordUsage(client, {
        organisationId: organizationId,
        usageType,
        workspaceId: optionalString(event.workspaceId),
        employeeCode: optionalString(event.employeeCode),
        userId: optionalString(event.userId),
        taskId: optionalString(event.taskId),
        quantity: nonNegInt(event.quantity),
        inputTokens: nonNegInt(event.inputTokens),
        outputTokens: nonNegInt(event.outputTokens),
        provider: optionalString(event.provider) ?? '',
        model: optionalString(event.model) ?? '',
        toolCalls: nonNegInt(event.toolCalls),
        apiCalls: nonNegInt(event.apiCalls),
        durationMs: nonNegInt(event.durationMs),
        estimatedCostMinor: nonNegInt(event.estimatedCostMinor),
        actualCostMinor:
          event.actualCostMinor === null || event.actualCostMinor === undefined
            ? null
            : nonNegInt(event.actualCostMinor),
        currency: optionalString(event.currency) ?? 'GHS',
        recordedAt: sanitizeTimestamp(event.recordedAt)
      })
      usageIds.push(id)
      acceptedUsage++
    }

    for (const cost of costs) {
      const amountMinor = nonNegInt(cost.amountMinor)
      if (amountMinor <= 0) continue
      const source = COST_SOURCES.includes(cost.source as CostSource)
        ? (cost.source as CostSource)
        : 'provider_reported'
      const index =
        typeof cost.usageRecordIndex === 'number' ? Math.floor(cost.usageRecordIndex) : -1
      await recordAiCost(client, {
        organisationId: organizationId,
        usageRecordId: index >= 0 ? usageIds[index] ?? null : null,
        provider: optionalString(cost.provider) ?? '',
        model: optionalString(cost.model) ?? '',
        amountMinor,
        currency: optionalString(cost.currency) ?? 'GHS',
        source,
        recordedAt: sanitizeTimestamp(cost.recordedAt)
      })
      acceptedCosts++
    }

    await client.query('commit')
  } catch (error) {
    await client.query('rollback').catch(() => {})
    return NextResponse.json({ error: 'record_failed' }, { status: 500 })
  } finally {
    client.release()
  }

  // Keep the installation snapshot fresh, same as validate does.
  await query('update installations set last_seen_at = now() where id = $1', [
    state.installation_row_id
  ]).catch(() => {})

  const snapshot = await quotaSnapshot(organizationId)
  return NextResponse.json({
    valid: true,
    accepted: { usage: acceptedUsage, costs: acceptedCosts },
    ...snapshot
  })
}
