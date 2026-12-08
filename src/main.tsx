import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, applyTheme, type SiteData } from './lib'
import { Icon } from './icons'
import './styles.css'

/* ------------------------------ اللايت بوكس ------------------------------- */

function Lightbox({ shots, index, onClose, onMove }: {
  shots: string[]
  index: number
  onClose: () => void
  onMove: (delta: number) => void
}) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const url = shots[index]

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowLeft') onMove(1)
      if (event.key === 'ArrowRight') onMove(-1)
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [onClose, onMove])

  useEffect(() => {
    ;[shots[index + 1], shots[index - 1]].forEach((next) => {
      if (next) new Image().src = next
    })
  }, [index, shots])

  if (!url) return null

  return (
    <div
      className="lb"
      role="dialog"
      aria-modal="true"
      aria-label="عرض الصورة"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onTouchStart={(event) => {
        start.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
      }}
      onTouchEnd={(event) => {
        const init = start.current
        start.current = null
        if (!init || !event.changedTouches.length) return
        const dx = event.changedTouches[0].clientX - init.x
        const dy = event.changedTouches[0].clientY - init.y
        if (Math.abs(dx) > 55 && Math.abs(dy) < 90) onMove(dx > 0 ? -1 : 1)
        else if (dy > 110) onClose()
      }}
    >
      <button className="lb-btn lb-close" onClick={onClose} aria-label="إغلاق">
        <Icon name="close" size={20} />
      </button>
      {shots.length > 1 && (
        <>
          <button className="lb-btn lb-prev" onClick={() => onMove(-1)} aria-label="السابق">
            <Icon name="chevron" size={20} />
          </button>
          <button className="lb-btn lb-next" onClick={() => onMove(1)} aria-label="التالي">
            <Icon name="chevron" size={20} />
          </button>
        </>
      )}
      <figure className="lb-figure">
        <img className="lb-img" src={url} alt="" />
        <div className="lb-count">
          {index + 1} / {shots.length}
        </div>
      </figure>
    </div>
  )
}

/* ------------------------------ الصفحة ------------------------------------ */

function App() {
  const [data, setData] = useState<SiteData | null>(null)
  const [error, setError] = useState('')
  const [index, setIndex] = useState<number | null>(null)

  useEffect(() => {
    api<SiteData>('/api/site')
      .then((result) => {
        setData(result)
        applyTheme(result.shop)
        document.title = result.shop.seo_title || result.shop.name
        const meta = document.querySelector('meta[name="description"]')
        if (meta && result.shop.seo_description) meta.setAttribute('content', result.shop.seo_description)
        const theme = document.querySelector('meta[name="theme-color"]')
        if (theme) theme.setAttribute('content', result.shop.accent_color)
      })
      .catch((err) => setError(err.message))
  }, [])

  // صور المنتجات الظاهرة فقط — بدون أسماء أو تصنيفات
  const shots = useMemo(
    () =>
      (data?.products || [])
        .filter((product) => product.visible !== 0 && product.image_url)
        .map((product) => product.image_url),
    [data],
  )

  if (error) {
    return (
      <div className="page">
        <div className="wrap" style={{ paddingBlock: 60 }}>
          <div className="empty-card">
            <strong>الصفحة مش راضية تفتح</strong>
            {error}
            <br />
            جرّب تحديث الصفحة، ولو المشكلة مستمرة راجع لوحة التحكم.
          </div>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="page">
        <div className="wrap" style={{ paddingBlock: 36 }}>
          <div className="brand-inner">
            <div className="skel" style={{ width: 92, height: 92, borderRadius: '50%' }} />
            <div className="skel" style={{ width: 180, height: 26 }} />
          </div>
          <div className="catalog" style={{ marginTop: 26 }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div className="skel" key={i} style={{ aspectRatio: '1 / 1', height: 'auto' }} />
            ))}
          </div>
        </div>
      </div>
    )
  }

  const { shop } = data

  return (
    <div className="page">
      <div className="grain" />

      <header className="brand-head">
        <div className="wrap brand-inner">
          <img className="brand-logo" src={shop.logo_url || '/logo.webp'} alt={`لوجو ${shop.name}`} />
          <h1 className="brand-name">{shop.name}</h1>
        </div>
      </header>

      <main className="wrap">
        {shots.length === 0 ? (
          <div className="empty-card" style={{ marginBottom: 40 }}>
            <strong>لسه مفيش منتجات بصور</strong>
            ضيف صور المنتجات من لوحة التحكم وهتظهر هنا.
          </div>
        ) : (
          <div className="catalog">
            {shots.map((url, i) => (
              <button key={url + i} className="shot" onClick={() => setIndex(i)} aria-label="تكبير الصورة">
                <img src={url} alt="" loading={i < 6 ? 'eager' : 'lazy'} decoding="async" />
              </button>
            ))}
          </div>
        )}
      </main>

      {index !== null && (
        <Lightbox
          shots={shots}
          index={index}
          onClose={() => setIndex(null)}
          onMove={(delta) =>
            setIndex((current) => {
              if (current === null) return current
              const next = current + delta
              if (next < 0) return shots.length - 1
              if (next >= shots.length) return 0
              return next
            })
          }
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
