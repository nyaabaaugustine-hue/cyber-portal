import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { hashPassword } from '@/lib/crypto'
import { createSession } from '@/lib/auth'
import { notify } from '@/lib/notifications'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  let body: { email?: string; password?: string; name?: string; businessName?: string; industry?: string; country?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const email = (body.email ?? '').trim().toLowerCase()
  const password = body.password ?? ''
  const businessName = (body.businessName ?? '').trim()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'invalid_email' }, { status: 400 })
  if (password.length < 8) return NextResponse.json({ error: 'password_too_short' }, { status: 400 })
  if (!businessName) return NextResponse.json({ error: 'business_name_required' }, { status: 400 })

  const client = await db().connect()
  try {
    await client.query('begin')
    const userRes = await client.query<{ id: string }>(
      `insert into users (email, password_hash, name) values ($1, $2, $3) returning id`,
      [email, hashPassword(password), (body.name ?? '').trim().slice(0, 120)]
    )
    const userId = userRes.rows[0].id
    const orgRes = await client.query<{ id: string }>(
      `insert into organisations (name, industry, country) values ($1, $2, $3) returning id`,
      [businessName.slice(0, 160), (body.industry ?? '').slice(0, 80), (body.country ?? '').slice(0, 80)]
    )
    const organisationId = orgRes.rows[0].id
    await client.query(
      `insert into memberships (user_id, organisation_id, role) values ($1, $2, 'owner')`,
      [userId, organisationId]
    )
    await client.query('commit')
    await createSession(userId)
    await notify({
      event: 'registration',
      organisationId,
      userId,
      to: email,
      variables: { name: (body.name ?? '').trim() || 'there', organisationName: businessName }
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    try {
      await client.query('rollback')
    } catch {
      // no open transaction
    }
    const code = (error as { code?: string }).code
    if (code === '23505') return NextResponse.json({ error: 'email_in_use' }, { status: 409 })
    console.error('auth.register failed', error)
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  } finally {
    client.release()
  }
}
