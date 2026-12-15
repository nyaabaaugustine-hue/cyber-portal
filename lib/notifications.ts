import { query } from './db'
import { getUsageOverview } from './usage'

/**
 * Notification and email service (spec §17).
 *
 * Queue-first: every event writes a row to the `notifications` table so the
 * customer inbox (/account/notifications) and the support trail stay complete.
 * Outbound email is env-gated — when RESEND_API_KEY and EMAIL_FROM are set the
 * message is delivered through Resend's REST API with the built-in `fetch`;
 * otherwise the row stays `queued` for a later flush. Nothing is ever faked.
 *
 * Templates are configurable by a Super Admin (`notification_templates` system
 * setting). Licence secrets are never included in any template.
 */

export type NotificationEvent =
  | 'registration'
  | 'email_verification'
  | 'subscription_activated'
  | 'payment_success'
  | 'payment_failed'
  | 'renewal_upcoming'
  | 'renewal_success'
  | 'trial_expiring'
  | 'usage_threshold_warning'
  | 'usage_limit_reached'
  | 'plan_upgraded'
  | 'plan_downgraded'
  | 'subscription_cancelled'
  | 'licence_activated'
  | 'licence_expiring'
  | 'account_suspended'
  | 'security_event'

export type NotificationTemplate = { subject: string; body: string }
export type NotificationTemplates = Record<NotificationEvent, NotificationTemplate>

export const NOTIFICATION_EVENTS: NotificationEvent[] = [
  'registration',
  'email_verification',
  'subscription_activated',
  'payment_success',
  'payment_failed',
  'renewal_upcoming',
  'renewal_success',
  'trial_expiring',
  'usage_threshold_warning',
  'usage_limit_reached',
  'plan_upgraded',
  'plan_downgraded',
  'subscription_cancelled',
  'licence_activated',
  'licence_expiring',
  'account_suspended',
  'security_event'
]

/** Default copy. A Super Admin may override any subject/body via system settings. */
const DEFAULT_TEMPLATES: NotificationTemplates = {
  registration: {
    subject: 'Welcome to {{productName}}',
    body: 'Hello {{name}},\n\nYour {{productName}} workspace "{{organisationName}}" is ready. Sign in any time at {{appUrl}}.\n\nQuestions? Contact {{supportEmail}}.\n\nThe {{productName}} team'
  },
  email_verification: {
    subject: 'Verify your {{productName}} email address',
    body: 'Hello {{name}},\n\nPlease confirm this email address to finish setting up your {{productName}} account.\n\nIf you did not create an account you can ignore this message.'
  },
  subscription_activated: {
    subject: 'Your {{productName}} subscription is active',
    body: 'Hello {{organisationName}},\n\nYour {{planName}} subscription is now active. Amount charged: {{currency}} {{amount}}.\n\nReview billing at {{appUrl}}/account/billing.\n\nThe {{productName}} team'
  },
  payment_success: {
    subject: 'Payment received — {{productName}}',
    body: 'Hello {{organisationName}},\n\nWe received your payment of {{currency}} {{amount}} (reference {{reference}}).\n\nThank you,\nThe {{productName}} team'
  },
  payment_failed: {
    subject: 'Action needed: payment failed — {{productName}}',
    body: 'Hello {{organisationName}},\n\nWe could not complete your payment of {{currency}} {{amount}} (reference {{reference}}). Please try again at {{appUrl}}/account/billing to keep your service active.\n\nThe {{productName}} team'
  },
  renewal_upcoming: {
    subject: 'Your {{productName}} subscription renews soon',
    body: 'Hello {{organisationName}},\n\nYour {{planName}} subscription renews on {{renewalDate}}. No action is needed if you wish to continue.\n\nThe {{productName}} team'
  },
  renewal_success: {
    subject: 'Your {{productName}} subscription has renewed',
    body: 'Hello {{organisationName}},\n\nYour {{planName}} subscription renewed successfully for {{currency}} {{amount}}. Next renewal: {{renewalDate}}.\n\nThe {{productName}} team'
  },
  trial_expiring: {
    subject: 'Your {{productName}} trial ends soon',
    body: 'Hello {{organisationName}},\n\nYour free trial ends on {{trialEndsAt}}. Choose a plan before then to avoid interruption at {{appUrl}}/account/billing.\n\nThe {{productName}} team'
  },
  usage_threshold_warning: {
    subject: 'Usage warning: {{percent}}% of your {{productName}} allowance',
    body: 'Hello {{organisationName}},\n\nYou have used {{percent}}% of your monthly AI allowance on the {{planName}} plan.\n\nReview usage at {{appUrl}}/account/usage.\n\nThe {{productName}} team'
  },
  usage_limit_reached: {
    subject: 'Usage limit reached — {{productName}}',
    body: 'Hello {{organisationName}},\n\nYou have reached 100% of your monthly AI allowance on the {{planName}} plan. Further billable AI executions may be restricted. Billing, account management and support remain available at {{appUrl}}.\n\nThe {{productName}} team'
  },
  plan_upgraded: {
    subject: 'Your {{productName}} plan has been upgraded',
    body: 'Hello {{organisationName}},\n\nYour plan has been upgraded to {{planName}}. The new entitlement takes effect immediately.\n\nThe {{productName}} team'
  },
  plan_downgraded: {
    subject: 'Your {{productName}} plan has changed',
    body: 'Hello {{organisationName}},\n\nYour plan has been changed to {{planName}}. Review the details at {{appUrl}}/account/billing.\n\nThe {{productName}} team'
  },
  subscription_cancelled: {
    subject: 'Your {{productName}} subscription is scheduled to end',
    body: 'Hello {{organisationName}},\n\nYour subscription will end at the close of the current period ({{periodEnd}}). You keep access until then.\n\nWe are sorry to see you go — contact {{supportEmail}} if this was unexpected.\n\nThe {{productName}} team'
  },
  licence_activated: {
    subject: 'A licence was activated — {{productName}}',
    body: 'Hello {{organisationName}},\n\nLicence {{keyPrefix}}… was activated on a new device ({{installationLabel}}). If this was not you, contact {{supportEmail}} immediately.'
  },
  licence_expiring: {
    subject: 'Your {{productName}} licence expires soon',
    body: 'Hello {{organisationName}},\n\nLicence {{keyPrefix}}… expires on {{expiresAt}}. Renew your subscription to keep your devices activated at {{appUrl}}/account/billing.\n\nThe {{productName}} team'
  },
  account_suspended: {
    subject: 'Your {{productName}} account has been suspended',
    body: 'Hello {{organisationName}},\n\nYour account has been suspended. Contact {{supportEmail}} to resolve this.\n\nThe {{productName}} team'
  },
  security_event: {
    subject: 'Security notice — {{productName}}',
    body: 'Hello {{organisationName}},\n\n{{detail}}\n\nIf you did not expect this, contact {{supportEmail}} immediately.\n\nThe {{productName}} team'
  }
}

export type BrandConfig = {
  productName: string
  supportEmail: string
  currency: string
  appUrl: string
}

/** Brand/product details used to render every template. */
export async function getBrandConfig(): Promise<BrandConfig> {
  const rows = await query<{
    value: { productName?: string; supportEmail?: string; currency?: string; billingPortalUrl?: string }
  }>("select value from system_settings where key = 'brand'")
  const value = rows[0]?.value ?? {}
  return {
    productName: value.productName || 'Cyber AI',
    supportEmail: value.supportEmail || 'nyaaba@tgnesolutions.com',
    currency: value.currency || 'GHS',
    appUrl: value.billingPortalUrl || process.env.NEXT_PUBLIC_APP_URL || ''
  }
}

/** Merges Super Admin overrides over the default catalogue. */
export async function getNotificationTemplates(): Promise<NotificationTemplates> {
  const rows = await query<{ value: Partial<NotificationTemplates> }>(
    "select value from system_settings where key = 'notification_templates'"
  )
  const stored = rows[0]?.value ?? {}
  const merged = { ...DEFAULT_TEMPLATES }
  for (const key of NOTIFICATION_EVENTS) {
    const override = stored[key]
    if (override && typeof override.subject === 'string' && typeof override.body === 'string') {
      merged[key] = { subject: override.subject, body: override.body }
    }
  }
  return merged
}

/** Replaces `{{variable}}` tokens, leaving unknown tokens empty. */
export function renderTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => variables[key] ?? '')
}

/** Formats integer minor units (GH₵ pesewas) for display inside templates. */
export function formatMinorAmount(minor: number): string {
  return (Math.round(minor) / 100).toFixed(2)
}

export type NotificationChannel = 'email' | 'in_app'

export type NotifyInput = {
  event: NotificationEvent
  organisationId?: string | null
  userId?: string | null
  /** Explicit recipient. Falls back to the user or organisation owner email. */
  to?: string | null
  channel?: NotificationChannel
  variables?: Record<string, string | number | null | undefined>
}

export type NotifyResult = {
  id: string | null
  status: 'queued' | 'sent' | 'failed' | 'skipped'
  error?: string
}

async function resolveRecipient(input: NotifyInput): Promise<string | null> {
  if (input.to) return input.to
  if (input.userId) {
    const rows = await query<{ email: string }>('select email from users where id = $1 limit 1', [input.userId])
    if (rows[0]?.email) return rows[0].email
  }
  if (input.organisationId) {
    const rows = await query<{ email: string }>(
      `select u.email from memberships m join users u on u.id = m.user_id
        where m.organisation_id = $1 order by m.created_at asc limit 1`,
      [input.organisationId]
    )
    if (rows[0]?.email) return rows[0].email
  }
  return null
}

/** Delivers one email through Resend. Never throws. */
async function deliverEmail(input: {
  to: string
  subject: string
  body: string
}): Promise<{ delivered: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM
  if (!apiKey || !from) return { delivered: false, error: 'email_not_configured' }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        text: input.body,
        reply_to: process.env.EMAIL_REPLY_TO || undefined
      })
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      return { delivered: false, error: `resend_${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}` }
    }
    return { delivered: true }
  } catch (error) {
    return { delivered: false, error: error instanceof Error ? error.message : 'email_error' }
  }
}

/**
 * Renders the event template, records it in `notifications`, and — when the
 * event is an email and delivery is configured — sends it. Best effort: this
 * never throws so a notification problem can never break a billing flow.
 */
export async function notify(input: NotifyInput): Promise<NotifyResult> {
  try {
    const [brand, templates] = await Promise.all([getBrandConfig(), getNotificationTemplates()])
    const template = templates[input.event]
    if (!template) return { id: null, status: 'skipped', error: 'no_template' }

    const variables: Record<string, string> = {
      productName: brand.productName,
      supportEmail: brand.supportEmail,
      appUrl: brand.appUrl,
      currency: brand.currency
    }
    for (const [key, value] of Object.entries(input.variables ?? {})) {
      if (value !== null && value !== undefined) variables[key] = String(value)
    }

    const channel: NotificationChannel = input.channel ?? 'email'
    const subject = renderTemplate(template.subject, variables)
    const body = renderTemplate(template.body, variables)
    const recipient = channel === 'email' ? await resolveRecipient(input) : null

    const inserted = await query<{ id: string }>(
      `insert into notifications (organisation_id, user_id, kind, title, body, channel, status, metadata)
       values ($1, $2, $3, $4, $5, $6, 'queued', $7)
       returning id`,
      [
        input.organisationId ?? null,
        input.userId ?? null,
        input.event,
        subject,
        body,
        channel,
        JSON.stringify({ to: recipient, event: input.event, variables })
      ]
    )
    const id = inserted[0]?.id ?? null
    if (!id) return { id: null, status: 'failed', error: 'insert_failed' }

    if (channel !== 'email') return { id, status: 'queued' }
    if (!recipient) {
      await query("update notifications set error = 'no_recipient' where id = $1", [id])
      return { id, status: 'queued', error: 'no_recipient' }
    }

    const delivery = await deliverEmail({ to: recipient, subject, body })
    if (delivery.delivered) {
      await query("update notifications set status = 'sent', sent_at = now(), error = '' where id = $1", [id])
      return { id, status: 'sent' }
    }
    if (delivery.error === 'email_not_configured') {
      await query('update notifications set error = $2 where id = $1', [id, delivery.error])
      return { id, status: 'queued', error: delivery.error }
    }
    await query("update notifications set status = 'failed', error = $2 where id = $1", [
      id,
      delivery.error ?? 'email_error'
    ])
    return { id, status: 'failed', error: delivery.error }
  } catch (error) {
    console.error('notify failed', input.event, error)
    return { id: null, status: 'failed', error: error instanceof Error ? error.message : 'notify_error' }
  }
}

/** Retries email notifications left `queued` (e.g. before delivery was configured). */
export async function flushQueuedNotifications(limit = 25): Promise<{ attempted: number; sent: number }> {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return { attempted: 0, sent: 0 }
  const rows = await query<{ id: string; title: string; body: string; metadata: { to?: string } }>(
    `select id, title, body, metadata from notifications
      where channel = 'email' and status = 'queued'
      order by created_at asc
      limit $1`,
    [limit]
  )
  let sent = 0
  for (const row of rows) {
    const to = row.metadata?.to
    if (!to) {
      await query("update notifications set error = 'no_recipient' where id = $1", [row.id])
      continue
    }
    const delivery = await deliverEmail({ to, subject: row.title, body: row.body })
    if (delivery.delivered) {
      await query("update notifications set status = 'sent', sent_at = now(), error = '' where id = $1", [row.id])
      sent += 1
    } else {
      await query("update notifications set status = 'failed', error = $2 where id = $1", [
        row.id,
        delivery.error ?? 'email_error'
      ])
    }
  }
  return { attempted: rows.length, sent }
}

async function alreadyNotified(
  organisationId: string,
  kind: NotificationEvent,
  since: Date,
  level?: string
): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `select id from notifications
      where organisation_id = $1 and kind = $2 and created_at >= $3
        and ($4 = '' or metadata->>'level' = $4)
      limit 1`,
    [organisationId, kind, since.toISOString(), level ?? '']
  )
  return rows.length > 0
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000)
}

/**
 * Time-based notifications for the scheduled endpoint: upcoming renewals,
 * expiring trials, expiring licences and usage-threshold warnings. Each is
 * de-duplicated so a customer is not messaged repeatedly for the same event.
 */
export async function runScheduledNotifications(): Promise<Record<string, number>> {
  const result = { renewal_upcoming: 0, trial_expiring: 0, licence_expiring: 0, usage_threshold_warning: 0, usage_limit_reached: 0 }

  // Upcoming renewals (next 7 days, not already cancelled).
  const renewals = await query<{ organisation_id: string; plan_name: string; current_period_end: string }>(
    `select s.organisation_id, p.name as plan_name, s.current_period_end
       from subscriptions s join plans p on p.id = s.plan_id
      where s.status = 'active' and s.cancel_at_period_end = false
        and s.current_period_end is not null
        and s.current_period_end > now()
        and s.current_period_end <= now() + interval '7 days'`
  )
  for (const row of renewals) {
    if (await alreadyNotified(row.organisation_id, 'renewal_upcoming', daysAgo(30))) continue
    await notify({
      event: 'renewal_upcoming',
      organisationId: row.organisation_id,
      variables: { planName: row.plan_name, renewalDate: new Date(row.current_period_end).toLocaleDateString() }
    })
    result.renewal_upcoming += 1
  }

  // Trials ending in the next 3 days.
  const trials = await query<{ organisation_id: string; plan_name: string; trial_ends_at: string }>(
    `select s.organisation_id, p.name as plan_name, s.trial_ends_at
       from subscriptions s join plans p on p.id = s.plan_id
      where s.status = 'trialing' and s.trial_ends_at is not null
        and s.trial_ends_at > now()
        and s.trial_ends_at <= now() + interval '3 days'`
  )
  for (const row of trials) {
    if (await alreadyNotified(row.organisation_id, 'trial_expiring', daysAgo(7))) continue
    await notify({
      event: 'trial_expiring',
      organisationId: row.organisation_id,
      variables: { planName: row.plan_name, trialEndsAt: new Date(row.trial_ends_at).toLocaleDateString() }
    })
    result.trial_expiring += 1
  }

  // Licences expiring in the next 7 days. Never includes the secret key.
  const licences = await query<{ organisation_id: string; key_prefix: string; expires_at: string }>(
    `select organisation_id, key_prefix, expires_at
       from licenses
      where status = 'active' and expires_at is not null
        and expires_at > now()
        and expires_at <= now() + interval '7 days'`
  )
  for (const row of licences) {
    if (await alreadyNotified(row.organisation_id, 'licence_expiring', daysAgo(14))) continue
    await notify({
      event: 'licence_expiring',
      organisationId: row.organisation_id,
      variables: { keyPrefix: row.key_prefix, expiresAt: new Date(row.expires_at).toLocaleDateString() }
    })
    result.licence_expiring += 1
  }

  // Usage-threshold warnings (70 / 85 / 100%). One message per level per month.
  const subs = await query<{ organisation_id: string; plan_code: string; plan_name: string }>(
    `select s.organisation_id, p.code as plan_code, p.name as plan_name
       from subscriptions s join plans p on p.id = s.plan_id
      where s.status in ('active','trialing')`
  )
  for (const row of subs) {
    const overview = await getUsageOverview(row.organisation_id, { planCode: row.plan_code })
    const level = overview.thresholdLevel
    const percent = overview.tokenAllowancePercent
    if (percent === null || level === 'unknown' || level === 'ok') continue
    const monthStart = new Date(overview.period.start)
    const isCritical = level === 'critical'
    const event: NotificationEvent = isCritical ? 'usage_limit_reached' : 'usage_threshold_warning'
    if (await alreadyNotified(row.organisation_id, event, monthStart, level)) continue
    await notify({
      event,
      organisationId: row.organisation_id,
      variables: { planName: row.plan_name, percent, level }
    })
    if (isCritical) result.usage_limit_reached += 1
    else result.usage_threshold_warning += 1
  }

  return result
}
