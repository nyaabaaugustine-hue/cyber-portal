'use client'

import { useEffect, useState } from 'react'

export function ThemeToggle() {
  const [dark, setDark] = useState(false)

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'))
  }, [])

  function toggle() {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    try {
      localStorage.setItem('cyber-theme', next ? 'dark' : 'light')
    } catch {
      // storage unavailable
    }
  }

  return (
    <button type="button" className="btn secondary" onClick={toggle} style={{ padding: '6px 10px' }}>
      {dark ? 'Light mode' : 'Dark mode'}
    </button>
  )
}
