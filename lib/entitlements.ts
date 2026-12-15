import { query } from './db'

/**
 * Server-side feature entitlement engine.
 *
 * Single source of truth for "can this organisation use feature X?" and
 * "how much of quota Y is left?". Reads the effective subscription for an
 * organisation, resolves its plan entitlements, and counts live usage.
 *
 * Everything here is a pure read against the database; enforcement belongs in
 * the route handlers / server actions that call these helpers. The Electron
 * app must never be trusted to enforce plan limits on its own.
 */

/** Numeric limit sentinel: -1 means unlimited. */
export const UNLIMITED = -1

/** Subscription statuses that grant entitlements (dunning still keeps access). */
const ENTITLED_STATUSES = ['active', 'trialing', 'grace_period', 'past_due'] as const
type EntitledStatus = (typeof ENTITLED_STATUSES)[number]

export type FeatureKey =
  | 'ai_workforce'
  | 'workspaces'
  | 'team_members'
  | 'channels'
  | 'knowledge_base'
  | 'activity_reports'
  | 'crm'
  | 'social_media'
  | 'finance_assistant'
  | 'hr_assistant'
  | 'automation_builder'
  | 'advanced_reports'
  | 'api_access'
  | 'multi_workspace'
  | 'advanced_integrations'
  | 'custom_employees'
  | 'priority_support'

/** Quota types are the subset of features measured by a live row count. */
export type UsageType = 'ai_workforce' | 'workspaces' | 'team_members' | 'channels'

export type Entitlement = {
  enabled: boolean
  /** -1 = unlimited, null = not applicable / unset. */
  limit: number | null
}

export type PlanEntitlements = {
  hasPlan: boolean
  planCode: string | null
  planName: string | null
  subscriptionId: string | null
  subscriptionStatus: string | null
  billingInterval: string | null
  currentPeriodEnd: string | null
  isTrialing: boolean
  isPastDue: boolean
  limits: {
    maxEmployees: number
    maxWorkspaces: number
    maxTeamMembers: number
    maxChannels: number
  }
  features: Record<string, Entitlement>
}

export type Capability = {
  /** Whether the action or feature is currently permitted. */
  allowed: boolean
  /** Machine-readable reason: 'ok' | 'no_plan' | 'feature_not_in_plan' | 'limit_reached'. */
  reason: 'ok' | 'no_plan' | 'feature_not_in_plan' | 'limit_reached'
  featureKey: FeatureKey
  used: number
  /** -1 = unlimited, null = not applicable, otherwise the numeric cap. */
  limit: number | null
  /** null when unlimited. */
  remaining: number | null
  unlimited: boolean
}

export class EntitlementError extends Error {
  readonly code: Capability['reason']
  readonly featureKey: FeatureKey

  constructor(capability: Capability) {
    super(`entitlement_denied:${capability.featureKey}:${capability.reason}`)
    this.name = 'EntitlementError'
    this.code = capability.reason
    this.featureKey = capability.featureKey
  }
}

type SubscriptionRow = {
  subscription_id: string
  status: EntitledStatus
  billing_interval: string
  current_period_end: string | null
  plan_id: string
  plan_code: string
  plan_name: string
  max_employees: number
  max_users: number
}

type EntitlementRow = {
  feature_key: string
  enabled: boolean
  limit_value: number | null
}

/**
 * Resolves the most relevant entitled subscription for an organisation.
 * Active wins over trialing, which wins over grace_period, then past_due.
 */
async function resolveSubscription(organisationId: string): Promise<SubscriptionRow | null> {
  const rows = await query<SubscriptionRow>(
    `select s.id as subscription_id, s.status, s.billing_interval, s.current_period_end,
            p.id as plan_id, p.code as plan_code, p.name as plan_name,
            p.max_employees, p.max_users
       from subscriptions s
       join plans p on p.id = s.plan_id
      where s.organisation_id = $1
        and s.status = any($2::text[])
      order by case s.status
                 when 'active' then 0
                 when 'trialing' then 1
                 when 'grace_period' then 2
                 when 'past_due' then 3
                 else 9 end,
               s.created_at desc
      limit 1`,
    [organisationId, ENTITLED_STATUSES]
  )
  return rows[0] ?? null
}

const EMPTY_LIMITS = {
  maxEmployees: 0,
  maxWorkspaces: 0,
  maxTeamMembers: 0,
  maxChannels: 0
}

/**
 * Returns the effective entitlements for an organisation, or a locked-down
 * snapshot when there is no entitled subscription.
 */
export async function getPlanEntitlements(organisationId: string): Promise<PlanEntitlements> {
  const subscription = await resolveSubscription(organisationId)
  if (!subscription) {
    return {
      hasPlan: false,
      planCode: null,
      planName: null,
      subscriptionId: null,
      subscriptionStatus: null,
      billingInterval: null,
      currentPeriodEnd: null,
      isTrialing: false,
      isPastDue: false,
      limits: { ...EMPTY_LIMITS },
      features: {}
    }
  }

  const rows = await query<EntitlementRow>(
    'select feature_key, enabled, limit_value from plan_entitlements where plan_id = $1',
    [subscription.plan_id]
  )

  const features: Record<string, Entitlement> = {}
  for (const row of rows) {
    features[row.feature_key] = { enabled: row.enabled, limit: row.limit_value }
  }

  const limitFor = (key: FeatureKey, fallback: number): number => {
    const limit = features[key]?.limit
    if (limit === UNLIMITED) return UNLIMITED
    return typeof limit === 'number' ? limit : fallback
  }

  const numberOrUnlimited = (value: number): number => (value === UNLIMITED ? UNLIMITED : value)

  return {
    hasPlan: true,
    planCode: subscription.plan_code,
    planName: subscription.plan_name,
    subscriptionId: subscription.subscription_id,
    subscriptionStatus: subscription.status,
    billingInterval: subscription.billing_interval,
    currentPeriodEnd: subscription.current_period_end,
    isTrialing: subscription.status === 'trialing',
    isPastDue: subscription.status === 'past_due',
    limits: {
      maxEmployees: numberOrUnlimited(limitFor('ai_workforce', subscription.max_employees)),
      maxWorkspaces: numberOrUnlimited(limitFor('workspaces', 1)),
      maxTeamMembers: numberOrUnlimited(limitFor('team_members', subscription.max_users)),
      maxChannels: numberOrUnlimited(limitFor('channels', 1))
    },
    features
  }
}

/** Boolean gate: is the plan allowed to use this feature at all? */
export async function canUseFeature(
  organisationId: string,
  featureKey: FeatureKey
): Promise<boolean> {
  const entitlements = await getPlanEntitlements(organisationId)
  return entitlements.features[featureKey]?.enabled === true
}

const USAGE_COUNT_SQL: Record<UsageType, string> = {
  ai_workforce: 'select count(*)::int as used from ai_employees where organisation_id = $1 and active = true',
  workspaces: 'select count(*)::int as used from workspaces where organisation_id = $1',
  team_members: 'select count(*)::int as used from memberships where organisation_id = $1',
  channels: "select count(*)::int as used from integrations where organisation_id = $1 and status = 'connected'"
}

/** Counts live usage for a quota type. */
export async function countUsage(organisationId: string, usageType: UsageType): Promise<number> {
  const rows = await query<{ used: number }>(USAGE_COUNT_SQL[usageType], [organisationId])
  return rows[0]?.used ?? 0
}

/**
 * Core quota check: resolves the limit for a usage type, counts live usage,
 * and reports whether one more unit is permitted.
 */
export async function checkCapability(
  organisationId: string,
  usageType: UsageType
): Promise<Capability> {
  const entitlements = await getPlanEntitlements(organisationId)
  const entitlement = entitlements.features[usageType]
  const used = await countUsage(organisationId, usageType)

  const base: Omit<Capability, 'allowed' | 'reason' | 'limit' | 'remaining' | 'unlimited'> = {
    featureKey: usageType,
    used
  }

  if (!entitlements.hasPlan) {
    return { ...base, allowed: false, reason: 'no_plan', limit: 0, remaining: 0, unlimited: false }
  }
  if (!entitlement || !entitlement.enabled) {
    return { ...base, allowed: false, reason: 'feature_not_in_plan', limit: 0, remaining: 0, unlimited: false }
  }

  const limit = entitlement.limit
  if (limit === UNLIMITED) {
    return { ...base, allowed: true, reason: 'ok', limit: UNLIMITED, remaining: null, unlimited: true }
  }
  if (limit === null) {
    // Enabled but no numeric cap defined: treat as not quota-limited.
    return { ...base, allowed: true, reason: 'ok', limit: null, remaining: null, unlimited: false }
  }
  const remaining = Math.max(0, limit - used)
  return {
    ...base,
    allowed: used < limit,
    reason: used < limit ? 'ok' : 'limit_reached',
    limit,
    remaining,
    unlimited: false
  }
}

/** Alias used by the customer portal to render remaining quota. */
export async function getUsageRemaining(
  organisationId: string,
  usageType: UsageType
): Promise<Capability> {
  return checkCapability(organisationId, usageType)
}

/** May this organisation activate one more AI employee? */
export async function canActivateEmployee(organisationId: string): Promise<Capability> {
  return checkCapability(organisationId, 'ai_workforce')
}

/** May this organisation create one more workspace? */
export async function canCreateWorkspace(organisationId: string): Promise<Capability> {
  return checkCapability(organisationId, 'workspaces')
}

/** May this organisation connect one more channel / integration? */
export async function canConnectIntegration(organisationId: string): Promise<Capability> {
  return checkCapability(organisationId, 'channels')
}

/** May this organisation invite one more team member? */
export async function canAddTeamMember(organisationId: string): Promise<Capability> {
  return checkCapability(organisationId, 'team_members')
}

/** Boolean gate: does the plan include the automation builder? */
export async function canExecuteAutomation(organisationId: string): Promise<boolean> {
  return canUseFeature(organisationId, 'automation_builder')
}

/** Boolean gate: does the plan include API access? */
export async function canUseApi(organisationId: string): Promise<boolean> {
  return canUseFeature(organisationId, 'api_access')
}

/** Throws EntitlementError unless the organisation may use the feature. */
export async function requireFeature(
  organisationId: string,
  featureKey: FeatureKey
): Promise<void> {
  const entitlements = await getPlanEntitlements(organisationId)
  const entitlement = entitlements.features[featureKey]
  if (!entitlements.hasPlan) {
    throw new EntitlementError({
      allowed: false,
      reason: 'no_plan',
      featureKey,
      used: 0,
      limit: 0,
      remaining: 0,
      unlimited: false
    })
  }
  if (!entitlement || !entitlement.enabled) {
    throw new EntitlementError({
      allowed: false,
      reason: 'feature_not_in_plan',
      featureKey,
      used: 0,
      limit: entitlement?.limit ?? 0,
      remaining: 0,
      unlimited: false
    })
  }
}

/** Throws EntitlementError unless one more unit of the quota is permitted. */
export async function requireCapability(
  organisationId: string,
  usageType: UsageType
): Promise<void> {
  const capability = await checkCapability(organisationId, usageType)
  if (!capability.allowed) {
    throw new EntitlementError(capability)
  }
}
