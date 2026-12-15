import type { PoolClient } from 'pg'
import { query } from './db'
import { getPlanPricing, priceForInterval } from './billing'

/**
 * Subscription lifecycle: trial rules, lifecycle events and starting a trial.
 */

/** Subscription statuses that grant access and entitlements. */
export const ENTITLED_STATUSES = ['active', 'trialing', 'grace_period', 'past_due'] as const

export type SubscriptionRules = {
  trialDays: number
  gracePeriodDays: number
  oneTrialPerOrganisation: boolean
  collectPaymentDuringTrial: boolean
}

const DEFAULT_RULES: SubscriptionRules = {
  trialDays: 14,
  gracePeriodDays: 7,
  oneTrialPerOrganisation: true,
  collectPaymentDuringTrial: false
}

/** Reads subscription rules from system_settings, falling back to safe defaults. */
export async function getSubscriptionRules(client?: PoolClient): Promise<SubscriptionRules> {
  const sql = "select value from system_settings where key = 'subscription_rules'"
  const rows = client
    ? (await client.query<{ value: Partial<SubscriptionRules> }>(sql)).rows
    : await query<{ value: Partial<SubscriptionRules> }>(sql)
  const value = rows[0]?.value ?? {}
  return {
    trialDays: typeof value.trialDays === 'number' ? value.trialDays : DEFAULT_RULES.trialDays,
    gracePeriodDays:
      typeof value.gracePeriodDays === 'number' ? value.gracePeriodDays : DEFAULT_RULES.gracePeriodDays,
    oneTrialPerOrganisation: value.oneTrialPerOrganisation !== false,
    collectPaymentDuringTrial: value.collectPaymentDuringTrial === true
  }
}

/** Appends a lifecycle event to a subscription's history. */
export async function recordSubscriptionEvent(
  client: PoolClient,
  input: {
    subscriptionId: string
    organisationId: string
    eventType: string
    fromStatus?: string | null
    toStatus?: string | null
    actorId?: string | null
    metadata?: Record<string, unknown>
  }
): Promise<void> {
  await client.query(
    `insert into subscription_events (subscription_id, organisation_id, event_type, from_status, to_status, actor_id, metadata)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      input.subscriptionId,
      input.organisationId,
      input.eventType,
      input.fromStatus ?? null,
      input.toStatus ?? null,
      input.actorId ?? null,
      JSON.stringify(input.metadata ?? {})
    ]
  )
}

export type TrialResult =
  | { ok: true; subscriptionId: string; trialEndsAt: string }
  | { ok: false; reason: string }

/**
 * Starts a free trial for an organisation. Enforces one trial per organisation
 * (when configured) and refuses if the organisation already has a live plan.
 * The caller owns the surrounding transaction.
 */
export async function startTrial(
  client: PoolClient,
  input: { organisationId: string; planCode: string; actorId?: string | null }
): Promise<TrialResult> {
  const rules = await getSubscriptionRules(client)
  if (rules.trialDays <= 0) return { ok: false, reason: 'trials_disabled' }

  const plan = await getPlanPricing(input.planCode)
  if (!plan || !plan.active) return { ok: false, reason: 'plan_not_found' }

  if (rules.oneTrialPerOrganisation) {
    const org = await client.query<{ trial_used: boolean }>(
      'select trial_used from organisations where id = $1 for update',
      [input.organisationId]
    )
    if (!org.rows[0]) return { ok: false, reason: 'organisation_not_found' }
    if (org.rows[0].trial_used) return { ok: false, reason: 'trial_already_used' }
  }

  const existing = await client.query<{ n: number }>(
    'select count(*)::int as n from subscriptions where organisation_id = $1 and status = any($2::text[])',
    [input.organisationId, ENTITLED_STATUSES]
  )
  if ((existing.rows[0]?.n ?? 0) > 0) return { ok: false, reason: 'subscription_exists' }

  const inserted = await client.query<{ id: string; trial_ends_at: string }>(
    `insert into subscriptions
       (organisation_id, plan_id, status, billing_interval, amount_minor, discount_minor,
        current_period_start, trial_ends_at, current_period_end)
     values ($1, $2, 'trialing', 'monthly', $3, 0, now(), now() + ($4::text)::interval, now() + ($4::text)::interval)
     returning id, trial_ends_at`,
    [input.organisationId, plan.id, priceForInterval(plan, 'monthly'), `${rules.trialDays} days`]
  )

  await client.query('update organisations set trial_used = true, updated_at = now() where id = $1', [
    input.organisationId
  ])

  await recordSubscriptionEvent(client, {
    subscriptionId: inserted.rows[0].id,
    organisationId: input.organisationId,
    eventType: 'trial_started',
    toStatus: 'trialing',
    actorId: input.actorId ?? null,
    metadata: { planCode: plan.code, trialDays: rules.trialDays }
  })

  return { ok: true, subscriptionId: inserted.rows[0].id, trialEndsAt: inserted.rows[0].trial_ends_at }
}
