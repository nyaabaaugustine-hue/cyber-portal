import type { ReactNode } from 'react'
import '../globals.css'

export default function EmbedLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head />
      <body style={{ margin: 0, background: 'transparent' }}>{children}</body>
    </html>
  )
}
