import { NextResponse } from 'next/server'
import { db, query } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import {
  addOrganisationNote,
  generateLicenceKey,
  savePlanEntitlements,
  savePlanPricing,
  saveSystemSetting,
  setUserPlatformRole,
  writeAudit,
  type PlanEntitlementRow
} from '@/lib/admin'
import { notify } from '@/lib/notifications'

export const runtime = 'nodejs'

type Body = {
  action?: string
  userId?: string
  role?: string
  licenceId?: string
  organisationId?: string
  organisationName?: string
  billingEmail?: string
  planCode?: string
  interval?: string
  validityDays?: number
  maxInstallations?: number
  days?: number
  status?: string
  body?: string
  planId?: string
  monthlyPriceMinor?: number
  annualPriceMinor?: number
  trialDays?: number | null
  entitlements?: PlanEntitlementRow[]
  coupon?: {
    id?: string
    code?: string
    description?: string
    discountType?: string
    discountValue?: number
    currency?: string
    startsAt?: string | null
    endsAt?: string | null
    maxRedemptions?: number | null
    maxPerOrganisation?: number
    planCodes?: string[]
    active?: boolean
  }
  couponId?: string
  active?: boolean
  key?: string
  value?: unknown
  paymentId?: string
  reason?: string
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user || !user.is_admin) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  let body: Body
  try {
    body = (await request.json()) as Body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  const licenceId = body.licenceId ?? ''
  const days = Math.min(Math.max(Number(body.days ?? 0), 0), 3650)

  try {
    switch (body.action) {
      // ---- Licences (spec §11.D) ----
      case 'suspendLicence':
        await query("update licenses set status = 'suspended', updated_at = now() where id = $1", [licenceId])
        break
      case 'revokeLicence': {
        const revoked = await query<{ organisation_id: string; key_prefix: string }>(
          `update licenses set status = 'revoked', revoked_at = now(), updated_at = now()
            where id = $1
            returning organisation_id, key_prefix`,
          [licenceId]
        )
        if (revoked[0]) {
          await notify({
            event: 'security_event',
            organisationId: revoked[0].organisation_id,
            variables: { detail: `Licence ${revoked[0].key_prefix}… was revoked by an administrator.` }
          })
        }
        break
      }
      case 'activateLicence':
        await query("update licenses set status = 'active', updated_at = now() where id = $1", [licenceId])
        break
      case 'extendLicence':
        await query(
          "update licenses set expires_at = greatest(coalesce(expires_at, now()), now()) + ($2::int * interval '1 day'), updated_at = now() where id = $1",
          [licenceId, days]
        )
        break
      case 'resetInstallations': {
        const client = await db().connect()
        try {
          await client.query('begin')
          await client.query(
            'update installations set revoked_at = now() where license_id = $1 and revoked_at is null',
            [licenceId]
          )
          await client.query(
            'update refresh_tokens set revoked_at = now() where installation_id in (select id from installations where license_id = $1)',
            [licenceId]
          )
          await client.query('commit')
        } catch (error) {
          await client.query('rollback')
          throw error
        } finally {
          client.release()
        }
        break
      }

      // ---- Subscription / plan change (spec §11.B) ----
      case 'changeSubscriptionPlan': {
        if (!body.organisationId || !body.planCode) {
          return NextResponse.json({ error: 'organisation_and_plan_required' }, { status: 400 })
        }
        const planRows = await query<{ id: string; name: string; monthly_price_minor: number }>(
          'select id, name, monthly_price_minor from plans where code = $1 limit 1',
          [body.planCode]
        )
        const newPlan = planRows[0]
        if (!newPlan) return NextResponse.json({ error: 'plan_not_found' }, { status: 404 })
        const subRows = await query<{ id: string; plan_id: string }>(
          "select id, plan_id from subscriptions where organisation_id = $1 and status = 'active' limit 1",
          [body.organisationId]
        )
        const sub = subRows[0]
        if (!sub) return NextResponse.json({ error: 'no_active_subscription' }, { status: 404 })
        const oldPlanRows = await query<{ monthly_price_minor: number }>(
          'select monthly_price_minor from plans where id = $1',
          [sub.plan_id]
        )
        const previousPriceMinor = oldPlanRows[0]?.monthly_price_minor ?? 0
        await query('update subscriptions set plan_id = $2, updated_at = now() where id = $1', [
          sub.id,
          newPlan.id
        ])
        await query(
          `insert into subscription_events (subscription_id, organisation_id, event_type, actor_id, metadata)
           values ($1, $2, 'plan_changed_by_admin', $3, $4)`,
          [sub.id, body.organisationId, user.id, JSON.stringify({ toPlan: body.planCode, fromPlanId: sub.plan_id })]
        )
        await notify({
          event: newPlan.monthly_price_minor >= previousPriceMinor ? 'plan_upgraded' : 'plan_downgraded',
          organisationId: body.organisationId,
          variables: { planName: newPlan.name }
        })
        break
      }

      // ---- Customer management (spec §11.B) ----
      case 'setOrganisationStatus': {
        const status = body.status ?? ''
        if (!body.organisationId || !['active', 'suspended', 'closed'].includes(status)) {
          return NextResponse.json({ error: 'invalid_status' }, { status: 400 })
        }
        await query('update organisations set status = $2, updated_at = now() where id = $1', [
          body.organisationId,
          status
        ])
        if (status === 'suspended') {
          await notify({ event: 'account_suspended', organisationId: body.organisationId })
        }
        break
      }
      case 'addOrganisationNote': {
        const note = (body.body ?? '').trim()
        if (!body.organisationId || !note) {
          return NextResponse.json({ error: 'note_required' }, { status: 400 })
        }
        await addOrganisationNote({ organisationId: body.organisationId, authorId: user.id, body: note })
        return NextResponse.json({ ok: true })
      }

      // ---- Plan management (spec §11.C) ----
      case 'savePlanPricing': {
        if (!body.planId) return NextResponse.json({ error: 'plan_required' }, { status: 400 })
        const result = await savePlanPricing({
          actorId: user.id,
          planId: body.planId,
          monthlyPriceMinor: Math.max(0, Math.round(Number(body.monthlyPriceMinor ?? 0))),
          annualPriceMinor: Math.max(0, Math.round(Number(body.annualPriceMinor ?? 0))),
          trialDays: body.trialDays ?? null
        })
        if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 404 })
        return NextResponse.json({ ok: true, version: result.version ?? null })
      }
      case 'savePlanEntitlements': {
        if (!body.planId || !Array.isArray(body.entitlements)) {
          return NextResponse.json({ error: 'plan_and_entitlements_required' }, { status: 400 })
        }
        await savePlanEntitlements({ actorId: user.id, planId: body.planId, entitlements: body.entitlements })
        return NextResponse.json({ ok: true })
      }

      // ---- Promotions (spec §11.F) ----
      case 'saveCoupon': {
        const coupon = body.coupon
        const code = (coupon?.code ?? '').trim().toUpperCase()
        if (!coupon || !code) return NextResponse.json({ error: 'coupon_code_required' }, { status: 400 })
        const discountType = coupon.discountType === 'fixed' ? 'fixed' : 'percent'
        const discountValue = Math.max(0, Math.round(Number(coupon.discountValue ?? 0)))
        await query(
          `insert into coupons
             (code, description, discount_type, discount_value, currency, starts_at, ends_at,
              max_redemptions, max_per_organisation, plan_codes, active)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           on conflict (code) do update set
             description = excluded.description,
             discount_type = excluded.discount_type,
             discount_value = excluded.discount_value,
             currency = excluded.currency,
             starts_at = excluded.starts_at,
             ends_at = excluded.ends_at,
             max_redemptions = excluded.max_redemptions,
             max_per_organisation = excluded.max_per_organisation,
             plan_codes = excluded.plan_codes,
             active = excluded.active,
             updated_at = now()`,
          [
            code,
            (coupon.description ?? '').slice(0, 240),
            discountType,
            discountValue,
            coupon.currency ?? 'GHS',
            coupon.startsAt || null,
            coupon.endsAt || null,
            coupon.maxRedemptions ?? null,
            Math.max(1, Math.round(Number(coupon.maxPerOrganisation ?? 1))),
            JSON.stringify(coupon.planCodes ?? []),
            coupon.active !== false
          ]
        )
        break
      }
      case 'setCouponActive': {
        if (!body.couponId) return NextResponse.json({ error: 'coupon_required' }, { status: 400 })
        await query('update coupons set active = $2, updated_at = now() where id = $1', [
          body.couponId,
          body.active !== false
        ])
        break
      }

      // ---- System configuration (spec §11.H) ----
      case 'saveSetting': {
        if (!body.key) return NextResponse.json({ error: 'setting_key_required' }, { status: 400 })
        await saveSystemSetting({ actorId: user.id, key: body.key, value: body.value ?? {} })
        return NextResponse.json({ ok: true })
      }

      // ---- Payment administration (spec §11.E) ----
      case 'markPaymentExceptional': {
        const reason = (body.reason ?? '').trim()
        if (!body.paymentId || reason.length < 5) {
          return NextResponse.json({ error: 'payment_and_reason_required' }, { status: 400 })
        }
        const client = await db().connect()
        try {
          await client.query('begin')
          const payRes = await client.query<{ id: string; status: string }>(
            'select id, status from payments where id = $1 for update',
            [body.paymentId]
          )
          const payment = payRes.rows[0]
          if (!payment) {
            await client.query('rollback')
            return NextResponse.json({ error: 'payment_not_found' }, { status: 404 })
          }
          if (payment.status !== 'success') {
            await client.query(
              `update payments
                  set status = 'success', paid_at = coalesce(paid_at, now()),
                      gateway_response = 'manual_exception', updated_at = now()
                where id = $1`,
              [body.paymentId]
            )
            await client.query(
              `insert into payment_events (provider, event_key, event_type, payload, processed_at)
               values ('manual', $1, 'manual_exception', $2, now())
               on conflict (event_key) do nothing`,
              [
                `manual-exception:${body.paymentId}`,
                JSON.stringify({ reason, actorId: user.id, at: new Date().toISOString() })
              ]
            )
            await client.query(
              `insert into audit_logs (actor_id, action, target, metadata)
               values ($1, 'admin.paymentManualException', $2, $3)`,
              [user.id, body.paymentId, JSON.stringify({ reason })]
            )
          }
          await client.query('commit')
        } catch (error) {
          await client.query('rollback')
          throw error
        } finally {
          client.release()
        }
        return NextResponse.json({ ok: true })
      }

      // ---- Platform users & roles (admin) ----
      case 'setUserRole': {
        if (!body.userId || !body.role) return NextResponse.json({ error: 'user_and_role_required' }, { status: 400 })
        const result = await setUserPlatformRole({ actorId: user.id, actorRole: user.platform_role, userId: body.userId, role: body.role })
        if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 400 })
        return NextResponse.json({ ok: true })
      }

      // ---- Licence key generation (admin) ----
      case 'generateLicenceKey': {
        const planCode = (body.planCode ?? '').trim()
        if (!planCode) return NextResponse.json({ error: 'plan_required' }, { status: 400 })
        try {
          const result = await generateLicenceKey({
            actorId: user.id,
            organisationId: body.organisationId,
            organisationName: body.organisationName,
            billingEmail: body.billingEmail,
            planCode,
            interval: body.interval === 'annual' ? 'annual' : 'monthly',
            validityDays: body.validityDays,
            maxInstallations: body.maxInstallations
          })
          return NextResponse.json({ ok: true, ...result })
        } catch (error) {
          return NextResponse.json(
            { error: error instanceof Error ? error.message : 'generation_failed' },
            { status: 400 }
          )
        }
      }

      default:
        return NextResponse.json({ error: 'unknown_action' }, { status: 400 })
    }
  } catch (error) {
    return NextResponse.json(
      { error: 'action_failed', detail: error instanceof Error ? error.message : 'unknown' },
      { status: 500 }
    )
  }

  // Licence/coupon/config actions above that did not return early are audited here.
  if (body.action && !['addOrganisationNote', 'savePlanPricing', 'savePlanEntitlements', 'saveSetting', 'markPaymentExceptional'].includes(body.action)) {
    await writeAudit({
      actorId: user.id,
      organisationId: body.organisationId ?? null,
      action: `admin.${body.action}`,
      target: licenceId || body.organisationId || body.couponId || '',
      metadata: { ...body }
    })
  }
  return NextResponse.json({ ok: true })
}
