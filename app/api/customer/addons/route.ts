import { NextResponse } from 'next/server'
import { getCurrentUser, getMembership } from '@/lib/auth'
import { listAddOns, listOrganisationAddOns } from '@/lib/billing'

export const runtime = 'nodejs'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const membership = await getMembership(user.id)
  if (!membership) return NextResponse.json({ error: 'no_workspace' }, { status: 400 })

  const [catalogue, owned] = await Promise.all([
    listAddOns(),
    listOrganisationAddOns(membership.organisation_id)
  ])
  return NextResponse.json({ catalogue, owned })
}
