'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** Spec §10 customer account portal main navigation. */
const SECTIONS = [
  { href: '/account', label: 'Overview' },
  { href: '/account/workforce', label: 'AI Workforce' },
  { href: '/account/subscription', label: 'Subscription' },
  { href: '/account/billing', label: 'Billing' },
  { href: '/account/usage', label: 'Usage' },
  { href: '/account/integrations', label: 'Integrations' },
  { href: '/account/team', label: 'Team Members' },
  { href: '/account/workspaces', label: 'Workspaces' },
  { href: '/account/licences', label: 'Licences' },
  { href: '/account/notifications', label: 'Notifications' },
  { href: '/account/support', label: 'Support' },
  { href: '/account/settings', label: 'Settings' }
]

export function AccountNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const pathname = usePathname()
  return (
    <nav className="account-nav">
      {isAdmin ? (
        <Link href="/admin" className="admin-nav-jump">
          Admin console
        </Link>
      ) : null}
      {SECTIONS.map((section) => {
        const active =
          section.href === '/account'
            ? pathname === '/account'
            : pathname === section.href || pathname.startsWith(`${section.href}/`)
        return (
          <Link key={section.href} href={section.href} className={active ? 'active' : undefined}>
            {section.label}
          </Link>
        )
      })}
    </nav>
  )
}
