import { NextResponse } from 'next/server'
import { flushQueuedNotifications, runScheduledNotifications } from '@/lib/notifications'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Scheduled notifications (spec §17): upcoming renewals, expiring trials and
 * licences, usage-threshold warnings, plus a flush of any queued emails. Call
 * this from a scheduler (e.g. Vercel Cron) with `Authorization: Bearer <CRON_SECRET>`.
 */
function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  return (request.headers.get('authorization') ?? '') === `Bearer ${secret}`
}

async function handle(request: Request): Promise<Response> {
  if (!authorised(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const scheduled = await runScheduledNotifications()
  const flushed = await flushQueuedNotifications()
  return NextResponse.json({ ok: true, scheduled, flushed })
}

export async function GET(request: Request): Promise<Response> {
  return handle(request)
}

export async function POST(request: Request): Promise<Response> {
  return handle(request)
}
