import type { PoolClient } from 'pg'
import { query } from './db'

/**
 * Billing primitives: plan pricing, coupon validation, charge resolution and
 * invoice / receipt issuance. All money is integer minor units (GH₵ pesewas).
 */

export type BillingInterval = 'monthly' | 'annual'

export type PlanPricing = {
  id: string
  code: string
  name: string
  currency: string
  monthlyPriceMinor: number
  annualPriceMinor: number
  maxInstallations: number
  active: boolean
}

export async function getPlanPricing(planCode: string): Promise<PlanPricing | null> {
  const rows = await query<{
    id: string
    code: string
    name: string
    currency: string
    monthly_price_minor: number
    annual_price_minor: number
    max_installations: number
    active: boolean
  }>(
    `select id, code, name, currency, monthly_price_minor, annual_price_minor, max_installations, active
       from plans where code = $1 limit 1`,
    [planCode]
  )
  const row = rows[0]
  if (!row) return null
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    currency: row.currency,
    monthlyPriceMinor: row.monthly_price_minor,
    annualPriceMinor: row.annual_price_minor,
    maxInstallations: row.max_installations,
    active: row.active
  }
}

export function priceForInterval(plan: PlanPricing, interval: BillingInterval): number {
  return interval === 'annual' ? plan.annualPriceMinor : plan.monthlyPriceMinor
}

export type CouponValidation =
  | { ok: true; couponId: string; code: string; discountMinor: number }
  | { ok: false; reason: string }

type CouponRow = {
  id: string
  code: string
  discount_type: 'percent' | 'fixed'
  discount_value: number
  starts_at: string | null
  ends_at: string | null
  max_redemptions: number | null
  max_per_organisation: number
  plan_codes: string[] | null
}

/** Validates a coupon for an organisation/plan and computes the discount in minor units. */
export async function validateCoupon(input: {
  code: string
  organisationId: string
  planCode: string
  listPriceMinor: number
}): Promise<CouponValidation> {
  const code = input.code.trim().toUpperCase()
  if (!code) return { ok: false, reason: 'coupon_missing' }

  const rows = await query<CouponRow>(
    `select id, code, discount_type, discount_value, starts_at, ends_at, max_redemptions, max_per_organisation, plan_codes
       from coupons where upper(code) = $1 and active = true limit 1`,
    [code]
  )
  const coupon = rows[0]
  if (!coupon) return { ok: false, reason: 'coupon_not_found' }

  const now = Date.now()
  if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) return { ok: false, reason: 'coupon_not_started' }
  if (coupon.ends_at && new Date(coupon.ends_at).getTime() < now) return { ok: false, reason: 'coupon_expired' }

  const planCodes = Array.isArray(coupon.plan_codes) ? coupon.plan_codes : []
  if (planCodes.length > 0 && !planCodes.includes(input.planCode)) {
    return { ok: false, reason: 'coupon_not_applicable' }
  }

  if (coupon.max_redemptions !== null) {
    const used = await query<{ n: number }>(
      'select count(*)::int as n from coupon_redemptions where coupon_id = $1',
      [coupon.id]
    )
    if ((used[0]?.n ?? 0) >= coupon.max_redemptions) return { ok: false, reason: 'coupon_exhausted' }
  }

  const perOrg = await query<{ n: number }>(
    'select count(*)::int as n from coupon_redemptions where coupon_id = $1 and organisation_id = $2',
    [coupon.id, input.organisationId]
  )
  if ((perOrg[0]?.n ?? 0) >= coupon.max_per_organisation) return { ok: false, reason: 'coupon_already_used' }

  const raw =
    coupon.discount_type === 'percent'
      ? Math.floor((input.listPriceMinor * coupon.discount_value) / 100)
      : coupon.discount_value
  const discountMinor = Math.max(0, Math.min(raw, input.listPriceMinor))

  return { ok: true, couponId: coupon.id, code: coupon.code, discountMinor }
}

export type ChargeResolution =
  | {
      ok: true
      plan: PlanPricing
      interval: BillingInterval
      listPriceMinor: number
      discountMinor: number
      amountMinor: number
      couponId: string | null
      couponCode: string | null
      currency: string
    }
  | { ok: false; reason: string }

/** Resolves what an organisation should be charged for a plan + interval (+ optional coupon). */
export async function resolveCharge(input: {
  planCode: string
  interval?: BillingInterval
  couponCode?: string | null
  organisationId: string
}): Promise<ChargeResolution> {
  const interval: BillingInterval = input.interval === 'annual' ? 'annual' : 'monthly'
  const plan = await getPlanPricing(input.planCode)
  if (!plan || !plan.active) return { ok: false, reason: 'plan_not_found' }

  const listPriceMinor = priceForInterval(plan, interval)
  if (listPriceMinor <= 0) return { ok: false, reason: 'contact_sales' }

  let discountMinor = 0
  let couponId: string | null = null
  let couponCode: string | null = null

  const code = (input.couponCode ?? '').trim()
  if (code) {
    const result = await validateCoupon({
      code,
      organisationId: input.organisationId,
      planCode: plan.code,
      listPriceMinor
    })
    if (!result.ok) return { ok: false, reason: result.reason }
    discountMinor = result.discountMinor
    couponId = result.couponId
    couponCode = result.code
  }

  return {
    ok: true,
    plan,
    interval,
    listPriceMinor,
    discountMinor,
    amountMinor: Math.max(0, listPriceMinor - discountMinor),
    couponId,
    couponCode,
    currency: plan.currency
  }
}

/** Records that a coupon was used on a subscription. */
export async function recordCouponRedemption(
  client: PoolClient,
  input: { couponId: string; organisationId: string; subscriptionId: string | null; discountMinor: number }
): Promise<void> {
  await client.query(
    `insert into coupon_redemptions (coupon_id, organisation_id, subscription_id, discount_minor)
     values ($1, $2, $3, $4)`,
    [input.couponId, input.organisationId, input.subscriptionId, input.discountMinor]
  )
}

async function nextNumber(
  client: PoolClient,
  sequence: 'invoice_number_seq' | 'receipt_number_seq',
  prefix: string
): Promise<string> {
  const res = await client.query<{ n: string }>(`select nextval('${sequence}')::text as n`)
  const n = Number(res.rows[0]?.n ?? '0')
  return `${prefix}-${String(n).padStart(6, '0')}`
}

/** Creates a paid invoice for a charge. Returns the invoice id. */
export async function issueInvoice(
  client: PoolClient,
  input: {
    organisationId: string
    subscriptionId: string | null
    planName: string
    interval: BillingInterval
    listPriceMinor: number
    discountMinor: number
    amountMinor: number
    currency: string
    couponCode?: string | null
  }
): Promise<string> {
  const number = await nextNumber(client, 'invoice_number_seq', 'INV')
  const lineItems = [
    {
      description: `${input.planName} (${input.interval})`,
      amount_minor: input.listPriceMinor
    }
  ]
  if (input.discountMinor > 0) {
    lineItems.push({
      description: input.couponCode ? `Discount (${input.couponCode})` : 'Discount',
      amount_minor: -input.discountMinor
    })
  }
  const res = await client.query<{ id: string }>(
    `insert into invoices (organisation_id, subscription_id, number, currency, subtotal_minor, discount_minor, total_minor, status, line_items, paid_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'paid', $8, now()) returning id`,
    [
      input.organisationId,
      input.subscriptionId,
      number,
      input.currency,
      input.listPriceMinor,
      input.discountMinor,
      input.amountMinor,
      JSON.stringify(lineItems)
    ]
  )
  return res.rows[0].id
}

/** Creates a receipt for a successful payment. Returns the receipt id. */
export async function issueReceipt(
  client: PoolClient,
  input: {
    organisationId: string
    paymentId: string | null
    invoiceId: string | null
    amountMinor: number
    currency: string
  }
): Promise<string> {
  const number = await nextNumber(client, 'receipt_number_seq', 'RCPT')
  const res = await client.query<{ id: string }>(
    `insert into receipts (organisation_id, payment_id, invoice_id, number, amount_minor, currency)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [input.organisationId, input.paymentId, input.invoiceId, number, input.amountMinor, input.currency]
  )
  return res.rows[0].id
}

export type AddOn = {
  code: string
  name: string
  description: string
  priceMinor: number
  priceMaxMinor: number | null
  currency: string
  billingFrequency: string
  sortOrder: number
}

/** Catalogue of available add-on services. */
export async function listAddOns(): Promise<AddOn[]> {
  const rows = await query<{
    code: string
    name: string
    description: string
    price_minor: number
    price_max_minor: number | null
    currency: string
    billing_frequency: string
    sort_order: number
  }>(
    `select code, name, description, price_minor, price_max_minor, currency, billing_frequency, sort_order
       from add_ons where active = true order by sort_order asc`
  )
  return rows.map((row) => ({
    code: row.code,
    name: row.name,
    description: row.description,
    priceMinor: row.price_minor,
    priceMaxMinor: row.price_max_minor,
    currency: row.currency,
    billingFrequency: row.billing_frequency,
    sortOrder: row.sort_order
  }))
}

/** Add-ons already attached to an organisation. */
export async function listOrganisationAddOns(organisationId: string): Promise<Array<AddOn & { status: string; quantity: number; startedAt: string }>> {
  const rows = await query<{
    code: string
    name: string
    description: string
    price_minor: number
    price_max_minor: number | null
    currency: string
    billing_frequency: string
    sort_order: number
    status: string
    quantity: number
    started_at: string
  }>(
    `select a.code, a.name, a.description, a.price_minor, a.price_max_minor, a.currency,
            a.billing_frequency, a.sort_order, ca.status, ca.quantity, ca.started_at
       from customer_add_ons ca join add_ons a on a.id = ca.add_on_id
      where ca.organisation_id = $1
      order by ca.started_at desc`,
    [organisationId]
  )
  return rows.map((row) => ({
    code: row.code,
    name: row.name,
    description: row.description,
    priceMinor: row.price_minor,
    priceMaxMinor: row.price_max_minor,
    currency: row.currency,
    billingFrequency: row.billing_frequency,
    sortOrder: row.sort_order,
    status: row.status,
    quantity: row.quantity,
    startedAt: row.started_at
  }))
}
