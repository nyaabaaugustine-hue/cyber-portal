'use client'

import { useEffect, useState } from 'react'
import { productMedia, type ProductMedia } from '@/lib/product-media'

export default function ProductCarousel({
  items = productMedia,
  interval = 4000,
  showCaption = true
}: {
  items?: ProductMedia[]
  interval?: number
  showCaption?: boolean
}) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused || items.length <= 1) return
    const id = setInterval(() => setIndex((i) => (i + 1) % items.length), interval)
    return () => clearInterval(id)
  }, [paused, items.length, interval])

  const go = (dir: number) => setIndex((i) => (i + dir + items.length) % items.length)

  const current = items[index]

  return (
    <div
      className="product-carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="product-carousel-viewport">
        <img
          key={current.src}
          src={current.src}
          alt={current.title}
          className="product-carousel-image"
          loading="lazy"
        />
      </div>
      <div className="product-carousel-bar">
        <button type="button" className="product-carousel-nav" onClick={() => go(-1)} aria-label="Previous">
          ‹
        </button>
        <div className="product-carousel-meta">
          <strong>{current.title}</strong>
          {showCaption && <span>{current.caption}</span>}
        </div>
        <button type="button" className="product-carousel-nav" onClick={() => go(1)} aria-label="Next">
          ›
        </button>
      </div>
      <div className="product-carousel-dots" role="tablist" aria-label="Slides">
        {items.map((item, i) => (
          <button
            key={item.src}
            type="button"
            className={`product-carousel-dot${i === index ? ' active' : ''}`}
            onClick={() => setIndex(i)}
            aria-label={item.title}
            aria-selected={i === index}
          />
        ))}
      </div>
    </div>
  )
}