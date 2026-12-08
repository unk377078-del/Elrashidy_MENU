import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  api,
  DAYS,
  fileTitle,
  hoursSummary,
  isValidHttpUrl,
  normalizeImageUrl,
  parseHours,
  textOn,
  type Album,
  type Branch,
  type Category,
  type LinkRow,
  type Photo,
  type Product,
  type Section,
  type Shop,
  type SiteData,
} from './lib'
import { Icon } from './icons'
import './styles.css'

/* ---------------------------------- أدوات --------------------------------- */

const ToastCtx = createContext<(message: string, error?: boolean) => void>(() => {})

const ICONS = ['facebook', 'instagram', 'tiktok', 'whatsapp', 'phone', 'mail', 'globe', 'map', 'link', 'star', 'camera', 'image', 'qr']
const ICON_LABELS: Record<string, string> = {
  facebook: 'فيسبوك',
  instagram: 'إنستجرام',
  tiktok: 'تيك توك',
  whatsapp: 'واتساب',
  phone: 'تليفون',
  mail: 'إيميل',
  globe: 'موقع',
  map: 'خريطة',
  link: 'لينك',
  star: 'نجمة',
  camera: 'كاميرا',
  image: 'صورة',
  qr: 'QR',
}

function useDirty(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
}

async function saveOrder(table: string, items: { id: number }[]) {
  await api('/api/admin/reorder', {
    method: 'POST',
    body: JSON.stringify({ table, ids: items.map((item) => item.id) }),
  })
}

function subtreeIds(categories: Category[], id: number) {
  const ids = [id]
  let added = true
  while (added) {
    added = false
    for (const category of categories) {
      if (category.parent_id && ids.includes(Number(category.parent_id)) && !ids.includes(category.id)) {
        ids.push(category.id)
        added = true
      }
    }
  }
  return ids
}

/* ----------------------------- السحب والترتيب ----------------------------- */

const SortCtx = createContext<{ move: (id: number, dir: -1 | 1) => void }>({ move: () => {} })

function Sortable<T extends { id: number }>({
  items,
  onReorder,
  children,
}: {
  items: T[]
  onReorder: (items: T[]) => void
  children: React.ReactNode
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = items.findIndex((item) => item.id === active.id)
    const to = items.findIndex((item) => item.id === over.id)
    if (from < 0 || to < 0) return
    onReorder(arrayMove(items, from, to))
  }

  const move = (id: number, dir: -1 | 1) => {
    const from = items.findIndex((item) => item.id === id)
    const to = from + dir
    if (from < 0 || to < 0 || to >= items.length) return
    onReorder(arrayMove(items, from, to))
  }

  return (
    <SortCtx.Provider value={{ move }}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{children}</div>
        </SortableContext>
      </DndContext>
    </SortCtx.Provider>
  )
}

function SortRow({ id, children }: { id: number; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  const { move } = useContext(SortCtx)
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.55 : 1,
        position: 'relative',
        zIndex: isDragging ? 5 : undefined,
      }}
    >
      <div className="row-item">
        <div className="row-top">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '0 0 auto' }}>
            <button className="drag" {...attributes} {...listeners} aria-label="اسحب لإعادة الترتيب" type="button">
              <Icon name="drag" size={16} />
            </button>
            <button className="drag drag--move" type="button" onClick={() => move(id, -1)} aria-label="طلّع لفوق">
              <Icon name="up" size={13} />
            </button>
            <button className="drag drag--move" type="button" onClick={() => move(id, 1)} aria-label="نزّل لتحت">
              <Icon name="down" size={13} />
            </button>
          </div>
          <div className="grow">{children}</div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------ عناصر مشتركة ------------------------------ */

function ImageThumb({ url, alt = '' }: { url: string; alt?: string }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [url])
  if (!url || broken) {
    return (
      <div className="thumb thumb--empty">
        <Icon name="image" size={18} />
      </div>
    )
  }
  return <img className="thumb" src={url} alt={alt} loading="lazy" onError={() => setBroken(true)} />
}

function HoursEditor({ value, onChange }: { value: string; onChange: (json: string) => void }) {
  const hours = parseHours(value)
  const update = (day: number, patch: { open?: string; close?: string } | null) => {
    const next = { ...hours }
    if (patch === null) delete next[String(day)]
    else next[String(day)] = { ...(next[String(day)] || {}), ...patch }
    onChange(JSON.stringify(next))
  }
  return (
    <div className="hours-grid">
      {DAYS.map((label, day) => {
        const slot = hours[String(day)]
        const closed = !slot?.open
        return (
          <div className="hours-row" key={day}>
            <span>{label}</span>
            <input
              className="input"
              type="time"
              value={slot?.open || '08:00'}
              disabled={closed}
              aria-label={`فتح ${label}`}
              onChange={(event) => update(day, { open: event.target.value, close: slot?.close || '20:00' })}
            />
            <input
              className="input"
              type="time"
              value={slot?.close || '20:00'}
              disabled={closed}
              aria-label={`قفل ${label}`}
              onChange={(event) => update(day, { close: event.target.value, open: slot?.open || '08:00' })}
            />
            <label className="switch">
              <input type="checkbox" checked={closed} onChange={(event) => update(day, event.target.checked ? null : { open: '08:00', close: '20:00' })} />
              مقفول
            </label>
          </div>
        )
      })}
    </div>
  )
}

function CategoryOptions({ categories, exclude }: { categories: Category[]; exclude?: number }) {
  const tops = categories.filter((category) => !category.parent_id && category.id !== exclude)
  return (
    <>
      {tops.map((parent) => (
        <optgroup key={parent.id} label={parent.name}>
          <option value={parent.id}>{parent.name} (الكل)</option>
          {categories
            .filter((child) => Number(child.parent_id) === parent.id && child.id !== exclude)
            .map((child) => (
              <option key={child.id} value={child.id}>
                — {child.name}
              </option>
            ))}
        </optgroup>
      ))}
    </>
  )
}

/* --------------------------------- الدخول --------------------------------- */

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/api/login', { method: 'POST', body: JSON.stringify({ password }) })
      setPassword('')
      onDone()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <img src="/logo.webp" alt="طيور الرشيدي" />
        <h1>لوحة تحكم طيور الرشيدي</h1>
        <p>ادخل كلمة السر عشان تضيف صور المنتجات وتعدّل البيانات.</p>
        {error && <div className="alert">{error}</div>}
        <label className="field" style={{ textAlign: 'start' }}>
          <span>كلمة السر</span>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoFocus
            autoComplete="current-password"
            placeholder="••••••••"
          />
        </label>
        <button className="btn btn--primary" type="submit" disabled={busy || !password} style={{ minHeight: 46 }}>
          {busy ? 'بيدخل…' : 'دخول'}
        </button>
        <a className="hint" href="/" style={{ textDecoration: 'none' }}>
          ← رجوع للموقع
        </a>
      </form>
    </div>
  )
}

/* -------------------------------- التصنيفات ------------------------------- */

function CategoryRow({ category, reload }: { category: Category; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [name, setName] = useState(category.name)
  const [visible, setVisible] = useState(Boolean(category.visible))
  const [busy, setBusy] = useState(false)
  const dirty = name !== category.name || visible !== Boolean(category.visible)
  useDirty(dirty)

  async function save() {
    setBusy(true)
    try {
      await api(`/api/admin/categories/${category.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, visible }),
      })
      notify('تم حفظ التصنيف')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirm(`تحذف تصنيف "${category.name}"؟ المنتجات اللي جواه هتفضل موجودة بدون تصنيف.`)) return
    setBusy(true)
    try {
      await api(`/api/admin/categories/${category.id}`, { method: 'DELETE' })
      notify('تم حذف التصنيف')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="row-top">
      <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم التصنيف" />
      <label className="switch" title="ظاهر على الموقع">
        <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
        ظاهر
      </label>
      {dirty && <span className="badge badge--dirty">غير محفوظ</span>}
      <button className="btn btn--primary btn--icon" onClick={save} disabled={busy || !dirty} aria-label="حفظ">
        <Icon name="check" size={15} />
      </button>
      <button className="btn btn--danger btn--icon" onClick={remove} disabled={busy} aria-label="حذف">
        <Icon name="trash" size={15} />
      </button>
    </div>
  )
}

function CategoriesPanel({ data, reload }: { data: SiteData; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [name, setName] = useState('')
  const [parent, setParent] = useState('')
  const [busy, setBusy] = useState(false)

  const tops = data.categories.filter((category) => !category.parent_id)
  const ordered = tops.flatMap((top) => [
    top,
    ...data.categories.filter((category) => Number(category.parent_id) === top.id),
  ])

  async function add(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      await api('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), parent_id: parent ? Number(parent) : null, visible: true }),
      })
      setName('')
      notify('تمت إضافة التصنيف')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <h2>
        <Icon name="grid" size={16} /> التصنيفات <span className="num">{data.categories.length}</span>
      </h2>
      <form className="actions" onSubmit={add}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 150 }}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="اسم تصنيف جديد (مثلاً: فراخ)"
        />
        <select className="input" style={{ maxWidth: 190 }} value={parent} onChange={(event) => setParent(event.target.value)}>
          <option value="">تصنيف رئيسي</option>
          {tops.map((category) => (
            <option key={category.id} value={category.id}>
              جوه: {category.name}
            </option>
          ))}
        </select>
        <button className="btn btn--primary" type="submit" disabled={busy || !name.trim()}>
          إضافة
        </button>
      </form>

      {tops.length === 0 && <div className="empty">مفيش تصنيفات لسه — ضيف أول تصنيف من فوق.</div>}

      <Sortable
        items={ordered}
        onReorder={async (items) => {
          await saveOrder('categories', items)
          await reload()
        }}
      >
        {ordered.map((category) => (
          <SortRow key={category.id} id={category.id}>
            <div style={{ paddingInlineStart: category.parent_id ? 16 : 0 }}>
              {category.parent_id ? <span className="hint">↳ جوه تصنيف رئيسي</span> : null}
              <CategoryRow category={category} reload={reload} />
            </div>
          </SortRow>
        ))}
      </Sortable>
    </div>
  )
}

/* -------------------------------- المنتجات -------------------------------- */

function ProductRow({
  product,
  categories,
  reload,
  selected,
  onSelect,
}: {
  product: Product
  categories: Category[]
  reload: () => Promise<void>
  selected: boolean
  onSelect: (checked: boolean) => void
}) {
  const notify = useContext(ToastCtx)
  const [name, setName] = useState(product.name)
  const [description, setDescription] = useState(product.description || '')
  const [image, setImage] = useState(product.image_url)
  const [categoryId, setCategoryId] = useState(product.category_id ? String(product.category_id) : '')
  const [visible, setVisible] = useState(Boolean(product.visible))
  const [busy, setBusy] = useState(false)
  const dirty =
    name !== product.name ||
    description !== (product.description || '') ||
    image !== product.image_url ||
    categoryId !== (product.category_id ? String(product.category_id) : '') ||
    visible !== Boolean(product.visible)
  useDirty(dirty)

  async function save() {
    setBusy(true)
    try {
      await api(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          description,
          image_url: image,
          category_id: categoryId ? Number(categoryId) : null,
          visible,
        }),
      })
      notify('تم حفظ المنتج')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirm(`تحذف "${product.name}"؟`)) return
    setBusy(true)
    try {
      await api(`/api/admin/products/${product.id}`, { method: 'DELETE' })
      notify('تم حذف المنتج')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <input type="checkbox" checked={selected} onChange={(event) => onSelect(event.target.checked)} aria-label={`اختار ${product.name}`} style={{ marginTop: 18, width: 17, height: 17, accentColor: 'var(--accent)' }} />
      <ImageThumb url={image} alt={name} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div className="row-fields">
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم المنتج" />
          <select className="input" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">بدون تصنيف</option>
            <CategoryOptions categories={categories} />
          </select>
        </div>
        <input className="input" value={image} onChange={(event) => setImage(event.target.value)} dir="ltr" placeholder="https://raw.githubusercontent.com/..." />
        <input className="input" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="وصف قصير (اختياري)" />
        <div className="actions">
          {dirty && <span className="badge badge--dirty">غير محفوظ</span>}
          {!visible && <span className="badge">مخفي</span>}
          <label className="switch">
            <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
            ظاهر
          </label>
          <span style={{ flex: 1 }} />
          <button className="btn btn--primary" onClick={save} disabled={busy || !dirty}>
            حفظ
          </button>
          <button className="btn btn--danger" onClick={remove} disabled={busy}>
            حذف
          </button>
        </div>
      </div>
    </div>
  )
}

function ProductsTab({ data, reload }: { data: SiteData; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [useCdn, setUseCdn] = useState(true)
  const [bulk, setBulk] = useState('')
  const [bulkCat, setBulkCat] = useState('')
  const [draft, setDraft] = useState({ name: '', image_url: '', description: '', category_id: '' })
  const [selected, setSelected] = useState<number[]>([])
  const [busy, setBusy] = useState(false)

  const listed = useMemo(() => {
    let items = data.products
    if (filter !== 'all') {
      const ids = subtreeIds(data.categories, Number(filter))
      items = items.filter((product) => product.category_id && ids.includes(Number(product.category_id)))
    }
    if (search.trim()) {
      const query = search.trim()
      items = items.filter((product) => product.name.includes(query) || product.description.includes(query))
    }
    return items
  }, [data.products, data.categories, filter, search])

  const urls = bulk
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  async function bulkAdd(event: React.FormEvent) {
    event.preventDefault()
    const valid = urls.filter(isValidHttpUrl)
    if (!valid.length) {
      notify('مفيش لينكات صحيحة — كل سطر لازم يبدأ بـ https://', true)
      return
    }
    setBusy(true)
    try {
      const result = await api<{ count: number }>('/api/admin/bulk', {
        method: 'POST',
        body: JSON.stringify({
          table: 'products',
          rows: valid.map((url) => {
            const image = normalizeImageUrl(url, useCdn)
            return { category_id: bulkCat ? Number(bulkCat) : null, name: fileTitle(url) || 'منتج جديد', image_url: image, description: '' }
          }),
        }),
      })
      setBulk('')
      notify(`تمت إضافة ${result.count} منتج — عدّل الأسماء من القائمة تحت`)
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function addOne(event: React.FormEvent) {
    event.preventDefault()
    if (!draft.name.trim() || !isValidHttpUrl(draft.image_url)) {
      notify('اكتب اسم المنتج ولينك صورة صحيح', true)
      return
    }
    setBusy(true)
    try {
      await api('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          name: draft.name.trim(),
          description: draft.description.trim(),
          image_url: normalizeImageUrl(draft.image_url, useCdn),
          category_id: draft.category_id ? Number(draft.category_id) : null,
          visible: true,
        }),
      })
      setDraft({ name: '', image_url: '', description: '', category_id: draft.category_id })
      notify('تمت إضافة المنتج')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function removeSelected() {
    if (!selected.length) return
    if (!confirm(`تحذف ${selected.length} منتج؟`)) return
    setBusy(true)
    try {
      await api('/api/admin/bulk-delete', { method: 'POST', body: JSON.stringify({ table: 'products', ids: selected }) })
      setSelected([])
      notify('تم الحذف')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function reorder(items: Product[]) {
    try {
      await saveOrder('products', items)
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    }
  }

  return (
    <>
      <CategoriesPanel data={data} reload={reload} />

      <div className="panel">
        <h2>
          <Icon name="plus" size={16} /> إضافة صور منتجات بالجملة
        </h2>
        <form onSubmit={bulkAdd} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <textarea
            className="textarea"
            style={{ minHeight: 108, direction: 'ltr', textAlign: 'left' }}
            value={bulk}
            onChange={(event) => setBulk(event.target.value)}
            placeholder={'https://raw.githubusercontent.com/user/repo/main/products/chicken.jpg\nhttps://raw.githubusercontent.com/user/repo/main/products/duck.jpg'}
          />
          <div className="actions">
            <select className="input" style={{ maxWidth: 210 }} value={bulkCat} onChange={(event) => setBulkCat(event.target.value)}>
              <option value="">بدون تصنيف</option>
              <CategoryOptions categories={data.categories} />
            </select>
            <label className="switch">
              <input type="checkbox" checked={useCdn} onChange={(event) => setUseCdn(event.target.checked)} />
              تحويل GitHub لـ jsDelivr (أسرع)
            </label>
            <span style={{ flex: 1 }} />
            <span className="badge">{urls.length} لينك</span>
            <button className="btn btn--primary" type="submit" disabled={busy || !urls.length}>
              إضافة الكل
            </button>
          </div>
        </form>
        <p className="hint">
          كل سطر فيه لينك صورة. الاسم بيتاخد من اسم الملف وتقدر تعدّله من القائمة. لو مفيش تصنيف، الصورة هتظهر في «كل
          المنتجات».
        </p>
      </div>

      <div className="panel">
        <h2>
          <Icon name="image" size={16} /> إضافة منتج واحد
        </h2>
        <form onSubmit={addOne} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div className="row-fields">
            <input className="input" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="اسم المنتج" />
            <select className="input" value={draft.category_id} onChange={(event) => setDraft({ ...draft, category_id: event.target.value })}>
              <option value="">بدون تصنيف</option>
              <CategoryOptions categories={data.categories} />
            </select>
          </div>
          <input className="input" dir="ltr" value={draft.image_url} onChange={(event) => setDraft({ ...draft, image_url: event.target.value })} placeholder="https://raw.githubusercontent.com/..." />
          <input className="input" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="وصف قصير (اختياري)" />
          <div className="actions">
            <ImageThumb url={draft.image_url ? normalizeImageUrl(draft.image_url, useCdn) : ''} />
            <span style={{ flex: 1 }} />
            <button className="btn btn--primary" type="submit" disabled={busy}>
              إضافة المنتج
            </button>
          </div>
        </form>
      </div>

      <div className="panel">
        <h2>
          <Icon name="grid" size={16} /> المنتجات <span className="num">{listed.length}</span>
        </h2>
        <div className="actions">
          <select className="input" style={{ maxWidth: 220 }} value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">كل التصنيفات</option>
            <CategoryOptions categories={data.categories} />
          </select>
          <input className="input" style={{ flex: 1, minWidth: 130 }} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بالاسم" />
          {selected.length > 0 && (
            <button className="btn btn--danger" onClick={removeSelected} disabled={busy}>
              حذف المختار ({selected.length})
            </button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            aria-label="تحديد الكل"
            checked={listed.length > 0 && selected.length === listed.length}
            onChange={(event) => setSelected(event.target.checked ? listed.map((product) => product.id) : [])}
          />
          <span className="hint">تحديد الكل · اسحب من المقبض لترتيب المنتجات</span>
        </div>

        {listed.length === 0 ? (
          <div className="empty">مفيش منتجات في التصنيف ده.</div>
        ) : (
          <Sortable items={listed} onReorder={reorder}>
            {listed.map((product) => (
              <SortRow key={product.id} id={product.id}>
                <ProductRow
                  product={product}
                  categories={data.categories}
                  reload={reload}
                  selected={selected.includes(product.id)}
                  onSelect={(checked) =>
                    setSelected((current) => (checked ? [...current, product.id] : current.filter((id) => id !== product.id)))
                  }
                />
              </SortRow>
            ))}
          </Sortable>
        )}
      </div>
    </>
  )
}

/* --------------------------------- الفروع --------------------------------- */

function BranchRow({ branch, reload }: { branch: Branch; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [form, setForm] = useState({
    name: branch.name,
    address: branch.address,
    phone: branch.phone,
    whatsapp: branch.whatsapp,
    map_url: branch.map_url,
    hours_json: branch.hours_json,
    visible: Boolean(branch.visible),
  })
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(form) !== JSON.stringify({
    name: branch.name,
    address: branch.address,
    phone: branch.phone,
    whatsapp: branch.whatsapp,
    map_url: branch.map_url,
    hours_json: branch.hours_json,
    visible: Boolean(branch.visible),
  })
  useDirty(dirty)

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<any>) =>
    setForm({ ...form, [key]: event.target.value })

  async function save() {
    setBusy(true)
    try {
      await api(`/api/admin/branches/${branch.id}`, { method: 'PATCH', body: JSON.stringify(form) })
      notify('تم حفظ الفرع')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirm(`تحذف فرع "${branch.name}"؟`)) return
    setBusy(true)
    try {
      await api(`/api/admin/branches/${branch.id}`, { method: 'DELETE' })
      notify('تم حذف الفرع')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="row-fields">
        <input className="input" value={form.name} onChange={set('name')} placeholder="اسم الفرع" />
        <input className="input" value={form.address} onChange={set('address')} placeholder="العنوان" />
      </div>
      <div className="row-fields">
        <input className="input" dir="ltr" value={form.phone} onChange={set('phone')} placeholder="تليفون: 01223381405" />
        <input className="input" dir="ltr" value={form.whatsapp} onChange={set('whatsapp')} placeholder="واتساب: 201223381405" />
      </div>
      <input className="input" dir="ltr" value={form.map_url} onChange={set('map_url')} placeholder="لينك جوجل ماب (اختياري)" />
      <details>
        <summary className="hint" style={{ cursor: 'pointer', paddingBlock: 4 }}>مواعيد العمل — {hoursSummary(parseHours(form.hours_json)) || 'مش متظبطة'}</summary>
        <div style={{ marginTop: 8 }}>
          <HoursEditor value={form.hours_json} onChange={(json) => setForm({ ...form, hours_json: json })} />
        </div>
      </details>
      <div className="actions">
        {dirty && <span className="badge badge--dirty">غير محفوظ</span>}
        <label className="switch">
          <input type="checkbox" checked={form.visible} onChange={(event) => setForm({ ...form, visible: event.target.checked })} />
          ظاهر
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn btn--primary" onClick={save} disabled={busy || !dirty}>
          حفظ
        </button>
        <button className="btn btn--danger" onClick={remove} disabled={busy}>
          حذف
        </button>
      </div>
    </div>
  )
}

function BranchesTab({ data, reload }: { data: SiteData; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [draft, setDraft] = useState({ name: '', address: '', phone: '', whatsapp: '', map_url: '' })
  const [busy, setBusy] = useState(false)

  async function add(event: React.FormEvent) {
    event.preventDefault()
    if (!draft.name.trim()) return
    setBusy(true)
    try {
      await api('/api/admin/branches', {
        method: 'POST',
        body: JSON.stringify({ ...draft, hours_json: data.shop.hours_json, visible: true }),
      })
      setDraft({ name: '', address: '', phone: '', whatsapp: '', map_url: '' })
      notify('تمت إضافة الفرع')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function reorder(items: Branch[]) {
    await saveOrder('branches', items)
    await reload()
  }

  return (
    <>
      <div className="panel">
        <h2>
          <Icon name="plus" size={16} /> إضافة فرع
        </h2>
        <form onSubmit={add} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div className="row-fields">
            <input className="input" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="اسم الفرع (مثلاً: سموحة)" />
            <input className="input" value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })} placeholder="العنوان" />
          </div>
          <div className="grid-3">
            <input className="input" dir="ltr" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} placeholder="تليفون" />
            <input className="input" dir="ltr" value={draft.whatsapp} onChange={(event) => setDraft({ ...draft, whatsapp: event.target.value })} placeholder="واتساب" />
            <input className="input" dir="ltr" value={draft.map_url} onChange={(event) => setDraft({ ...draft, map_url: event.target.value })} placeholder="لينك الخريطة" />
          </div>
          <div className="actions">
            <span style={{ flex: 1 }} />
            <button className="btn btn--primary" type="submit" disabled={busy || !draft.name.trim()}>
              إضافة الفرع
            </button>
          </div>
        </form>
      </div>

      <div className="panel">
        <h2>
          <Icon name="pin" size={16} /> الفروع <span className="num">{data.branches.length}</span>
        </h2>
        {data.branches.length === 0 ? (
          <div className="empty">مفيش فروع لسه.</div>
        ) : (
          <Sortable items={data.branches} onReorder={reorder}>
            {data.branches.map((branch) => (
              <SortRow key={branch.id} id={branch.id}>
                <BranchRow branch={branch} reload={reload} />
              </SortRow>
            ))}
          </Sortable>
        )}
      </div>
    </>
  )
}

/* ------------------------------ الألبومات والصور --------------------------- */

function AlbumRow({ album, data, reload }: { album: Album; data: SiteData; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [form, setForm] = useState({
    title: album.title,
    description: album.description || '',
    cover_url: album.cover_url || '',
    parent_id: album.parent_id ? String(album.parent_id) : '',
    featured: Boolean(album.featured),
    visible: Boolean(album.visible),
  })
  const [busy, setBusy] = useState(false)
  const photos = data.photos.filter((photo) => Number(photo.album_id) === album.id)
  const initial = {
    title: album.title,
    description: album.description || '',
    cover_url: album.cover_url || '',
    parent_id: album.parent_id ? String(album.parent_id) : '',
    featured: Boolean(album.featured),
    visible: Boolean(album.visible),
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  useDirty(dirty)

  async function save() {
    setBusy(true)
    try {
      await api(`/api/admin/albums/${album.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...form, parent_id: form.parent_id ? Number(form.parent_id) : null }),
      })
      notify('تم حفظ الألبوم')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirm(`تحذف ألبوم "${album.title}"؟ الصور هتفضل موجودة بدون ألبوم.`)) return
    setBusy(true)
    try {
      await api(`/api/admin/albums/${album.id}`, { method: 'DELETE' })
      notify('تم حذف الألبوم')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start' }}>
      <ImageThumb url={form.cover_url || photos[0]?.url || ''} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div className="row-fields">
          <input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="اسم الألبوم" />
          <select className="input" value={form.parent_id} onChange={(event) => setForm({ ...form, parent_id: event.target.value })}>
            <option value="">ألبوم رئيسي</option>
            {data.albums
              .filter((item) => item.id !== album.id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  جوه: {item.title}
                </option>
              ))}
          </select>
        </div>
        <div className="row-fields">
          <input className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="وصف (اختياري)" />
          {photos.length > 0 ? (
            <select className="input" value={form.cover_url} onChange={(event) => setForm({ ...form, cover_url: event.target.value })}>
              <option value="">الغلاف: أول صورة</option>
              {photos.map((photo) => (
                <option key={photo.id} value={photo.url}>
                  صورة {photo.id}
                </option>
              ))}
            </select>
          ) : (
            <input className="input" dir="ltr" value={form.cover_url} onChange={(event) => setForm({ ...form, cover_url: event.target.value })} placeholder="لينك الغلاف (اختياري)" />
          )}
        </div>
        <div className="actions">
          {dirty && <span className="badge badge--dirty">غير محفوظ</span>}
          <span className="badge">{photos.length} صورة</span>
          <label className="switch">
            <input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} />
            مميز
          </label>
          <label className="switch">
            <input type="checkbox" checked={form.visible} onChange={(event) => setForm({ ...form, visible: event.target.checked })} />
            ظاهر
          </label>
          <span style={{ flex: 1 }} />
          <button className="btn btn--primary" onClick={save} disabled={busy || !dirty}>
            حفظ
          </button>
          <button className="btn btn--danger" onClick={remove} disabled={busy}>
            حذف
          </button>
        </div>
      </div>
    </div>
  )
}

function PhotoRow({ photo, data, reload, selected, onSelect }: {
  photo: Photo
  data: SiteData
  reload: () => Promise<void>
  selected: boolean
  onSelect: (checked: boolean) => void
}) {
  const notify = useContext(ToastCtx)
  const [caption, setCaption] = useState(photo.caption || '')
  const [albumId, setAlbumId] = useState(photo.album_id ? String(photo.album_id) : '')
  const [busy, setBusy] = useState(false)
  const dirty = caption !== (photo.caption || '') || albumId !== (photo.album_id ? String(photo.album_id) : '')
  useDirty(dirty)

  async function save(patch?: Record<string, unknown>) {
    setBusy(true)
    try {
      await api(`/api/admin/photos/${photo.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          caption,
          album_id: albumId ? Number(albumId) : null,
          ...patch,
        }),
      })
      notify('تم حفظ الصورة')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirm('تحذف الصورة دي؟')) return
    setBusy(true)
    try {
      await api(`/api/admin/photos/${photo.id}`, { method: 'DELETE' })
      notify('تم حذف الصورة')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      <input type="checkbox" checked={selected} onChange={(event) => onSelect(event.target.checked)} aria-label="اختار الصورة" style={{ marginTop: 18, width: 17, height: 17, accentColor: 'var(--accent)' }} />
      <ImageThumb url={photo.url} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="row-fields">
          <input className="input" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="تعليق على الصورة (اختياري)" />
          <select className="input" value={albumId} onChange={(event) => setAlbumId(event.target.value)}>
            <option value="">بدون ألبوم</option>
            {data.albums.map((album) => (
              <option key={album.id} value={album.id}>
                {album.title}
              </option>
            ))}
          </select>
        </div>
        <div className="actions">
          {dirty && <span className="badge badge--dirty">غير محفوظ</span>}
          <button className="btn btn--primary" onClick={() => save()} disabled={busy || !dirty}>
            حفظ
          </button>
          <button className="btn btn--danger" onClick={remove} disabled={busy}>
            حذف
          </button>
        </div>
      </div>
    </div>
  )
}

function AlbumsTab({ data, reload }: { data: SiteData; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [newAlbum, setNewAlbum] = useState('')
  const [newParent, setNewParent] = useState('')
  const [bulk, setBulk] = useState('')
  const [bulkAlbum, setBulkAlbum] = useState('')
  const [useCdn, setUseCdn] = useState(true)
  const [selected, setSelected] = useState<number[]>([])
  const [busy, setBusy] = useState(false)

  const urls = bulk.split('\n').map((line) => line.trim()).filter(Boolean)
  const tops = data.albums.filter((album) => !album.parent_id)

  async function addAlbum(event: React.FormEvent) {
    event.preventDefault()
    if (!newAlbum.trim()) return
    setBusy(true)
    try {
      await api('/api/admin/albums', {
        method: 'POST',
        body: JSON.stringify({ title: newAlbum.trim(), parent_id: newParent ? Number(newParent) : null, visible: true }),
      })
      setNewAlbum('')
      notify('تمت إضافة الألبوم')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function bulkAdd(event: React.FormEvent) {
    event.preventDefault()
    const valid = urls.filter(isValidHttpUrl)
    if (!valid.length) {
      notify('مفيش لينكات صور صحيحة', true)
      return
    }
    setBusy(true)
    try {
      const result = await api<{ count: number }>('/api/admin/bulk', {
        method: 'POST',
        body: JSON.stringify({
          table: 'photos',
          rows: valid.map((url) => ({
            album_id: bulkAlbum ? Number(bulkAlbum) : null,
            url: normalizeImageUrl(url, useCdn),
            caption: '',
          })),
        }),
      })
      setBulk('')
      notify(`تمت إضافة ${result.count} صورة`)
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function removeSelected() {
    if (!selected.length) return
    if (!confirm(`تحذف ${selected.length} صورة؟`)) return
    setBusy(true)
    try {
      await api('/api/admin/bulk-delete', { method: 'POST', body: JSON.stringify({ table: 'photos', ids: selected }) })
      setSelected([])
      notify('تم الحذف')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="panel">
        <h2>
          <Icon name="plus" size={16} /> ألبوم جديد
        </h2>
        <form className="actions" onSubmit={addAlbum}>
          <input className="input" style={{ flex: 1, minWidth: 150 }} value={newAlbum} onChange={(event) => setNewAlbum(event.target.value)} placeholder="اسم الألبوم (مثلاً: فرع كامب شيزار)" />
          <select className="input" style={{ maxWidth: 190 }} value={newParent} onChange={(event) => setNewParent(event.target.value)}>
            <option value="">ألبوم رئيسي</option>
            {tops.map((album) => (
              <option key={album.id} value={album.id}>
                جوه: {album.title}
              </option>
            ))}
          </select>
          <button className="btn btn--primary" type="submit" disabled={busy || !newAlbum.trim()}>
            إضافة
          </button>
        </form>
        <p className="hint">تقدر تعمل ألبومات جوه ألبومات (لحد مستويين ظاهرين في الموقع) وتحدد الغلاف من صور الألبوم.</p>
      </div>

      <div className="panel">
        <h2>
          <Icon name="camera" size={16} /> إضافة صور بالجملة
        </h2>
        <form onSubmit={bulkAdd} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <textarea
            className="textarea"
            style={{ minHeight: 108, direction: 'ltr', textAlign: 'left' }}
            value={bulk}
            onChange={(event) => setBulk(event.target.value)}
            placeholder={'https://raw.githubusercontent.com/user/repo/main/gallery/1.jpg\nhttps://raw.githubusercontent.com/user/repo/main/gallery/2.jpg'}
          />
          <div className="actions">
            <select className="input" style={{ maxWidth: 210 }} value={bulkAlbum} onChange={(event) => setBulkAlbum(event.target.value)}>
              <option value="">بدون ألبوم</option>
              {data.albums.map((album) => (
                <option key={album.id} value={album.id}>
                  {album.title}
                </option>
              ))}
            </select>
            <label className="switch">
              <input type="checkbox" checked={useCdn} onChange={(event) => setUseCdn(event.target.checked)} />
              تحويل GitHub لـ jsDelivr
            </label>
            <span style={{ flex: 1 }} />
            <span className="badge">{urls.length} لينك</span>
            <button className="btn btn--primary" type="submit" disabled={busy || !urls.length}>
              إضافة الصور
            </button>
          </div>
        </form>
      </div>

      <div className="panel">
        <h2>
          <Icon name="grid" size={16} /> الألبومات <span className="num">{data.albums.length}</span>
        </h2>
        {data.albums.length === 0 ? (
          <div className="empty">مفيش ألبومات لسه.</div>
        ) : (
          <Sortable
            items={data.albums}
            onReorder={async (items) => {
              await saveOrder('albums', items)
              await reload()
            }}
          >
            {data.albums.map((album) => (
              <SortRow key={album.id} id={album.id}>
                <AlbumRow album={album} data={data} reload={reload} />
              </SortRow>
            ))}
          </Sortable>
        )}
      </div>

      <div className="panel">
        <h2>
          <Icon name="image" size={16} /> الصور <span className="num">{data.photos.length}</span>
        </h2>
        {data.photos.length > 0 && (
          <div className="actions">
            <input
              type="checkbox"
              aria-label="تحديد كل الصور"
              checked={selected.length === data.photos.length}
              onChange={(event) => setSelected(event.target.checked ? data.photos.map((photo) => photo.id) : [])}
            />
            <span className="hint">تحديد الكل</span>
            {selected.length > 0 && (
              <button className="btn btn--danger" onClick={removeSelected} disabled={busy}>
                حذف المختار ({selected.length})
              </button>
            )}
          </div>
        )}
        {data.photos.length === 0 ? (
          <div className="empty">مفيش صور لسه — ضيف أول صور من فوق.</div>
        ) : (
          <Sortable
            items={data.photos}
            onReorder={async (items) => {
              await saveOrder('photos', items)
              await reload()
            }}
          >
            {data.photos.map((photo) => (
              <SortRow key={photo.id} id={photo.id}>
                <PhotoRow
                  photo={photo}
                  data={data}
                  reload={reload}
                  selected={selected.includes(photo.id)}
                  onSelect={(checked) =>
                    setSelected((current) => (checked ? [...current, photo.id] : current.filter((id) => id !== photo.id)))
                  }
                />
              </SortRow>
            ))}
          </Sortable>
        )}
      </div>
    </>
  )
}

/* --------------------------------- الروابط -------------------------------- */

function LinkRowEditor({ link, sections, reload }: { link: LinkRow; sections: Section[]; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [form, setForm] = useState({
    title: link.title,
    url: link.url,
    type: link.type,
    icon: link.icon,
    section_id: link.section_id ? String(link.section_id) : '',
    visible: Boolean(link.visible),
  })
  const [busy, setBusy] = useState(false)
  const initial = {
    title: link.title,
    url: link.url,
    type: link.type,
    icon: link.icon,
    section_id: link.section_id ? String(link.section_id) : '',
    visible: Boolean(link.visible),
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  useDirty(dirty)

  async function save() {
    setBusy(true)
    try {
      await api(`/api/admin/links/${link.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...form, section_id: form.section_id ? Number(form.section_id) : null }),
      })
      notify('تم حفظ اللينك')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!confirm(`تحذف "${link.title}"؟`)) return
    setBusy(true)
    try {
      await api(`/api/admin/links/${link.id}`, { method: 'DELETE' })
      notify('تم حذف اللينك')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <div className="row-fields">
        <input className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="العنوان" />
        <input className="input" dir="ltr" value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} placeholder="https://facebook.com/..." />
      </div>
      <div className="grid-3">
        <select className="input" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as LinkRow['type'] })}>
          <option value="url">لينك موقع</option>
          <option value="whatsapp">واتساب</option>
          <option value="phone">تليفون</option>
          <option value="email">إيميل</option>
        </select>
        <select className="input" value={form.icon} onChange={(event) => setForm({ ...form, icon: event.target.value })}>
          {ICONS.map((icon) => (
            <option key={icon} value={icon}>
              {ICON_LABELS[icon] || icon}
            </option>
          ))}
        </select>
        <select className="input" value={form.section_id} onChange={(event) => setForm({ ...form, section_id: event.target.value })}>
          <option value="">بدون قسم</option>
          {sections.map((section) => (
            <option key={section.id} value={section.id}>
              {section.title}
            </option>
          ))}
        </select>
      </div>
      <div className="actions">
        {dirty && <span className="badge badge--dirty">غير محفوظ</span>}
        <label className="switch">
          <input type="checkbox" checked={form.visible} onChange={(event) => setForm({ ...form, visible: event.target.checked })} />
          ظاهر
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn btn--primary" onClick={save} disabled={busy || !dirty}>
          حفظ
        </button>
        <button className="btn btn--danger" onClick={remove} disabled={busy}>
          حذف
        </button>
      </div>
    </div>
  )
}

function LinksTab({ data, reload }: { data: SiteData; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [newSection, setNewSection] = useState('')
  const [draft, setDraft] = useState({ title: '', url: '', type: 'url', icon: 'link', section_id: '' })
  const [busy, setBusy] = useState(false)

  async function addSection(event: React.FormEvent) {
    event.preventDefault()
    if (!newSection.trim()) return
    setBusy(true)
    try {
      await api('/api/admin/link_sections', { method: 'POST', body: JSON.stringify({ title: newSection.trim(), visible: true }) })
      setNewSection('')
      notify('تمت إضافة القسم')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  async function addLink(event: React.FormEvent) {
    event.preventDefault()
    if (!draft.title.trim() || !draft.url.trim()) return
    setBusy(true)
    try {
      await api('/api/admin/links', {
        method: 'POST',
        body: JSON.stringify({ ...draft, section_id: draft.section_id ? Number(draft.section_id) : null, visible: true }),
      })
      setDraft({ ...draft, title: '', url: '' })
      notify('تمت إضافة اللينك')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="panel">
        <h2>
          <Icon name="plus" size={16} /> إضافة قسم
        </h2>
        <form className="actions" onSubmit={addSection}>
          <input className="input" style={{ flex: 1, minWidth: 160 }} value={newSection} onChange={(event) => setNewSection(event.target.value)} placeholder="اسم القسم (مثلاً: صفحاتنا على فيسبوك)" />
          <button className="btn btn--primary" type="submit" disabled={busy || !newSection.trim()}>
            إضافة القسم
          </button>
        </form>
        <p className="hint">الأقسام بتظهر كعناوين فوق مجموعات اللينكات في صفحة الموقع.</p>
      </div>

      <div className="panel">
        <h2>
          <Icon name="link" size={16} /> إضافة لينك
        </h2>
        <form onSubmit={addLink} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div className="row-fields">
            <input className="input" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="العنوان" />
            <input className="input" dir="ltr" value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} placeholder="https://" />
          </div>
          <div className="grid-3">
            <select className="input" value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}>
              <option value="url">لينك موقع</option>
              <option value="whatsapp">واتساب</option>
              <option value="phone">تليفون</option>
              <option value="email">إيميل</option>
            </select>
            <select className="input" value={draft.icon} onChange={(event) => setDraft({ ...draft, icon: event.target.value })}>
              {ICONS.map((icon) => (
                <option key={icon} value={icon}>
                  {ICON_LABELS[icon] || icon}
                </option>
              ))}
            </select>
            <select className="input" value={draft.section_id} onChange={(event) => setDraft({ ...draft, section_id: event.target.value })}>
              <option value="">بدون قسم</option>
              {data.sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.title}
                </option>
              ))}
            </select>
          </div>
          <div className="actions">
            <span style={{ flex: 1 }} />
            <button className="btn btn--primary" type="submit" disabled={busy}>
              إضافة اللينك
            </button>
          </div>
        </form>
      </div>

      {data.sections.length === 0 && <div className="empty">مفيش أقسام لسه.</div>}

      {data.sections.map((section) => (
        <div className="panel" key={section.id}>
          <h2>
            <Icon name="grid" size={16} /> {section.title} <span className="num">{section.links.length}</span>
          </h2>
          {section.links.length === 0 ? (
            <div className="empty">مفيش لينكات في القسم ده.</div>
          ) : (
            <Sortable
              items={section.links}
              onReorder={async (items) => {
                await saveOrder('links', items)
                await reload()
              }}
            >
              {section.links.map((link) => (
                <SortRow key={link.id} id={link.id}>
                  <LinkRowEditor link={link} sections={data.sections} reload={reload} />
                </SortRow>
              ))}
            </Sortable>
          )}
        </div>
      ))}

      {data.looseLinks.length > 0 && (
        <div className="panel">
          <h2>
            <Icon name="link" size={16} /> لينكات بدون قسم <span className="num">{data.looseLinks.length}</span>
          </h2>
          <Sortable
            items={data.looseLinks}
            onReorder={async (items) => {
              await saveOrder('links', items)
              await reload()
            }}
          >
            {data.looseLinks.map((link) => (
              <SortRow key={link.id} id={link.id}>
                <LinkRowEditor link={link} sections={data.sections} reload={reload} />
              </SortRow>
            ))}
          </Sortable>
        </div>
      )}
    </>
  )
}

/* -------------------------------- بيانات المحل ---------------------------- */

function ShopTab({ data, reload }: { data: SiteData; reload: () => Promise<void> }) {
  const notify = useContext(ToastCtx)
  const [form, setForm] = useState({
    name: data.shop.name,
    tagline: data.shop.tagline,
    about: data.shop.about,
    logo_url: data.shop.logo_url,
    main_phone: data.shop.main_phone,
    main_whatsapp: data.shop.main_whatsapp,
    accent_color: data.shop.accent_color,
    theme: data.shop.theme,
    seo_title: data.shop.seo_title,
    seo_description: data.shop.seo_description,
    share_image_url: data.shop.share_image_url,
    qr_url: data.shop.qr_url || '',
    hours_json: data.shop.hours_json,
  })
  const [busy, setBusy] = useState(false)
  const initial = {
    name: data.shop.name,
    tagline: data.shop.tagline,
    about: data.shop.about,
    logo_url: data.shop.logo_url,
    main_phone: data.shop.main_phone,
    main_whatsapp: data.shop.main_whatsapp,
    accent_color: data.shop.accent_color,
    theme: data.shop.theme,
    seo_title: data.shop.seo_title,
    seo_description: data.shop.seo_description,
    share_image_url: data.shop.share_image_url,
    qr_url: data.shop.qr_url || '',
    hours_json: data.shop.hours_json,
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  useDirty(dirty)

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<any>) => setForm({ ...form, [key]: event.target.value })

  async function save() {
    setBusy(true)
    try {
      await api('/api/admin/shop', { method: 'PUT', body: JSON.stringify(form) })
      notify('تم حفظ بيانات المحل')
      await reload()
    } catch (err: any) {
      notify(err.message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="panel">
        <h2>
          <Icon name="star" size={16} /> هوية المحل
        </h2>
        <div className="row-fields">
          <label className="field">
            <span>اسم المحل</span>
            <input className="input" value={form.name} onChange={set('name')} />
          </label>
          <label className="field">
            <span>الجملة التعريفية</span>
            <input className="input" value={form.tagline} onChange={set('tagline')} />
          </label>
        </div>
        <label className="field">
          <span>نبذة عن المحل</span>
          <textarea className="textarea" value={form.about} onChange={set('about')} />
        </label>
        <label className="field">
          <span>لينك اللوجو</span>
          <input className="input" dir="ltr" value={form.logo_url} onChange={set('logo_url')} placeholder="/logo.webp" />
        </label>
        <div className="actions">
          <ImageThumb url={form.logo_url} />
          <span className="hint">اللوجو الحالي محفوظ في الموقع على <code>/logo.webp</code>.</span>
        </div>
      </div>

      <div className="panel">
        <h2>
          <Icon name="phone" size={16} /> أرقام التواصل
        </h2>
        <div className="row-fields">
          <label className="field">
            <span>التليفون الرئيسي</span>
            <input className="input" dir="ltr" value={form.main_phone} onChange={set('main_phone')} />
          </label>
          <label className="field">
            <span>واتساب رئيسي (بصيغة دولية)</span>
            <input className="input" dir="ltr" value={form.main_whatsapp} onChange={set('main_whatsapp')} placeholder="201223381405" />
          </label>
        </div>
        <p className="hint">أزرار «اتصل» و«واتساب» في الصفحة بتفتح قائمة الفروع، فالأرقام الأساسية موجودة في تبويب الفروع.</p>
      </div>

      <div className="panel">
        <h2>
          <Icon name="clock" size={16} /> مواعيد العمل
        </h2>
        <HoursEditor value={form.hours_json} onChange={(json) => setForm({ ...form, hours_json: json })} />
        <p className="hint">{hoursSummary(parseHours(form.hours_json)) || 'مفيش مواعيد متظبطة'}</p>
      </div>

      <div className="panel">
        <h2>
          <Icon name="eye" size={16} /> الشكل والسيو
        </h2>
        <div className="row-fields">
          <label className="field">
            <span>اللون الأساسي</span>
            <div className="actions">
              <input type="color" className="input" style={{ width: 64, padding: 4 }} value={form.accent_color} onChange={set('accent_color')} />
              <input className="input" dir="ltr" value={form.accent_color} onChange={set('accent_color')} />
            </div>
          </label>
          <label className="field">
            <span>المظهر</span>
            <select className="input" value={form.theme} onChange={set('theme')}>
              <option value="light">فاتح (كريمي)</option>
              <option value="dark">غامق</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span>عنوان السيو (يظهر في جوجل وواتساب)</span>
          <input className="input" value={form.seo_title} onChange={set('seo_title')} />
        </label>
        <label className="field">
          <span>وصف السيو</span>
          <textarea className="textarea" value={form.seo_description} onChange={set('seo_description')} />
        </label>
        <label className="field">
          <span>صورة المشاركة (لينك كامل)</span>
          <input className="input" dir="ltr" value={form.share_image_url} onChange={set('share_image_url')} placeholder="https://raw.githubusercontent.com/..." />
        </label>
        <label className="field">
          <span>لينك كود الـ QR (سيبه فاضي = رابط الموقع الحالي)</span>
          <input className="input" dir="ltr" value={form.qr_url} onChange={set('qr_url')} placeholder="https://..." />
        </label>
        <p className="hint">ده اللينك اللي هيتحوّل لكود QR في آخر الصفحة، غيّره لو عايز الكود يفتح صفحة تانية (مثلاً لينك جوجل ماب).</p>
      </div>

      <div className="actions" style={{ position: 'sticky', bottom: 12, zIndex: 10 }}>
        <button className="btn btn--primary" onClick={save} disabled={busy || !dirty} style={{ minHeight: 46, flex: 1 }}>
          {busy ? 'بيحفظ…' : dirty ? 'حفظ التعديلات' : 'كل حاجة متحفظة'}
        </button>
      </div>
    </>
  )
}

/* --------------------------------- التطبيق -------------------------------- */

type Tab = 'products' | 'branches' | 'albums' | 'links' | 'shop'

function App() {
  const [me, setMe] = useState<boolean | null>(null)
  const [data, setData] = useState<SiteData | null>(null)
  const [tab, setTab] = useState<Tab>('products')
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null)

  const notify = useCallback((message: string, error = false) => {
    setToast({ message, error })
    window.setTimeout(() => setToast(null), 3200)
  }, [])

  const reload = useCallback(async () => {
    const fresh = await api<SiteData>('/api/admin/site')
    setData(fresh)
    applyThemeSafe(fresh.shop)
  }, [])

  const refreshMe = useCallback(() => {
    api<{ ok: boolean }>('/api/me')
      .then(async (result) => {
        setMe(result.ok)
        if (result.ok) await reload()
      })
      .catch(() => setMe(false))
  }, [reload])

  useEffect(refreshMe, [refreshMe])

  async function logout() {
    await api('/api/logout', { method: 'POST' })
    setMe(false)
    setData(null)
  }

  if (me === null) {
    return (
      <div className="admin">
        <div className="skel" style={{ height: 44, marginBottom: 12 }} />
        <div className="skel" style={{ height: 220 }} />
      </div>
    )
  }

  if (!me) {
    return (
      <ToastCtx.Provider value={notify}>
        <Login onDone={refreshMe} />
      </ToastCtx.Provider>
    )
  }

  if (!data) {
    return (
      <div className="admin">
        <div className="skel" style={{ height: 220 }} />
      </div>
    )
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'products', label: 'المنتجات' },
    { id: 'branches', label: 'الفروع' },
    { id: 'albums', label: 'الألبومات والصور' },
    { id: 'links', label: 'اللينكات' },
    { id: 'shop', label: 'بيانات المحل' },
  ]

  return (
    <ToastCtx.Provider value={notify}>
      <div className="admin">
        <div className="admin-bar">
          <div className="admin-brand">
            <img src={data.shop.logo_url || '/logo.webp'} alt="" />
            {data.shop.name || 'طيور الرشيدي'}
          </div>
          <div className="actions">
            <a className="btn btn--ghost" href="/" target="_blank" rel="noreferrer">
              عرض الموقع ↗
            </a>
            <button className="btn" onClick={logout}>
              خروج
            </button>
          </div>
        </div>

        <div className="tabs">
          {tabs.map((item) => (
            <button key={item.id} className={`tab${tab === item.id ? ' is-active' : ''}`} onClick={() => setTab(item.id)} type="button">
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'products' && <ProductsTab data={data} reload={reload} />}
        {tab === 'branches' && <BranchesTab data={data} reload={reload} />}
        {tab === 'albums' && <AlbumsTab data={data} reload={reload} />}
        {tab === 'links' && <LinksTab data={data} reload={reload} />}
        {tab === 'shop' && <ShopTab data={data} reload={reload} />}

        {toast && <div className={`toast${toast.error ? ' toast--error' : ''}`}>{toast.message}</div>}
      </div>
    </ToastCtx.Provider>
  )
}

function applyThemeSafe(shop: Shop) {
  const root = document.documentElement
  root.dataset.theme = shop.theme === 'dark' ? 'dark' : 'light'
  root.style.setProperty('--accent', shop.accent_color || '#b3202a')
  root.style.setProperty('--on-accent', textOn(shop.accent_color || '#b3202a'))
}

createRoot(document.getElementById('admin-root')!).render(<App />)
