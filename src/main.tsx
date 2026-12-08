import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import QRCode from 'qrcode'
import {
  api,
  applyTheme,
  hoursSummary,
  isOpenNow,
  mapsLink,
  parseHours,
  phoneLink,
  whatsappLink,
  type Album,
  type Branch,
  type Category,
  type Photo,
  type Product,
  type Shop,
  type SiteData,
} from './lib'
import { Icon } from './icons'
import './styles.css'

type Shot = { url: string; caption: string }

/* ------------------------------ اللايت بوكس ------------------------------- */

function Lightbox({ shots, index, onClose, onMove }: {
  shots: Shot[]
  index: number
  onClose: () => void
  onMove: (delta: number) => void
}) {
  const [scale, setScale] = useState(1)
  const start = useRef<{ x: number; y: number; dist: number; scale: number } | null>(null)
  const item = shots[index]

  useEffect(() => setScale(1), [index])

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
    ;[shots[index + 1], shots[index - 1]].forEach((shot) => {
      if (shot?.url) {
        const img = new Image()
        img.src = shot.url
      }
    })
  }, [index, shots])

  if (!item) return null

  const distance = (touches: React.TouchList) =>
    Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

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
        if (event.touches.length === 2) {
          start.current = { x: 0, y: 0, dist: distance(event.touches), scale }
        } else {
          start.current = { x: event.touches[0].clientX, y: event.touches[0].clientY, dist: 0, scale }
        }
      }}
      onTouchMove={(event) => {
        if (event.touches.length === 2 && start.current?.dist) {
          setScale(Math.min(3, Math.max(1, (start.current.scale * distance(event.touches)) / start.current.dist)))
        }
      }}
      onTouchEnd={(event) => {
        const init = start.current
        start.current = null
        if (!init || scale > 1 || !event.changedTouches.length) return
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
        <img
          className="lb-img"
          src={item.url}
          alt={item.caption || 'صورة من طيور الرشيدي'}
          style={{ transform: `scale(${scale})`, cursor: scale > 1 ? 'grab' : 'zoom-in' }}
          onDoubleClick={() => setScale((value) => (value > 1 ? 1 : 2))}
        />
        {item.caption && <figcaption className="lb-cap">{item.caption}</figcaption>}
        <div className="lb-count">
          {index + 1} / {shots.length}
        </div>
      </figure>
    </div>
  )
}

/* ------------------------------ شيت الفروع -------------------------------- */

function BranchSheet({ mode, shop, branches, onClose }: {
  mode: 'call' | 'whatsapp'
  shop: Shop
  branches: Branch[]
  onClose: () => void
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sheet-backdrop" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={mode === 'call' ? 'اختار الفرع للاتصال' : 'اختار الفرع للواتساب'}>
        <div className="sheet-head">
          <h3>{mode === 'call' ? 'اتصل بأي فرع' : 'كلّمنا على واتساب'}</h3>
          <button className="lb-btn" style={{ position: 'static', width: 38, height: 38 }} onClick={onClose} aria-label="إغلاق">
            <Icon name="close" size={17} />
          </button>
        </div>
        <p className="hint">اختار الفرع الأقرب لك وهنرد عليك فوراً.</p>

        {branches.length === 0 && (
          <a
            className="sheet-option"
            href={mode === 'call' ? phoneLink(shop.main_phone) : whatsappLink(shop.main_whatsapp, 'السلام عليكم، عايز أستفسر عن منتجاتكم')}
          >
            <span className="ic">
              <Icon name={mode === 'call' ? 'phone' : 'whatsapp'} />
            </span>
            <span>
              {shop.name}
              <span className="sub">{mode === 'call' ? shop.main_phone : 'واتساب الرئيسي'}</span>
            </span>
          </a>
        )}

        {branches.map((branch) => {
          const href =
            mode === 'call'
              ? phoneLink(branch.phone)
              : whatsappLink(branch.whatsapp || branch.phone, `السلام عليكم، عايز أستفسر عن ${shop.name}`)
          return (
            <a className="sheet-option" key={branch.id} href={href}>
              <span className="ic">
                <Icon name={mode === 'call' ? 'phone' : 'whatsapp'} />
              </span>
              <span>
                {branch.name}
                <span className="sub">{mode === 'call' ? branch.phone || 'بدون رقم' : 'واتساب الفرع'}</span>
              </span>
            </a>
          )
        })}

        <button className="sheet-cancel" onClick={onClose}>
          إلغاء
        </button>
      </div>
    </div>
  )
}

/* ------------------------------ الأجزاء ----------------------------------- */

function ProductCard({ product, index, onOpen }: { product: Product; index: number; onOpen: () => void }) {
  const [loaded, setLoaded] = useState(false)
  const [broken, setBroken] = useState(false)
  const hasImage = Boolean(product.image_url) && !broken

  return (
    <button
      className={`pcard reveal${hasImage ? '' : ' pcard--text'}`}
      style={{ animationDelay: `${Math.min(index, 12) * 28}ms` }}
      onClick={() => hasImage && onOpen()}
      aria-label={hasImage ? `تكبير صورة ${product.name}` : product.name}
    >
      <span className="pcard-media">
        {hasImage ? (
          <img
            src={product.image_url}
            alt={product.name}
            loading={index < 6 ? 'eager' : 'lazy'}
            decoding="async"
            className={loaded ? '' : 'is-loading'}
            onLoad={() => setLoaded(true)}
            onError={() => setBroken(true)}
          />
        ) : (
          <span className="pcard-fallback" aria-hidden="true">
            <span className="mono">{product.name.trim().slice(0, 1)}</span>
          </span>
        )}
      </span>
      <span className="pcard-body">
        <span className="pcard-name">{product.name}</span>
        {product.description && <span className="pcard-desc">{product.description}</span>}
      </span>
    </button>
  )
}

function subtreeIds(categories: Category[], id: number) {
  const ids = [id]
  let added = true
  while (added) {
    added = false
    for (const cat of categories) {
      if (cat.parent_id && ids.includes(Number(cat.parent_id)) && !ids.includes(cat.id)) {
        ids.push(cat.id)
        added = true
      }
    }
  }
  return ids
}

/* ------------------------------ الصفحة ------------------------------------ */

function App() {
  const [data, setData] = useState<SiteData | null>(null)
  const [error, setError] = useState('')
  const [sheet, setSheet] = useState<'call' | 'whatsapp' | null>(null)
  const [cat, setCat] = useState<number | 'all'>('all')
  const [sub, setSub] = useState<number | null>(null)
  const [shots, setShots] = useState<{ list: Shot[]; index: number } | null>(null)
  const [path, setPath] = useState<number[]>([])
  const [copied, setCopied] = useState('')
  const [qr, setQr] = useState('')
  const [active, setActive] = useState('')
  const qrRef = useRef<HTMLCanvasElement>(null)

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

  useEffect(() => {
    if (!data) return
    QRCode.toDataURL(data.shop.qr_url?.trim() || location.origin + '/', {
      margin: 1,
      width: 480,
      color: { dark: data.shop.accent_color || '#b3202a', light: '#fffdf8' },
    })
      .then(setQr)
      .catch(() => setQr(''))
  }, [data])

  useEffect(() => {
    if (!data) return
    const ids = ['products', 'branches', 'gallery', 'links']
    const sections = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[]
    if (!sections.length) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)
        if (visible[0]) setActive(visible[0].target.id)
      },
      { rootMargin: '-72px 0px -60% 0px', threshold: [0.05, 0.3, 0.6] },
    )
    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [data])

  const categories = data?.categories || []
  const products = useMemo(() => (data?.products || []).filter((p) => p.visible !== 0), [data])
  const albums = useMemo(() => (data?.albums || []).filter((a) => a.visible !== 0), [data])
  const photos = data?.photos || []

  const topCategories = categories.filter((c) => !c.parent_id)
  const subCategories = cat === 'all' ? [] : categories.filter((c) => Number(c.parent_id) === cat)

  const filtered = useMemo(() => {
    if (sub) return products.filter((p) => Number(p.category_id) === sub)
    if (cat !== 'all') {
      const ids = subtreeIds(categories, cat)
      return products.filter((p) => p.category_id && ids.includes(Number(p.category_id)))
    }
    return products
  }, [products, cat, sub, categories])

  const productShots: Shot[] = filtered
    .filter((p) => p.image_url)
    .map((p) => ({ url: p.image_url, caption: p.name }))

  const countIn = (id: number) => {
    const ids = subtreeIds(categories, id)
    return products.filter((p) => p.category_id && ids.includes(Number(p.category_id))).length
  }

  const directPhotos = (albumId: number) => photos.filter((p) => Number(p.album_id) === albumId)
  const childAlbums = (parentId: number | null) =>
    albums.filter((a) => (parentId === null ? !a.parent_id : Number(a.parent_id) === parentId))
  const albumPhotoCount = (id: number) => {
    let total = directPhotos(id).length
    for (const child of childAlbums(id)) total += albumPhotoCount(child.id)
    return total
  }
  const visibleAlbums = (parentId: number | null) =>
    childAlbums(parentId).filter((a) => albumPhotoCount(a.id) > 0 || childAlbums(a.id).length > 0)
  const coverFor = (album: Album): string => {
    if (album.cover_url) return album.cover_url
    const direct = directPhotos(album.id)[0]
    if (direct) return direct.url
    for (const child of childAlbums(album.id)) {
      const cover = coverFor(child)
      if (cover) return cover
    }
    return ''
  }

  const currentAlbum = path.length ? albums.find((a) => a.id === path[path.length - 1]) : null
  const currentPhotos = currentAlbum ? directPhotos(currentAlbum.id) : []
  const galleryShots: Shot[] = currentPhotos.map((p: Photo) => ({ url: p.url, caption: p.caption }))
  const breadcrumb = path.map((id) => albums.find((a) => a.id === id)).filter(Boolean) as Album[]

  async function share() {
    const url = location.origin + '/'
    try {
      if (navigator.share) {
        await navigator.share({ title: data?.shop.name || document.title, text: data?.shop.tagline, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setCopied('share')
      setTimeout(() => setCopied(''), 2000)
    } catch {
      /* المستخدم قفل نافذة المشاركة */
    }
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setTimeout(() => setCopied(''), 2000)
    } catch {
      /* ignore */
    }
  }

  function downloadQr() {
    const canvas = qrRef.current
    if (!canvas || !qr) return
    const link = document.createElement('a')
    link.href = qr
    link.download = 'toyour-elrashidy-qr.png'
    link.click()
  }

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
        <div className="wrap" style={{ paddingBlock: 48 }}>
          <div style={{ display: 'grid', placeItems: 'center', gap: 12 }}>
            <div className="skel" style={{ width: 112, height: 112, borderRadius: '50%' }} />
            <div className="skel" style={{ width: 180, height: 26 }} />
            <div className="skel" style={{ width: 240, height: 16 }} />
            <div className="skel" style={{ width: '100%', height: 52, marginTop: 12 }} />
          </div>
          <div className="product-grid" style={{ marginTop: 28 }}>
            {[0, 1, 2, 3].map((i) => (
              <div className="skel" key={i} style={{ height: 168 }} />
            ))}
          </div>
        </div>
      </div>
    )
  }

  const { shop, branches, sections, looseLinks } = data
  const shopHours = parseHours(shop.hours_json)
  const open = isOpenNow(shopHours)
  const navItems = [
    { id: 'products', label: 'المنتجات', show: products.length > 0 },
    { id: 'branches', label: 'الفروع', show: branches.filter((b) => b.visible !== 0).length > 0 },
    { id: 'gallery', label: 'المعرض', show: visibleAlbums(null).length > 0 },
    { id: 'links', label: 'صفحاتنا', show: sections.length > 0 || looseLinks.length > 0 },
  ].filter((item) => item.show)

  return (
    <div className="page">
      <div className="grain" />

      <header className="hero">
        <div className="wrap hero-inner">
          <div className="logo-badge">
            {shop.logo_url ? <img src={shop.logo_url} alt={`لوجو ${shop.name}`} /> : <span>{shop.name?.slice(0, 1) || 'ط'}</span>}
          </div>
          <h1>{shop.name}</h1>
          {shop.tagline && <p className="hero-tagline">{shop.tagline}</p>}
          <span className={`open-pill${open ? ' is-open' : ''}`}>
            <span className="dot" />
            {open ? 'مفتوح الآن' : 'مغلق حالياً'}
            {hoursSummary(shopHours) && <span style={{ opacity: 0.7, fontWeight: 600 }}>· {hoursSummary(shopHours)}</span>}
          </span>

          <div className="cta-row">
            <button className="cta cta--primary" onClick={() => setSheet('call')}>
              <Icon name="phone" size={19} />
              اتصل بينا
            </button>
            <button className="cta cta--ghost" onClick={() => setSheet('whatsapp')}>
              <Icon name="whatsapp" size={20} />
              واتساب
            </button>
          </div>
          <p className="hint">الدواجن طازة يومياً — اختار الفرع الأقرب لك من الأزرار فوق.</p>
        </div>
      </header>

      {navItems.length > 1 && (
        <nav className="nav" aria-label="تنقل سريع">
          <div className="wrap">
            <div className="nav-list">
              {navItems.map((item) => (
                <a key={item.id} href={`#${item.id}`} className={`nav-link${active === item.id ? ' is-active' : ''}`}>
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        </nav>
      )}

      <main className="wrap">
        {products.length > 0 && (
          <section className="section" id="products">
            <div className="section-head">
              <div>
                <span className="eyebrow">منتجاتنا</span>
                <h2>كل حاجة طازة النهاردة</h2>
              </div>
              <span className="count-note">{filtered.length} صنف معروض</span>
            </div>

            <div className="chips-wrap">
              <div className="chips" role="tablist" aria-label="تصنيفات المنتجات">
                <button
                  className={`chip${cat === 'all' ? ' is-active' : ''}`}
                  role="tab"
                  aria-selected={cat === 'all'}
                  onClick={() => {
                    setCat('all')
                    setSub(null)
                  }}
                >
                  كل المنتجات <b>{products.length}</b>
                </button>
                {topCategories.map((category) => (
                  <button
                    key={category.id}
                    className={`chip${cat === category.id ? ' is-active' : ''}`}
                    role="tab"
                    aria-selected={cat === category.id}
                    onClick={() => {
                      setCat(category.id)
                      setSub(null)
                    }}
                  >
                    {category.name} <b>{countIn(category.id)}</b>
                  </button>
                ))}
              </div>
              {subCategories.length > 0 && (
                <div className="chips chip-row-2" role="tablist" aria-label="التفريعات">
                  <button className={`chip chip--sub${sub === null ? ' is-active' : ''}`} onClick={() => setSub(null)}>
                    كل {topCategories.find((c) => c.id === cat)?.name}
                  </button>
                  {subCategories.map((category) => (
                    <button
                      key={category.id}
                      className={`chip chip--sub${sub === category.id ? ' is-active' : ''}`}
                      onClick={() => setSub(category.id)}
                    >
                      {category.name} <b>{countIn(category.id)}</b>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filtered.length === 0 ? (
              <div className="empty-card">
                <strong>مفيش أصناف في التصنيف ده</strong>
                جرّب تصنيف تاني، أو اختار «كل المنتجات».
              </div>
            ) : (
              <div className="product-grid">
                {filtered.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    index={index}
                    onOpen={() => {
                      const target = productShots.findIndex((shot) => shot.url === product.image_url)
                      setShots({ list: productShots, index: Math.max(0, target) })
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {branches.filter((b) => b.visible !== 0).length > 0 && (
          <section className="section" id="branches">
            <div className="section-head">
              <div>
                <span className="eyebrow">تعالى زورنا</span>
                <h2>فروعنا في إسكندرية</h2>
              </div>
            </div>
            <div className="branch-grid">
              {branches
                .filter((b) => b.visible !== 0)
                .map((branch) => {
                  const branchHours = parseHours(branch.hours_json)
                  const branchOpen = isOpenNow(Object.keys(branchHours).length ? branchHours : shopHours)
                  return (
                    <article className="branch-card" key={branch.id}>
                      <h3>
                        {branch.name}
                        <span className={`open-pill${branchOpen ? ' is-open' : ''}`} style={{ minHeight: 28, fontSize: 11 }}>
                          <span className="dot" />
                          {branchOpen ? 'مفتوح' : 'مغلق'}
                        </span>
                      </h3>
                      {branch.address && (
                        <p className="branch-address">
                          <Icon name="pin" size={15} />
                          {branch.address}
                        </p>
                      )}
                      <p className="branch-hours">
                        <Icon name="clock" size={14} />
                        {hoursSummary(Object.keys(branchHours).length ? branchHours : shopHours) || 'اتصل لمعرفة المواعيد'}
                      </p>
                      <div className="branch-actions">
                        {branch.phone && (
                          <a className="mini mini--accent" href={phoneLink(branch.phone)}>
                            <Icon name="phone" size={14} />
                            اتصل
                          </a>
                        )}
                        {(branch.whatsapp || branch.phone) && (
                          <a
                            className="mini mini--wa"
                            href={whatsappLink(branch.whatsapp || branch.phone, `السلام عليكم، عايز أستفسر من ${branch.name}`)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Icon name="whatsapp" size={15} />
                            واتساب
                          </a>
                        )}
                        <a className="mini" href={mapsLink(branch)} target="_blank" rel="noopener noreferrer">
                          <Icon name="map" size={14} />
                          الخريطة
                        </a>
                      </div>
                    </article>
                  )
                })}
            </div>
          </section>
        )}

        {visibleAlbums(null).length > 0 && (
          <section className="section" id="gallery">
            <div className="section-head">
              <div>
                <span className="eyebrow">من جوه المحل</span>
                <h2>المعرض</h2>
              </div>
              {path.length === 0 && <span className="count-note">{visibleAlbums(null).length} ألبوم</span>}
            </div>

            {path.length > 0 && (
              <div className="breadcrumb">
                <button onClick={() => setPath([])}>المعرض</button>
                {breadcrumb.map((album, index) => (
                  <span key={album.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Icon name="chevron" size={13} />
                    <button
                      onClick={() => setPath(path.slice(0, index + 1))}
                      style={{ color: index === breadcrumb.length - 1 ? 'var(--ink)' : undefined, cursor: 'pointer' }}
                    >
                      {album.title}
                    </button>
                  </span>
                ))}
              </div>
            )}

            {path.length === 0 ? (
              <div className="album-grid">
                {visibleAlbums(null).map((album) => {
                  const cover = coverFor(album)
                  return (
                    <button
                      key={album.id}
                      className="album-card"
                      onClick={() => setPath([album.id])}
                      aria-label={`افتاح ألبوم ${album.title}`}
                    >
                      {cover ? <img src={cover} alt={album.title} loading="lazy" decoding="async" /> : <span className="album-cover-fallback"><Icon name="image" size={36} /></span>}
                      <span className="album-meta">
                        <strong>{album.title}</strong>
                        <span>{albumPhotoCount(album.id)} صورة</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <>
                {currentAlbum?.description && <p className="hint" style={{ marginBottom: 10 }}>{currentAlbum.description}</p>}
                {childAlbums(currentAlbum?.id ?? null).filter((a) => albumPhotoCount(a.id) > 0).length > 0 && (
                  <div className="album-grid" style={{ marginBottom: 18 }}>
                    {childAlbums(currentAlbum?.id ?? null)
                      .filter((a) => albumPhotoCount(a.id) > 0)
                      .map((album) => (
                        <button key={album.id} className="album-card" onClick={() => setPath([...path, album.id])}>
                          {coverFor(album) ? <img src={coverFor(album)} alt={album.title} loading="lazy" /> : <span className="album-cover-fallback"><Icon name="image" size={36} /></span>}
                          <span className="album-meta">
                            <strong>{album.title}</strong>
                            <span>{albumPhotoCount(album.id)} صورة</span>
                          </span>
                        </button>
                      ))}
                  </div>
                )}

                {currentPhotos.length === 0 ? (
                  <div className="empty-card">الألبوم ده لسه فاضي — قريب هنضيف صور جديدة.</div>
                ) : (
                  <div className="masonry">
                    {currentPhotos.map((photo, index) => (
                      <button
                        key={photo.id}
                        className="tile"
                        onClick={() => setShots({ list: galleryShots, index })}
                        aria-label={photo.caption || `صورة ${index + 1}`}
                      >
                        <img src={photo.url} alt={photo.caption || ''} loading="lazy" decoding="async" />
                        {photo.caption && <span className="tile-cap">{photo.caption}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {(sections.length > 0 || looseLinks.length > 0) && (
          <section className="section" id="links">
            <div className="section-head">
              <div>
                <span className="eyebrow">تابعنا</span>
                <h2>صفحاتنا على فيسبوك</h2>
              </div>
            </div>
            <div className="links-wrap">
              {looseLinks.length > 0 && (
                <div>
                  <div className="links-grid">
                    {looseLinks.map((link) => (
                      <a
                        className="link-btn"
                        key={link.id}
                        href={link.type === 'phone' ? phoneLink(link.url) : link.type === 'whatsapp' ? whatsappLink(link.url) : link.url}
                        target={link.type === 'url' ? '_blank' : undefined}
                        rel="noopener noreferrer"
                      >
                        <span className="ic"><Icon name={link.icon || 'link'} /></span>
                        <span className="label">{link.title}</span>
                        <Icon name="arrow" size={16} className="arrow" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {sections.map((section) => (
                <div key={section.id}>
                  {section.title && <div className="links-group-title">{section.title}</div>}
                  <div className="links-grid">
                    {section.links.map((link) => (
                      <a
                        className="link-btn"
                        key={link.id}
                        href={link.type === 'phone' ? phoneLink(link.url) : link.type === 'whatsapp' ? whatsappLink(link.url) : link.url}
                        target={link.type === 'url' ? '_blank' : undefined}
                        rel="noopener noreferrer"
                      >
                        <span className="ic"><Icon name={link.icon || 'link'} /></span>
                        <span className="label">{link.title}</span>
                        <Icon name="arrow" size={16} className="arrow" />
                      </a>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="footer">
        <div className="wrap">
          {shop.about && (
            <p className="hint" style={{ textAlign: 'center', maxWidth: '52ch', margin: '0 auto 20px' }}>
              {shop.about}
            </p>
          )}
          <div className="share-row">
            <button className="share-btn" onClick={share}>
              <Icon name="share" size={17} />
              {copied === 'share' ? 'تم نسخ اللينك' : 'شارك الصفحة'}
            </button>
            <button className="share-btn" onClick={() => copy(location.origin + '/', 'copy')}>
              <Icon name="link" size={17} />
              {copied === 'copy' ? 'تم النسخ' : 'انسخ اللينك'}
            </button>
            <button className="share-btn" onClick={downloadQr} disabled={!qr}>
              <Icon name="download" size={17} />
              حمّل الـ QR
            </button>
          </div>

          <div className="qr-card">
            {qr ? (
              <img src={qr} alt="QR code للموقع" />
            ) : (
              <div className="skel" style={{ width: 150, height: 150 }} />
            )}
            <p>امسح الكود ده بكاميرا الموبايل وهتوصل لصفحتنا على طول.</p>
            <canvas ref={qrRef} style={{ display: 'none' }} />
          </div>

          <div className="foot-note">
            <span>© {new Date().getFullYear()} {shop.name} — كل الحقوق محفوظة.</span>
            {shop.main_phone && <a href={phoneLink(shop.main_phone)} dir="ltr">{shop.main_phone}</a>}
          </div>
        </div>
      </footer>

      {sheet && <BranchSheet mode={sheet} shop={shop} branches={branches.filter((b) => b.visible !== 0)} onClose={() => setSheet(null)} />}

      {shots && (
        <Lightbox
          shots={shots.list}
          index={shots.index}
          onClose={() => setShots(null)}
          onMove={(delta) =>
            setShots((current) => {
              if (!current) return current
              const next = current.index + delta
              if (next < 0) return { ...current, index: current.list.length - 1 }
              if (next >= current.list.length) return { ...current, index: 0 }
              return { ...current, index: next }
            })
          }
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
