export type Shop = {
  id: number
  name: string
  tagline: string
  about: string
  logo_url: string
  main_phone: string
  main_whatsapp: string
  hours_json: string
  accent_color: string
  theme: 'light' | 'dark'
  seo_title: string
  seo_description: string
  share_image_url: string
  qr_url: string
}

export type Branch = {
  id: number
  name: string
  address: string
  phone: string
  whatsapp: string
  hours_json: string
  map_url: string
  position: number
  visible: number
}

export type Category = {
  id: number
  parent_id: number | null
  name: string
  position: number
  visible: number
}

export type Product = {
  id: number
  category_id: number | null
  name: string
  description: string
  image_url: string
  position: number
  visible: number
}

export type Album = {
  id: number
  parent_id: number | null
  title: string
  description: string
  cover_url: string
  position: number
  visible: number
  featured: number
}

export type Photo = {
  id: number
  album_id: number | null
  url: string
  caption: string
  position: number
}

export type LinkRow = {
  id: number
  section_id: number | null
  title: string
  url: string
  type: 'url' | 'whatsapp' | 'phone' | 'email'
  icon: string
  position: number
  visible: number
}

export type Section = {
  id: number
  title: string
  position: number
  visible: number
  links: LinkRow[]
}

export type SiteData = {
  shop: Shop
  branches: Branch[]
  categories: Category[]
  products: Product[]
  albums: Album[]
  photos: Photo[]
  sections: Section[]
  looseLinks: LinkRow[]
}

export type Hours = Record<string, { open?: string; close?: string }>

export const DEFAULT_HOURS: Hours = {
  0: { open: '08:00', close: '20:00' },
  1: { open: '08:00', close: '20:00' },
  2: { open: '08:00', close: '20:00' },
  3: { open: '08:00', close: '20:00' },
  4: { open: '08:00', close: '20:00' },
  5: { open: '08:00', close: '20:00' },
  6: { open: '08:00', close: '20:00' },
}

export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    ...init,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as any)?.error || 'حدث خطأ غير متوقع')
  return data as T
}

export function parseHours(raw: string | undefined | null): Hours {
  try {
    const parsed = JSON.parse(raw || '{}')
    if (parsed && typeof parsed === 'object') return parsed as Hours
  } catch {
    /* تجاهل */
  }
  return {}
}

export function whatsappLink(number: string, text = '') {
  const digits = String(number || '').replace(/[^\d]/g, '')
  if (!digits) return ''
  const query = text ? `?text=${encodeURIComponent(text)}` : ''
  return `https://wa.me/${digits}${query}`
}

export function phoneLink(number: string) {
  const value = String(number || '').trim()
  if (!value) return ''
  return `tel:${value.replace(/\s+/g, '')}`
}

export function mapsLink(branch: { map_url?: string; address?: string; name?: string }) {
  if (branch.map_url) return branch.map_url
  const query = [branch.name, branch.address, 'الإسكندرية'].filter(Boolean).join(' ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

/** يحوّل روابط raw.githubusercontent.com لـ jsDelivr */
export function toJsdelivr(url: string) {
  const value = String(url || '').trim()
  const match = value.match(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/i)
  if (!match) return value
  const [, user, repo, branch, filePath] = match
  return `https://cdn.jsdelivr.net/gh/${user}/${repo}@${branch}/${filePath}`
}

export function normalizeImageUrl(url: string, useCdn: boolean) {
  const value = String(url || '').trim()
  if (!value) return ''
  return useCdn ? toJsdelivr(value) : value
}

/** الوقت الحالي في القاهرة */
export function cairoNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date())
  const get = (type: string) => parts.find((p) => p.type === type)?.value || ''
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  const day = map[get('weekday')] ?? 0
  const hour = Number(get('hour')) % 24
  const minute = Number(get('minute'))
  return { day, minutes: hour * 60 + minute }
}

function toMinutes(value: string | undefined) {
  if (!value) return null
  const [h, m] = value.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null
  return h * 60 + m
}

export function isOpenNow(hours: Hours, now = cairoNow()) {
  const today = hours[String(now.day)]
  const todayOpen = toMinutes(today?.open)
  const todayClose = toMinutes(today?.close)
  if (todayOpen !== null && todayClose !== null) {
    if (todayClose > todayOpen) {
      if (now.minutes >= todayOpen && now.minutes < todayClose) return true
    } else if (now.minutes >= todayOpen) {
      return true // شغال لحد بعد منتصف الليل
    }
  }
  const yesterday = hours[String((now.day + 6) % 7)]
  const yOpen = toMinutes(yesterday?.open)
  const yClose = toMinutes(yesterday?.close)
  if (yOpen !== null && yClose !== null && yClose <= yOpen && now.minutes < yClose) return true
  return false
}

function clock(value: string) {
  const [h, m] = value.split(':').map(Number)
  const suffix = h >= 12 ? 'م' : 'ص'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${String(m || 0).padStart(2, '0')} ${suffix}`
}

export function hoursSummary(hours: Hours) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => hours[String(d)]).filter((s) => s?.open && s?.close)
  if (!days.length) return ''
  const ranges = new Set(days.map((s) => `${s.open}-${s.close}`))
  if (days.length === 7 && ranges.size === 1) {
    return `يومياً من ${clock(days[0].open!)} لـ ${clock(days[0].close!)}`
  }
  if (ranges.size === 1) {
    return `${days.length} أيام في الأسبوع من ${clock(days[0].open!)} لـ ${clock(days[0].close!)}`
  }
  return 'مواعيد مختلفة على مدار الأسبوع'
}

export function textOn(hex: string) {
  const value = (hex || '').replace('#', '').trim()
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  if (full.length !== 6) return '#ffffff'
  const r = parseInt(full.slice(0, 2), 16) / 255
  const g = parseInt(full.slice(2, 4), 16) / 255
  const b = parseInt(full.slice(4, 6), 16) / 255
  const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  return luminance > 0.45 ? '#20140f' : '#ffffff'
}

export function applyTheme(shop?: Shop | null) {
  const root = document.documentElement
  if (!shop) return
  root.dataset.theme = shop.theme === 'dark' ? 'dark' : 'light'
  const accent = shop.accent_color || '#b3202a'
  root.style.setProperty('--accent', accent)
  root.style.setProperty('--on-accent', textOn(accent))
}

export function fileTitle(url: string) {
  const clean = String(url || '').split(/[?#]/)[0]
  const name = clean.split('/').pop() || ''
  try {
    return decodeURIComponent(name).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim()
  } catch {
    return name.replace(/\.[a-z0-9]{2,5}$/i, '')
  }
}

export function isValidHttpUrl(url: string) {
  return /^https?:\/\/[^\s]+\.[^\s]+/i.test(String(url || '').trim())
}
