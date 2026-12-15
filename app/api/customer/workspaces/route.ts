import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { requireCapability, EntitlementError } from '@/lib/entitlements'

export const runtime = 'nodejs'

const MANAGE_ROLES = ['owner', 'admin']

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** Creates a business workspace, enforcing the plan quota. */
export async function POST(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })
  if (!MANAGE_ROLES.includes(membership.role)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  let body: { name?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }
  const name = (body.name ?? '').trim()
  if (!name) return NextResponse.json({ error: 'name_required' }, { status: 400 })
  const slug = slugify(name)
  if (!slug) return NextResponse.json({ error: 'invalid_name' }, { status: 400 })

  try {
    await requireCapability(membership.organisation_id, 'workspaces')
  } catch (error) {
    if (error instanceof EntitlementError) {
      return NextResponse.json({ error: 'limit_reached', reason: error.code }, { status: 403 })
    }
    throw error
  }

  try {
    await query(
      `insert into workspaces (organisation_id, name, slug) values ($1, $2, $3)`,
      [membership.organisation_id, name.slice(0, 120), slug]
    )
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return NextResponse.json({ error: 'workspace_exists' }, { status: 409 })
    }
    throw error
  }

  await query(
    `insert into audit_logs (organisation_id, actor_id, action, target)
     values ($1, $2, 'workspace.created', $3)`,
    [membership.organisation_id, user.id, slug]
  )
  return NextResponse.json({ ok: true })
}
