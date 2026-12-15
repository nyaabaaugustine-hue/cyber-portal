'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** Spec §11 Super Admin dashboard modules. */
const SECTIONS = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/customers', label: 'Customers' },
  { href: '/admin/plans', label: 'Plans' },
  { href: '/admin/licences', label: 'Licences' },
  { href: '/admin/payments', label: 'Payments' },
  { href: '/admin/promotions', label: 'Promotions' },
  { href: '/admin/costs', label: 'AI Costs' },
  { href: '/admin/settings', label: 'Configuration' }
]

export function AdminNav() {
  const pathname = usePathname()
  return (
    <nav className="account-nav">
      {SECTIONS.map((section) => {
        const active =
          section.href === '/admin'
            ? pathname === '/admin'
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
