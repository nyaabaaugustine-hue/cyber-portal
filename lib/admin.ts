import { db, query } from './db'
import { currentMonthBounds } from './usage'
import { encryptSecret, generateLicenceKey as makeLicenceKey, normalizeLicenceKey, sha256 } from './crypto'

// ---- generated licence key + sales helpers (appended) ----


/**
 * Super Admin data access (spec §11).
 *
 * Read helpers used by the admin dashboard pages plus the few mutations that
 * span more than one table (all audited). Authorisation is enforced by the
 * callers (admin pages / route handlers) — every helper here assumes an
 * already-authenticated admin.
 */

/** Money is always integer minor units (GH₵ pesewas). */
export type AdminOverview = {
  currency: string
  totalCustomers: number
  activeSubscriptions: number
  trialingSubscriptions: number
  atRiskSubscriptions: number
  suspendedOrganisations: number
  activeLicences: number
  activeInstallations: number
  revenueThisMonthMinor: number
  aiCostThisMonthMinor: number
  mrrMinor: number
  openSupportRequests: number
}

export type OrganisationRow = {
  id: string
  name: string
  status: string
  created_at: string
  trial_used: boolean
  owner_email: string | null
  plan_name: string | null
  plan_code: string | null
  subscription_status: string | null
  licence_count: number
}

/** Appends an entry to the audit trail (spec §11: protected actions are audited). */
export async function writeAudit(input: {
  actorId: string
  organisationId?: string | null
  action: string
  target?: string
  metadata?: Record<string, unknown>
}): Promise<void> {
  await query(
    `insert into audit_logs (organisation_id, actor_id, action, target, metadata)
     values ($1, $2, $3, $4, $5)`,
    [
      input.organisationId ?? null,
      input.actorId,
      input.action,
      input.target ?? '',
      JSON.stringify(input.metadata ?? {})
    ]
  )
}

/** Headline metrics for the executive overview (spec §11.A). */
export async function getAdminOverview(): Promise<AdminOverview> {
  const month = currentMonthBounds()
  const rows = await query<{
    total_customers: number
    active_subscriptions: number
    trialing_subscriptions: number
    at_risk_subscriptions: number
    suspended_organisations: number
    active_licences: number
    active_installations: number
    revenue_this_month_minor: number
    ai_cost_this_month_minor: number
    mrr_minor: number
    open_support_requests: number
  }>(
    `select
       (select count(*)::int from organisations) as total_customers,
       (select count(*)::int from subscriptions where status = 'active') as active_subscriptions,
       (select count(*)::int from subscriptions where status = 'trialing') as trialing_subscriptions,
       (select count(*)::int from subscriptions where status in ('past_due','grace_period')) as at_risk_subscriptions,
       (select count(*)::int from organisations where status = 'suspended') as suspended_organisations,
       (select count(*)::int from licenses where status = 'active') as active_licences,
       (select count(*)::int from installations where revoked_at is null) as active_installations,
       (select coalesce(sum(amount_minor), 0)::int from payments
          where status = 'success' and paid_at >= $1 and paid_at < $2) as revenue_this_month_minor,
       (select coalesce(sum(amount_minor), 0)::int from ai_cost_records
          where recorded_at >= $1 and recorded_at < $2) as ai_cost_this_month_minor,
       (select coalesce(sum(case when billing_interval = 'annual' then amount_minor / 12 else amount_minor end), 0)::int
          from subscriptions where status = 'active') as mrr_minor,
       (select count(*)::int from support_requests where status in ('open','pending')) as open_support_requests`,
    [month.start, month.end]
  )
  const row = rows[0]
  return {
    currency: 'GHS',
    totalCustomers: row?.total_customers ?? 0,
    activeSubscriptions: row?.active_subscriptions ?? 0,
    trialingSubscriptions: row?.trialing_subscriptions ?? 0,
    atRiskSubscriptions: row?.at_risk_subscriptions ?? 0,
    suspendedOrganisations: row?.suspended_organisations ?? 0,
    activeLicences: row?.active_licences ?? 0,
    activeInstallations: row?.active_installations ?? 0,
    revenueThisMonthMinor: row?.revenue_this_month_minor ?? 0,
    aiCostThisMonthMinor: row?.ai_cost_this_month_minor ?? 0,
    mrrMinor: row?.mrr_minor ?? 0,
    openSupportRequests: row?.open_support_requests ?? 0
  }
}

/** Customer list with owner, plan, subscription status and licence count. */
export async function listOrganisations(search?: string): Promise<OrganisationRow[]> {
  const term = (search ?? '').trim()
  const rows = await query<OrganisationRow>(
    `select o.id, o.name, o.status, o.created_at, o.trial_used,
            (select u.email from memberships m join users u on u.id = m.user_id
              where m.organisation_id = o.id order by m.created_at limit 1) as owner_email,
            (select p.name from subscriptions s join plans p on p.id = s.plan_id
              where s.organisation_id = o.id order by s.created_at desc limit 1) as plan_name,
            (select p.code from subscriptions s join plans p on p.id = s.plan_id
              where s.organisation_id = o.id order by s.created_at desc limit 1) as plan_code,
            (select s.status from subscriptions s
              where s.organisation_id = o.id order by s.created_at desc limit 1) as subscription_status,
            (select count(*)::int from licenses l where l.organisation_id = o.id) as licence_count
       from organisations o
      where ($1 = '' or o.name ilike '%' || $1 || '%')
      order by o.created_at desc
      limit 200`,
    [term]
  )
  return rows
}

export type OrganisationDetail = {
  id: string
  name: string
  industry: string
  country: string
  billing_email: string
  status: string
  trial_used: boolean
  created_at: string
}

/** Single organisation record for the customer detail page. */
export async function getOrganisation(id: string): Promise<OrganisationDetail | null> {
  const rows = await query<OrganisationDetail>(
    `select id, name, industry, country, billing_email, status, trial_used, created_at
       from organisations where id = $1 limit 1`,
    [id]
  )
  return rows[0] ?? null
}

export type OrganisationNote = {
  id: string
  body: string
  created_at: string
  author_email: string | null
}

export async function listOrganisationNotes(organisationId: string): Promise<OrganisationNote[]> {
  return query<OrganisationNote>(
    `select n.id, n.body, n.created_at, u.email as author_email
       from organisation_notes n left join users u on u.id = n.author_id
      where n.organisation_id = $1
      order by n.created_at desc
      limit 100`,
    [organisationId]
  )
}

/** Adds an internal note against a customer. */
export async function addOrganisationNote(input: {
  organisationId: string
  authorId: string
  body: string
}): Promise<void> {
  await query(
    'insert into organisation_notes (organisation_id, author_id, body) values ($1, $2, $3)',
    [input.organisationId, input.authorId, input.body.slice(0, 4000)]
  )
  await writeAudit({
    actorId: input.authorId,
    organisationId: input.organisationId,
    action: 'admin.addNote',
    target: input.organisationId
  })
}

export type AdminPlan = {
  id: string
  code: string
  name: string
  description: string
  currency: string
  monthly_price_minor: number
  annual_price_minor: number
  max_employees: number
  max_users: number
  max_installations: number
  support_level: string
  sort_order: number
  active: boolean
  subscriber_count: number
  current_version: number | null
}

export type PlanEntitlementRow = {
  feature_key: string
  enabled: boolean
  limit_value: number | null
}

/** All plans with their current version and live subscriber count. */
export async function listPlans(): Promise<AdminPlan[]> {
  return query<AdminPlan>(
    `select p.id, p.code, p.name, p.description, p.currency,
            p.monthly_price_minor, p.annual_price_minor,
            p.max_employees, p.max_users, p.max_installations, p.support_level, p.sort_order, p.active,
            (select count(*)::int from subscriptions s where s.plan_id = p.id and s.status = 'active') as subscriber_count,
            (select v.version from plan_versions v where v.plan_id = p.id and v.is_current = true order by v.version desc limit 1) as current_version
       from plans p
      order by p.sort_order asc, p.created_at asc`
  )
}

export async function listPlanEntitlements(planId: string): Promise<PlanEntitlementRow[]> {
  return query<PlanEntitlementRow>(
    'select feature_key, enabled, limit_value from plan_entitlements where plan_id = $1 order by feature_key asc',
    [planId]
  )
}

/**
 * Updates a plan's prices. When the price changes it records an immutable
 * `plan_versions` snapshot so historical invoices/receipts stay correct
 * (spec §11.C). Returns the new version number when one was created.
 */
export async function savePlanPricing(input: {
  actorId: string
  planId: string
  monthlyPriceMinor: number
  annualPriceMinor: number
  trialDays?: number | null
}): Promise<{ ok: boolean; reason?: string; version?: number }> {
  const client = await db().connect()
  try {
    await client.query('begin')
    const planRes = await client.query<{
      currency: string
      monthly_price_minor: number
      annual_price_minor: number
    }>('select currency, monthly_price_minor, annual_price_minor from plans where id = $1 for update', [
      input.planId
    ])
    const plan = planRes.rows[0]
    if (!plan) {
      await client.query('rollback')
      return { ok: false, reason: 'plan_not_found' }
    }

    let version: number | undefined
    const priceChanged =
      plan.monthly_price_minor !== input.monthlyPriceMinor ||
      plan.annual_price_minor !== input.annualPriceMinor

    if (priceChanged) {
      const versionRes = await client.query<{ next: number }>(
        'select coalesce(max(version), 0) + 1 as next from plan_versions where plan_id = $1',
        [input.planId]
      )
      version = versionRes.rows[0]?.next ?? 1
      await client.query('update plan_versions set is_current = false where plan_id = $1', [input.planId])
      await client.query(
        `insert into plan_versions (plan_id, version, monthly_price_minor, annual_price_minor, currency, trial_days, is_current)
         values ($1, $2, $3, $4, $5, $6, true)`,
        [
          input.planId,
          version,
          input.monthlyPriceMinor,
          input.annualPriceMinor,
          plan.currency,
          input.trialDays ?? null
        ]
      )
    }

    await client.query(
      `update plans set monthly_price_minor = $2, annual_price_minor = $3, price_minor = $2, updated_at = now()
        where id = $1`,
      [input.planId, input.monthlyPriceMinor, input.annualPriceMinor]
    )
    await client.query(
      `insert into audit_logs (actor_id, action, target, metadata)
       values ($1, 'admin.planPricingUpdated', $2, $3)`,
      [
        input.actorId,
        input.planId,
        JSON.stringify({
          monthlyPriceMinor: input.monthlyPriceMinor,
          annualPriceMinor: input.annualPriceMinor,
          version: version ?? null
        })
      ]
    )
    await client.query('commit')
    return { ok: true, version }
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

/** Replaces a plan's entitlement rows. */
export async function savePlanEntitlements(input: {
  actorId: string
  planId: string
  entitlements: PlanEntitlementRow[]
}): Promise<void> {
  const client = await db().connect()
  try {
    await client.query('begin')
    for (const entitlement of input.entitlements) {
      await client.query(
        `insert into plan_entitlements (plan_id, feature_key, enabled, limit_value, updated_at)
         values ($1, $2, $3, $4, now())
         on conflict (plan_id, feature_key) do update set
           enabled = excluded.enabled,
           limit_value = excluded.limit_value,
           updated_at = now()`,
        [input.planId, entitlement.feature_key, entitlement.enabled, entitlement.limit_value]
      )
    }
    await client.query(
      `insert into audit_logs (actor_id, action, target, metadata)
       values ($1, 'admin.planEntitlementsUpdated', $2, $3)`,
      [input.actorId, input.planId, JSON.stringify({ count: input.entitlements.length })]
    )
    await client.query('commit')
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

export type AdminLicenceRow = {
  id: string
  organisation_id: string
  organisation_name: string
  key_prefix: string
  status: string
  issued_at: string
  expires_at: string | null
  max_installations: number
  active_installations: number
  last_validation_at: string | null
}

/** Licences with live installation counts, optionally filtered by key prefix / business. */
export async function listLicences(search?: string): Promise<AdminLicenceRow[]> {
  const term = (search ?? '').trim()
  return query<AdminLicenceRow>(
    `select l.id, l.organisation_id, o.name as organisation_name, l.key_prefix, l.status,
            l.issued_at, l.expires_at, l.max_installations, l.last_validation_at,
            (select count(*)::int from installations i where i.license_id = l.id and i.revoked_at is null) as active_installations
       from licenses l join organisations o on o.id = l.organisation_id
      where ($1 = '' or o.name ilike '%' || $1 || '%' or l.key_prefix ilike '%' || $1 || '%')
      order by l.created_at desc
      limit 200`,
    [term]
  )
}

export type AdminPaymentRow = {
  id: string
  organisation_id: string
  organisation_name: string
  plan_name: string | null
  provider: string
  provider_reference: string
  amount_minor: number
  currency: string
  status: string
  gateway_response: string
  paid_at: string | null
  created_at: string
}

/** Payments with organisation + plan context, optionally filtered by status. */
export async function listPayments(status?: string): Promise<AdminPaymentRow[]> {
  const filter = (status ?? '').trim()
  return query<AdminPaymentRow>(
    `select pay.id, pay.organisation_id, o.name as organisation_name, p.name as plan_name,
            pay.provider, pay.provider_reference, pay.amount_minor, pay.currency, pay.status,
            pay.gateway_response, pay.paid_at, pay.created_at
       from payments pay
       join organisations o on o.id = pay.organisation_id
       left join plans p on p.id = pay.plan_id
      where ($1 = '' or pay.status = $1)
      order by pay.created_at desc
      limit 200`,
    [filter]
  )
}

export type AdminCouponRow = {
  id: string
  code: string
  description: string
  discount_type: string
  discount_value: number
  currency: string
  starts_at: string | null
  ends_at: string | null
  max_redemptions: number | null
  max_per_organisation: number
  plan_codes: string[] | null
  active: boolean
  redeemed_count: number
}

export async function listCoupons(): Promise<AdminCouponRow[]> {
  return query<AdminCouponRow>(
    `select c.id, c.code, c.description, c.discount_type, c.discount_value, c.currency,
            c.starts_at, c.ends_at, c.max_redemptions, c.max_per_organisation, c.plan_codes, c.active,
            (select count(*)::int from coupon_redemptions r where r.coupon_id = c.id) as redeemed_count
       from coupons c
      order by c.created_at desc
      limit 200`
  )
}

export type CostByOrganisationRow = {
  organisation_id: string
  organisation_name: string
  amount_minor: number
  entries: number
}

export type AdminCostOverview = {
  totalMinor: number
  entries: number
  bySource: Array<{ source: string; amount_minor: number; entries: number }>
  byProviderModel: Array<{ provider: string; model: string; amount_minor: number; entries: number }>
  byOrganisation: CostByOrganisationRow[]
}

/** AI operating cost across all customers for the current month (spec §11.G). */
export async function getAdminCostOverview(periodStart?: string, periodEnd?: string): Promise<AdminCostOverview> {
  const month = currentMonthBounds()
  const start = periodStart ?? month.start
  const end = periodEnd ?? month.end

  const [totals, bySource, byProviderModel, byOrganisation] = await Promise.all([
    query<{ total: number; entries: number }>(
      `select coalesce(sum(amount_minor), 0)::int as total, count(*)::int as entries
         from ai_cost_records where recorded_at >= $1 and recorded_at < $2`,
      [start, end]
    ),
    query<{ source: string; amount_minor: number; entries: number }>(
      `select source, coalesce(sum(amount_minor), 0)::int as amount_minor, count(*)::int as entries
         from ai_cost_records where recorded_at >= $1 and recorded_at < $2
        group by source order by amount_minor desc`,
      [start, end]
    ),
    query<{ provider: string; model: string; amount_minor: number; entries: number }>(
      `select coalesce(nullif(provider, ''), '(unset)') as provider,
              coalesce(nullif(model, ''), '(unset)') as model,
              coalesce(sum(amount_minor), 0)::int as amount_minor, count(*)::int as entries
         from ai_cost_records where recorded_at >= $1 and recorded_at < $2
        group by 1, 2 order by amount_minor desc limit 100`,
      [start, end]
    ),
    query<CostByOrganisationRow>(
      `select c.organisation_id, o.name as organisation_name,
              coalesce(sum(c.amount_minor), 0)::int as amount_minor, count(*)::int as entries
         from ai_cost_records c join organisations o on o.id = c.organisation_id
        where c.recorded_at >= $1 and c.recorded_at < $2
        group by c.organisation_id, o.name order by amount_minor desc limit 100`,
      [start, end]
    )
  ])

  return {
    totalMinor: totals[0]?.total ?? 0,
    entries: totals[0]?.entries ?? 0,
    bySource,
    byProviderModel,
    byOrganisation
  }
}

/** Known system settings keys (spec §11.H). */
export const SETTINGS_KEYS = [
  'brand',
  'subscription_rules',
  'usage_thresholds',
  'usage_limits',
  'ai_prices',
  'notification_templates'
] as const

export type SettingsKey = (typeof SETTINGS_KEYS)[number]

export async function getSystemSettings(): Promise<Record<string, unknown>> {
  const rows = await query<{ key: string; value: Record<string, unknown> }>(
    'select key, value from system_settings'
  )
  const map: Record<string, unknown> = {}
  for (const row of rows) map[row.key] = row.value
  return map
}

/** Writes one configuration value and records the change in the audit trail. */
export async function saveSystemSetting(input: {
  actorId: string
  key: string
  value: unknown
}): Promise<void> {
  if (!(SETTINGS_KEYS as readonly string[]).includes(input.key)) {
    throw new Error(`refusing to write unknown setting key: ${input.key}`)
  }
  await query(
    `insert into system_settings (key, value, updated_at) values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [input.key, JSON.stringify(input.value)]
  )
  await writeAudit({
    actorId: input.actorId,
    action: 'admin.settingUpdated',
    target: input.key,
    metadata: { key: input.key }
  })
}



export type GeneratedLicence = {
  key: string
  licenceId: string
  organisationId: string
  subscriptionId: string
  planCode: string
  expiresAt: string
}

export async function generateLicenceKey(input: {
  actorId: string
  organisationId?: string
  organisationName?: string
  billingEmail?: string
  planCode: string
  interval?: 'monthly' | 'annual'
  validityDays?: number
  maxInstallations?: number
}): Promise<GeneratedLicence> {
  const interval: 'monthly' | 'annual' = input.interval === 'annual' ? 'annual' : 'monthly'
  const validityDays = Math.min(Math.max(Number(input.validityDays ?? 365), 1), 3650)
  const client = await db().connect()
  try {
    await client.query('begin')

    let organisationId = (input.organisationId ?? '').trim()
    if (!organisationId) {
      const name = (input.organisationName ?? '').trim()
      if (!name) throw new Error('organisation_required')
      const inserted = await client.query<{ id: string }>(
        `insert into organisations (name, billing_email, status)
         values ($1, $2, 'active') returning id`,
        [name, (input.billingEmail ?? '').trim()]
      )
      organisationId = inserted.rows[0].id
    }

    const planRes = await client.query<{
      id: string
      code: string
      max_installations: number
      monthly_price_minor: number
      annual_price_minor: number
      currency: string
    }>('select id, code, max_installations, monthly_price_minor, annual_price_minor, currency from plans where code = $1 limit 1', [
      input.planCode
    ])
    const plan = planRes.rows[0]
    if (!plan) {
      await client.query('rollback')
      throw new Error('plan_not_found')
    }

    const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000)
    const amountMinor = interval === 'annual' ? plan.annual_price_minor : plan.monthly_price_minor

    const subRes = await client.query<{ id: string }>(
      `insert into subscriptions
         (organisation_id, plan_id, status, billing_interval, amount_minor,
          current_period_start, current_period_end, grace_until)
       values ($1, $2, 'active', $3, $4, now(), $5, null)
       returning id`,
      [organisationId, plan.id, interval, amountMinor, expiresAt]
    )
    const subscriptionId = subRes.rows[0].id

    const maxInstallations =
      input.maxInstallations && input.maxInstallations > 0 ? input.maxInstallations : plan.max_installations

    const key = normalizeLicenceKey(makeLicenceKey())
    const insertedLicence = await client.query<{ id: string }>(
      `insert into licenses
         (organisation_id, subscription_id, key_prefix, key_hash, key_encrypted, status,
          expires_at, max_installations)
       values ($1, $2, $3, $4, $5, 'active', $6, $7)
       returning id`,
      [
        organisationId,
        subscriptionId,
        key.slice(0, 9),
        sha256(key),
        encryptSecret(key),
        expiresAt,
        maxInstallations
      ]
    )
    const licenceId = insertedLicence.rows[0].id

    await client.query(
      `insert into audit_logs (organisation_id, actor_id, action, target, metadata)
       values ($1, $2, 'admin.licenceGenerated', $3, $4)`,
      [
        organisationId,
        input.actorId,
        licenceId,
        JSON.stringify({ planCode: plan.code, interval, validityDays, maxInstallations })
      ]
    )

    await client.query('commit')
    return {
      key,
      licenceId,
      organisationId,
      subscriptionId,
      planCode: plan.code,
      expiresAt: expiresAt.toISOString()
    }
  } catch (error) {
    try {
      await client.query('rollback')
    } catch {
      // no open transaction
    }
    throw error
  } finally {
    client.release()
  }
}

export type SalesSummary = {
  revenueThisMonthMinor: number
  revenueAllTimeMinor: number
  successfulPayments: number
  pendingPayments: number
  failedPayments: number
  averageOrderMinor: number
  byPlan: Array<{ plan_name: string | null; count: number; amount_minor: number }>
}

export async function getSalesSummary(): Promise<SalesSummary> {
  const rows = await query<{
    revenue_this_month_minor: number
    revenue_all_time_minor: number
    successful_payments: number
    pending_payments: number
    failed_payments: number
    average_order_minor: number
  }>(
    `select
       coalesce((select sum(amount_minor) from payments where status in ('success','successful') and paid_at >= date_trunc('month', now())), 0)::int as revenue_this_month_minor,
       coalesce((select sum(amount_minor) from payments where status in ('success','successful')), 0)::int as revenue_all_time_minor,
       (select count(*)::int from payments where status in ('success','successful')) as successful_payments,
       (select count(*)::int from payments where status in ('pending','initiated')) as pending_payments,
       (select count(*)::int from payments where status in ('failed','abandoned')) as failed_payments,
       coalesce((select avg(amount_minor) from payments where status in ('success','successful')), 0)::int as average_order_minor`
  )
  const row = rows[0]
  const byPlan = await query<{ plan_name: string | null; count: number; amount_minor: number }>(
    `select p.name as plan_name, count(*)::int as count, coalesce(sum(pay.amount_minor), 0)::int as amount_minor
       from payments pay left join plans p on p.id = pay.plan_id
      where pay.status in ('success','successful')
      group by p.name
      order by amount_minor desc`
  )
  return {
    revenueThisMonthMinor: row?.revenue_this_month_minor ?? 0,
    revenueAllTimeMinor: row?.revenue_all_time_minor ?? 0,
    successfulPayments: row?.successful_payments ?? 0,
    pendingPayments: row?.pending_payments ?? 0,
    failedPayments: row?.failed_payments ?? 0,
    averageOrderMinor: row?.average_order_minor ?? 0,
    byPlan
  }
}

export type PlatformUser = {
  id: string
  email: string
  name: string
  is_admin: boolean
  platform_role: string
  created_at: string
  last_login_at: string | null
}

export const PLATFORM_ROLES = ['user', 'admin', 'super_admin'] as const
export type PlatformRole = (typeof PLATFORM_ROLES)[number]

/** All portal users for the Users & Roles admin module. */
export async function listPlatformUsers(): Promise<PlatformUser[]> {
  return query<PlatformUser>(
    `select id, email, name, is_admin, platform_role, created_at, last_login_at
       from users order by created_at asc limit 500`
  )
}

/** Promote or demote a user. Keeps the legacy is_admin flag in step and audits the change. */
export async function setUserPlatformRole(input: {
  actorId: string
  actorRole: string
  userId: string
  role: string
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!(PLATFORM_ROLES as readonly string[]).includes(input.role)) return { ok: false, reason: 'invalid_role' }
  if (input.userId === input.actorId) return { ok: false, reason: 'cannot_change_self' }
  const actorIsSuper = input.actorRole === 'super_admin'
  if (!actorIsSuper && input.actorRole !== 'admin') return { ok: false, reason: 'forbidden' }
  const rows = await query<{ email: string; platform_role: string }>(
    'select email, platform_role from users where id = $1 limit 1',
    [input.userId]
  )
  const target = rows[0]
  if (!target) return { ok: false, reason: 'user_not_found' }
  if (target.platform_role === input.role) return { ok: true }
  if (!actorIsSuper) {
    // Plain admins can only promote a normal user to admin.
    if (target.platform_role !== 'user' || input.role !== 'admin') {
      return { ok: false, reason: 'super_admin_required' }
    }
  }
  await query(
    'update users set is_admin = $2, platform_role = $3, updated_at = now() where id = $1',
    [input.userId, input.role !== 'user', input.role]
  )
  await writeAudit({
    actorId: input.actorId,
    action: 'admin.userRoleChanged',
    target: input.userId,
    metadata: { email: target.email, from: target.platform_role, to: input.role }
  })
  return { ok: true }
}
