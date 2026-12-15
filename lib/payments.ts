import { db } from './db'
import { verifyTransaction } from './paystack'
import { issueInvoice, issueReceipt, recordCouponRedemption, type BillingInterval } from './billing'
import { issueOrRefreshLicence } from './licences'
import { recordSubscriptionEvent } from './lifecycle'
import { formatMinorAmount, notify } from './notifications'

type PaymentRow = {
  id: string
  organisation_id: string
  subscription_id: string | null
  plan_id: string | null
  provider_reference: string
  amount_minor: number
  currency: string
  status: string
}

export type ActivationResult =
  | { ok: true; licenceId: string; alreadyActive: boolean }
  | { ok: false; reason: string }

/**
 * Verifies a payment with Paystack and, only on a verified amount/currency match,
 * activates the subscription, issues the licence and records the invoice/receipt.
 * Idempotent by reference.
 */
export async function activatePaymentByReference(reference: string): Promise<ActivationResult> {
  const client = await db().connect()
  try {
    const paymentRes = await client.query<PaymentRow>(
      'select id, organisation_id, subscription_id, plan_id, provider_reference, amount_minor, currency, status from payments where provider_reference = $1 for update',
      [reference]
    )
    const payment = paymentRes.rows[0]
    if (!payment) return { ok: false, reason: 'payment_not_found' }

    if (payment.status === 'success') {
      const existingLicence = await client.query<{ id: string }>(
        "select id from licenses where subscription_id = $1 and status = 'active' limit 1",
        [payment.subscription_id]
      )
      if (existingLicence.rows[0]) {
        return { ok: true, licenceId: existingLicence.rows[0].id, alreadyActive: true }
      }
    }

    const verified = await verifyTransaction(reference)
    if (!verified.status || !verified.data || verified.data.status !== 'success') {
      return { ok: false, reason: 'payment_not_successful' }
    }
    if (verified.data.amount !== payment.amount_minor) {
      return { ok: false, reason: 'amount_mismatch' }
    }
    if (verified.data.currency && verified.data.currency.toUpperCase() !== payment.currency.toUpperCase()) {
      return { ok: false, reason: 'currency_mismatch' }
    }
    if (!payment.subscription_id || !payment.plan_id) {
      return { ok: false, reason: 'payment_missing_subscription' }
    }

    const planRes = await client.query<{ max_installations: number; code: string; name: string }>(
      'select max_installations, code, name from plans where id = $1',
      [payment.plan_id]
    )
    const plan = planRes.rows[0]
    if (!plan) return { ok: false, reason: 'plan_not_found' }

    const subRes = await client.query<{
      billing_interval: string
      discount_minor: number
      coupon_id: string | null
      status: string
    }>('select billing_interval, discount_minor, coupon_id, status from subscriptions where id = $1', [
      payment.subscription_id
    ])
    const subscription = subRes.rows[0]
    const wasActive = subscription?.status === 'active'
    const billingInterval: BillingInterval = subscription?.billing_interval === 'annual' ? 'annual' : 'monthly'

    await client.query('begin')
    await client.query(
      `update payments set status = 'success', paid_at = now(), raw = $2, updated_at = now() where id = $1`,
      [payment.id, JSON.stringify(verified.data)]
    )

    const periodRes = await client.query<{ period_end: string }>(
      `update subscriptions
          set status = 'active',
              current_period_start = now(),
              current_period_end = now() + ($2::text)::interval,
              grace_until = null,
              updated_at = now()
        where id = $1
        returning current_period_end as period_end`,
      [payment.subscription_id, billingInterval === 'annual' ? '1 year' : '1 month']
    )
    const periodEnd = periodRes.rows[0]?.period_end ?? null

    const licence = await issueOrRefreshLicence(client, {
      organisationId: payment.organisation_id,
      subscriptionId: payment.subscription_id,
      expiresAt: periodEnd,
      maxInstallations: plan.max_installations
    })

    const discountMinor = subscription?.discount_minor ?? 0
    const invoiceId = await issueInvoice(client, {
      organisationId: payment.organisation_id,
      subscriptionId: payment.subscription_id,
      planName: plan.name,
      interval: billingInterval,
      listPriceMinor: payment.amount_minor + discountMinor,
      discountMinor,
      amountMinor: payment.amount_minor,
      currency: payment.currency
    })
    await issueReceipt(client, {
      organisationId: payment.organisation_id,
      paymentId: payment.id,
      invoiceId,
      amountMinor: payment.amount_minor,
      currency: payment.currency
    })
    await recordSubscriptionEvent(client, {
      subscriptionId: payment.subscription_id,
      organisationId: payment.organisation_id,
      eventType: 'activated',
      toStatus: 'active',
      metadata: { reference, plan: plan.code, interval: billingInterval, invoiceId }
    })
    if (subscription?.coupon_id && discountMinor > 0) {
      await recordCouponRedemption(client, {
        couponId: subscription.coupon_id,
        organisationId: payment.organisation_id,
        subscriptionId: payment.subscription_id,
        discountMinor
      })
    }

    await client.query(
      `insert into audit_logs (organisation_id, action, target, metadata)
       values ($1, 'payment.activated', $2, $3)`,
      [
        payment.organisation_id,
        reference,
        JSON.stringify({ plan: plan.code, licenceId: licence.licenceId, invoiceId })
      ]
    )
    await client.query('commit')
    await notify({
      event: wasActive ? 'renewal_success' : 'subscription_activated',
      organisationId: payment.organisation_id,
      variables: {
        planName: plan.name,
        amount: formatMinorAmount(payment.amount_minor),
        currency: payment.currency,
        reference,
        renewalDate: periodEnd ? new Date(periodEnd).toLocaleDateString() : ''
      }
    })
    return { ok: true, licenceId: licence.licenceId, alreadyActive: false }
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
