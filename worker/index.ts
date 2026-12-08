/**
 * طيور الرشيدي — Cloudflare Worker
 * يخدم الموقع + الـ API + الملفات الثابتة. الداتا على D1.
 * الصور بتتخزن كروابط (GitHub / jsDelivr / أي رابط مباشر) — مفيش رفع ملفات.
 */

type Env = {
  ASSETS: { fetch: (req: Request) => Promise<Response> }
  DB: any
  ADMIN_PASSWORD?: string
}

const SESSION_MAX_AGE = 7 * 24 * 60 * 60
const COOKIE = 'tr_session'

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS shop (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     name TEXT NOT NULL DEFAULT '',
     tagline TEXT NOT NULL DEFAULT '',
     about TEXT NOT NULL DEFAULT '',
     logo_url TEXT NOT NULL DEFAULT '',
     main_phone TEXT NOT NULL DEFAULT '',
     main_whatsapp TEXT NOT NULL DEFAULT '',
     hours_json TEXT NOT NULL DEFAULT '{}',
     accent_color TEXT NOT NULL DEFAULT '#b3202a',
     theme TEXT NOT NULL DEFAULT 'light',
     seo_title TEXT NOT NULL DEFAULT '',
     seo_description TEXT NOT NULL DEFAULT '',
     share_image_url TEXT NOT NULL DEFAULT '',
     qr_url TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE TABLE IF NOT EXISTS branches (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL DEFAULT '',
     address TEXT NOT NULL DEFAULT '',
     phone TEXT NOT NULL DEFAULT '',
     whatsapp TEXT NOT NULL DEFAULT '',
     hours_json TEXT NOT NULL DEFAULT '{}',
     map_url TEXT NOT NULL DEFAULT '',
     position INTEGER NOT NULL DEFAULT 0,
     visible INTEGER NOT NULL DEFAULT 1
   )`,
  `CREATE TABLE IF NOT EXISTS categories (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     parent_id INTEGER,
     name TEXT NOT NULL DEFAULT '',
     position INTEGER NOT NULL DEFAULT 0,
     visible INTEGER NOT NULL DEFAULT 1
   )`,
  `CREATE TABLE IF NOT EXISTS products (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     category_id INTEGER,
     name TEXT NOT NULL DEFAULT '',
     description TEXT NOT NULL DEFAULT '',
     image_url TEXT NOT NULL DEFAULT '',
     position INTEGER NOT NULL DEFAULT 0,
     visible INTEGER NOT NULL DEFAULT 1
   )`,
  `CREATE TABLE IF NOT EXISTS albums (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     parent_id INTEGER,
     title TEXT NOT NULL DEFAULT '',
     description TEXT NOT NULL DEFAULT '',
     cover_url TEXT NOT NULL DEFAULT '',
     position INTEGER NOT NULL DEFAULT 0,
     visible INTEGER NOT NULL DEFAULT 1,
     featured INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS photos (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     album_id INTEGER,
     url TEXT NOT NULL DEFAULT '',
     caption TEXT NOT NULL DEFAULT '',
     position INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS link_sections (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     title TEXT NOT NULL DEFAULT '',
     position INTEGER NOT NULL DEFAULT 0,
     visible INTEGER NOT NULL DEFAULT 1
   )`,
  `CREATE TABLE IF NOT EXISTS links (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     section_id INTEGER,
     title TEXT NOT NULL DEFAULT '',
     url TEXT NOT NULL DEFAULT '',
     type TEXT NOT NULL DEFAULT 'url',
     icon TEXT NOT NULL DEFAULT 'link',
     position INTEGER NOT NULL DEFAULT 0,
     visible INTEGER NOT NULL DEFAULT 1
   )`,
  `CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_photos_album ON photos(album_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_categories_parent ON categories(parent_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_albums_parent ON albums(parent_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_links_section ON links(section_id, position)`,
]

const MIGRATIONS = ["ALTER TABLE shop ADD COLUMN qr_url TEXT NOT NULL DEFAULT ''"]

const HOURS = JSON.stringify({
  0: { open: '08:00', close: '20:00' },
  1: { open: '08:00', close: '20:00' },
  2: { open: '08:00', close: '20:00' },
  3: { open: '08:00', close: '20:00' },
  4: { open: '08:00', close: '20:00' },
  5: { open: '08:00', close: '20:00' },
  6: { open: '08:00', close: '20:00' },
})

/* ---------------------------------- أدوات --------------------------------- */

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  })
}

const enc = new TextEncoder()

function b64url(bytes: Uint8Array) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function sign(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return b64url(new Uint8Array(sig))
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function makeSession(password: string) {
  const exp = Date.now() + SESSION_MAX_AGE * 1000
  return `${exp}.${await sign(password, `session:${exp}`)}`
}

async function sessionValid(req: Request, password: string) {
  const cookie = req.headers.get('cookie') || ''
  const match = cookie.match(/(?:^|;\s*)tr_session=([^;]+)/)
  if (!match) return false
  const raw = decodeURIComponent(match[1])
  const idx = raw.indexOf('.')
  if (idx < 0) return false
  const exp = Number(raw.slice(0, idx))
  const sig = raw.slice(idx + 1)
  if (!Number.isFinite(exp) || Date.now() > exp) return false
  return safeEqual(sig, await sign(password, `session:${exp}`))
}

function esc(value: string) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/* --------------------------------- قاعدة البيانات ------------------------ */

let dbReady = false

async function ensureDb(db: any) {
  if (dbReady) return
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)))
  for (const sql of MIGRATIONS) {
    try {
      await db.prepare(sql).run()
    } catch {
      /* العمود موجود بالفعل */
    }
  }
  const row = await db.prepare('SELECT COUNT(*) AS c FROM shop').first()
  if (!row || Number(row.c) === 0) await seedDb(db)
  dbReady = true
}

async function seedDb(db: any) {
  await db
    .prepare(
      `INSERT INTO shop (id,name,tagline,about,logo_url,main_phone,main_whatsapp,hours_json,accent_color,theme,seo_title,seo_description,share_image_url)
       VALUES (1,?,?,?,?,?,?,?,?,?,?,?,'')`,
    )
    .bind(
      'طيور الرشيدي',
      'فراخ وبلدي وبط ورومي ومتبلات طازة كل يوم',
      'طيور الرشيدي — دواجن طازجة ومتبلات يومية في الإسكندرية. اختيار يومي، نظافة كاملة، وتوصيل لباب البيت.',
      '/logo.webp',
      '035900717',
      '201223381405',
      HOURS,
      '#b3202a',
      'light',
      'طيور الرشيدي | دواجن ومتبلات طازة في الإسكندرية',
      'فراخ بيضاء وبلدي، بط ورومي، حمام وسمان، ومتبلات يومية من طيور الرشيدي — فروع في كامب شيزار وسموحة وبحري.',
    )
    .run()

  const branches = [
    ['كامب شيزار (الفرع الرئيسي)', 'كامب شيزار، الإسكندرية', '01223381405', '201223381405', 'https://maps.app.goo.gl/7dN6WUnmkbq5kWK27'],
    ['سموحة', 'سموحة، الإسكندرية', '01226151455', '201226151455', ''],
    ['بحري', 'بحري، الإسكندرية', '01282398999', '201130834992', ''],
  ]
  for (const [i, b] of branches.entries()) {
    await db
      .prepare('INSERT INTO branches (name,address,phone,whatsapp,hours_json,map_url,position,visible) VALUES (?,?,?,?,?,?,?,1)')
      .bind(b[0], b[1], b[2], b[3], HOURS, b[4], i)
      .run()
  }

  const categories: [string, string | null][] = [
    ['فراخ', null],
    ['فراخ حية', 'فراخ'],
    ['أجزاء الفراخ', 'فراخ'],
    ['بط ورومي', null],
    ['بط', 'بط ورومي'],
    ['رومي', 'بط ورومي'],
    ['متبلات', null],
    ['حمام وسمان', null],
  ]
  const ids: Record<string, number> = {}
  let p = 0
  for (const [name, parent] of categories) {
    const res = await db
      .prepare('INSERT INTO categories (parent_id,name,position,visible) VALUES (?,?,?,1)')
      .bind(parent ? ids[parent] : null, name, p++)
      .run()
    ids[name] = Number(res.meta.last_row_id)
  }

  const products: [string, string][] = [
    ['فراخ حية', 'أبيض حي|فراخ بيضاء طازة، تتجهز قدامك'],
    ['فراخ حية', 'بلدي حي|فراخ بلدي بمذاقها الأصيل'],
    ['فراخ حية', 'بلدي حر|بلدي حر طبيعي ١٠٠٪'],
    ['فراخ حية', 'فراخ أمهات|فراخ أمهات للطلبات الخاصة'],
    ['أجزاء الفراخ', 'صدور بالعظم|صدور فراخ طازة بالعظم'],
    ['أجزاء الفراخ', 'صدور بلدي بالعظم|صدور بلدي بالعظم'],
    ['أجزاء الفراخ', 'وراك بالعظم|وراك فراخ طازة بالعظم'],
    ['أجزاء الفراخ', 'وراك بلدي بالعظم|وراك بلدي بالعظم'],
    ['أجزاء الفراخ', 'شيش|شيش فراخ مخلّي وطازج'],
    ['أجزاء الفراخ', 'بانية|بانية فراخ مخلّية'],
    ['أجزاء الفراخ', 'دبابيس|دبابيس فراخ طازة'],
    ['أجزاء الفراخ', 'جناح|أجنحة فراخ'],
    ['أجزاء الفراخ', 'مفروم|فراخ مفرومة طازة'],
    ['أجزاء الفراخ', 'كبدة|كبدة فراخ طازة'],
    ['بط', 'بط فلاحي|بط فلاحي طازج'],
    ['بط', 'بط مسكوفي|بط مسكوفي طازج'],
    ['بط', 'مكعبات بط|ميكس صدور ووراك جاهز'],
    ['بط', 'صدور بط|صدور بط طازة'],
    ['بط', 'وراك بط|وراك بط طازة'],
    ['رومي', 'رومي أبيض كامل|رومي أبيض كامل'],
    ['رومي', 'رومي بلدي|رومي بلدي طازج'],
    ['رومي', 'مكعبات رومي|ميكس صدور ووراك'],
    ['رومي', 'روستو رومي|روستو رومي مجهّز'],
    ['رومي', 'وراك رومي|وراك رومي طازة'],
    ['متبلات', 'شيش متبل|شيش متبل جاهز للشواء'],
    ['متبلات', 'شيش وراك متبل|وراك متبل'],
    ['متبلات', 'شيش صدور متبل|صدور متبلة'],
    ['متبلات', 'كفتة فراخ|كفتة فراخ متبلة'],
    ['متبلات', 'ستربس متبل|ستربس فراخ متبل'],
    ['متبلات', 'بانية متبل|بانية متبلة'],
    ['متبلات', 'ناجتس|ناجتس فراخ'],
    ['متبلات', 'كرسبي|قطع كرسبي متبلة'],
    ['متبلات', 'كفتة أرز ولحم|كفتة أرز ولحم جاهزة'],
    ['متبلات', 'جوز حمام كذاب|حمام كذاب متبل'],
    ['حمام وسمان', 'حمام|حمام طازج'],
    ['حمام وسمان', 'سمان|سمان طازج'],
  ]
  let q = 0
  for (const [cat, line] of products) {
    const [name, description] = line.split('|')
    await db
      .prepare('INSERT INTO products (category_id,name,description,image_url,position,visible) VALUES (?,?,?,\'\',?,1)')
      .bind(ids[cat], name, description, q++)
      .run()
  }

  const albums: [string, number][] = [
    ['الفرع الرئيسي — كامب شيزار', 1],
    ['منتجاتنا', 0],
    ['المتبلات', 0],
  ]
  for (const [i, [title, featured]] of albums.entries()) {
    await db
      .prepare('INSERT INTO albums (parent_id,title,description,cover_url,position,visible,featured) VALUES (NULL,?,?,\'\',?,1,?)')
      .bind(title, '', i, featured)
      .run()
  }

  const sec = await db
    .prepare('INSERT INTO link_sections (title,position,visible) VALUES (?,0,1)')
    .bind('صفحاتنا على فيسبوك')
    .run()
  const sid = Number(sec.meta.last_row_id)
  const pages: [string, string][] = [
    ['طيور الرشيدي — الصفحة الرئيسية', 'https://www.facebook.com/TyorElrshedy'],
    ['طيور الرشيدي — سموحة', 'https://www.facebook.com/Tyor.Elrshedy.Smouha'],
    ['طيور الرشيدي — صفحة فرعية ١', 'https://www.facebook.com/profile.php?id=61565012829598'],
    ['طيور الرشيدي — صفحة فرعية ٢', 'https://www.facebook.com/profile.php?id=61572098892456'],
  ]
  for (const [i, [title, url]] of pages.entries()) {
    await db
      .prepare('INSERT INTO links (section_id,title,url,type,icon,position,visible) VALUES (?,?,?,?,?,?,1)')
      .bind(sid, title, url, 'url', 'facebook', i)
      .run()
  }
}

/* --------------------------------- التحقق -------------------------------- */

type FieldType = 'text' | 'long' | 'url' | 'contact' | 'int' | 'bool' | 'enum'

const TABLES: Record<string, Record<string, FieldType>> = {
  branches: { name: 'text', address: 'text', phone: 'text', whatsapp: 'text', hours_json: 'long', map_url: 'url', visible: 'bool' },
  categories: { parent_id: 'int', name: 'text', visible: 'bool' },
  products: { category_id: 'int', name: 'text', description: 'text', image_url: 'url', visible: 'bool' },
  albums: { parent_id: 'int', title: 'text', description: 'text', cover_url: 'url', visible: 'bool', featured: 'bool' },
  photos: { album_id: 'int', url: 'url', caption: 'text' },
  link_sections: { title: 'text', visible: 'bool' },
  links: {
    section_id: 'int',
    title: 'text',
    url: 'contact',
    type: 'enum',
    icon: 'text',
    visible: 'bool',
  },
}

const LABELS: Record<string, string> = {
  name: 'الاسم',
  title: 'العنوان',
  address: 'العنوان',
  description: 'الوصف',
  url: 'اللينك',
  image_url: 'لينك الصورة',
  cover_url: 'لينك الغلاف',
  caption: 'الوصف',
  logo_url: 'لينك اللوجو',
  phone: 'التليفون',
  whatsapp: 'الواتساب',
  map_url: 'لينك الخريطة',
  seo_title: 'عنوان السيو',
  seo_description: 'وصف السيو',
  share_image_url: 'صورة المشاركة',
}

function validate(table: string, body: any, partial = false) {
  const spec = TABLES[table]
  if (!spec) throw new Error('جدول غير معروف')
  const out: Record<string, any> = {}

  for (const [field, type] of Object.entries(spec)) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue
    const raw = body[field]
    const label = LABELS[field] || field

    if (type === 'bool') {
      out[field] = raw === false || raw === 0 || raw === '0' ? 0 : 1
      continue
    }

    if (type === 'int') {
      if (raw === null || raw === '' || raw === undefined) {
        out[field] = null
        continue
      }
      const n = Number(raw)
      if (!Number.isFinite(n)) throw new Error(`${label} لازم يكون رقم`)
      out[field] = Math.trunc(n)
      continue
    }

    const value = String(raw ?? '').trim()
    if (type === 'text' || type === 'long') {
      const max = type === 'long' ? 4000 : 160
      if (value.length > max) throw new Error(`${label} طويل أوي (الحد ${max} حرف)`)
      out[field] = value
      continue
    }

    if (type === 'url' || type === 'contact') {
      if (!value) {
        out[field] = ''
        continue
      }
      if (value.length > 500) throw new Error(`${label} طويل أوي`)
      const okHttp = /^https?:\/\/[^\s]+$/i.test(value)
      const okRelative = /^\/[^\s]*$/.test(value)
      const okContact = /^(tel:\+?[0-9]{4,20}|mailto:[^\s@]+@[^\s@]+\.[^\s@]+)$/i.test(value)
      if (!(okHttp || okRelative || (type === 'contact' && okContact))) {
        throw new Error(type === 'contact' ? `${label} لازم يبدأ بـ https:// أو يكون رقم/إيميل صحيح` : `${label} لازم يبدأ بـ https://`)
      }
      out[field] = value
      continue
    }

    if (type === 'enum') {
      const allowed = ['url', 'whatsapp', 'phone', 'email']
      out[field] = allowed.includes(value) ? value : 'url'
      continue
    }
  }

  const required: Record<string, string[]> = {
    branches: ['name'],
    categories: ['name'],
    products: ['name', 'image_url'],
    albums: ['title'],
    photos: ['url'],
    links: ['title', 'url'],
  }
  if (!partial) {
    for (const field of required[table] || []) {
      if (!out[field]) throw new Error(`${LABELS[field] || field} مطلوب`)
    }
  }
  return out
}

/* --------------------------------- CRUD ---------------------------------- */

async function insertRow(db: any, table: string, data: Record<string, any>) {
  const next = await db.prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS p FROM ${table}`).first()
  const row: Record<string, any> = { ...data, position: Number(next?.p ?? 0) }
  const keys = Object.keys(row)
  const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`
  const res = await db.prepare(sql).bind(...keys.map((k) => row[k])).run()
  return Number(res.meta.last_row_id)
}

async function updateRow(db: any, table: string, id: number, data: Record<string, any>) {
  const keys = Object.keys(data)
  if (!keys.length) return
  await db
    .prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .bind(...keys.map((k) => data[k]), id)
    .run()
}

async function reorder(db: any, table: string, ids: number[]) {
  if (!ids.length) return
  await db.batch(ids.map((id, i) => db.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).bind(i, id)))
}

async function readSite(db: any, onlyVisible: boolean) {
  const shop = await db.prepare('SELECT * FROM shop WHERE id = 1').first()
  const all = async (table: string, order = 'position, id') => {
    const where = onlyVisible && table !== 'photos' ? ' WHERE visible = 1' : ''
    return (await db.prepare(`SELECT * FROM ${table}${where} ORDER BY ${order}`).all()).results || []
  }

  const branches = await all('branches')
  const categories = await all('categories')
  const products = await all('products')
  const albums = await all('albums')
  const photos = (await db.prepare('SELECT * FROM photos ORDER BY position, id').all()).results || []
  const sections = await all('link_sections')
  const links = await all('links')

  return {
    shop,
    branches,
    categories,
    products,
    albums,
    photos,
    sections: sections.map((s: any) => ({ ...s, links: links.filter((l: any) => Number(l.section_id) === Number(s.id)) })),
    looseLinks: links.filter((l: any) => l.section_id === null || l.section_id === undefined),
  }
}

/* ------------------------------ SEO / الصفحات ----------------------------- */

function daySchedule(hours: any): string[] {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const out: string[] = []
  for (let d = 0; d < 7; d++) {
    const slot = hours?.[d]
    if (slot && slot.open && slot.close) out.push(`${names[d]} ${slot.open}-${slot.close}`)
  }
  return out
}

function structuredData(data: any, origin: string) {
  const shop = data.shop || {}
  const hours = (() => {
    try {
      return JSON.parse(shop.hours_json || '{}')
    } catch {
      return {}
    }
  })()
  const sameAs = (data.sections || [])
    .flatMap((s: any) => s.links || [])
    .filter((l: any) => /facebook|instagram|tiktok/i.test(l.url))
    .map((l: any) => l.url)

  return {
    '@context': 'https://schema.org',
    '@type': 'ButcherShop',
    name: shop.name || 'طيور الرشيدي',
    description: shop.seo_description || shop.about || '',
    image: shop.share_image_url || `${origin}/logo.webp`,
    logo: `${origin}${shop.logo_url || '/logo.webp'}`,
    telephone: shop.main_phone || '',
    url: origin,
    address: { '@type': 'PostalAddress', addressLocality: 'الإسكندرية', addressCountry: 'EG' },
    areaServed: 'الإسكندرية',
    sameAs,
    openingHoursSpecification: daySchedule(hours).map((line) => {
      const [day, range] = line.split(' ')
      const [opens, closes] = range.split('-')
      return { '@type': 'OpeningHoursSpecification', dayOfWeek: day, opens, closes }
    }),
    department: (data.branches || []).map((b: any) => ({
      '@type': 'ButcherShop',
      name: b.name,
      telephone: b.phone,
      address: { '@type': 'PostalAddress', streetAddress: b.address, addressLocality: 'الإسكندرية', addressCountry: 'EG' },
      ...(b.map_url ? { hasMap: b.map_url } : {}),
    })),
  }
}

function seoBlock(data: any, origin: string) {
  const shop = data.shop || {}
  const title = shop.seo_title || shop.name || 'طيور الرشيدي'
  const description = shop.seo_description || shop.about || ''
  const image = shop.share_image_url || `${origin}/logo.webp`
  const absoluteImage = /^https?:\/\//i.test(image) ? image : `${origin}${image.startsWith('/') ? '' : '/'}${image}`
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${esc(origin)}/" />`,
    `<meta property="og:type" content="business.business" />`,
    `<meta property="og:site_name" content="${esc(shop.name || '')}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(origin)}/" />`,
    `<meta property="og:image" content="${esc(absoluteImage)}" />`,
    `<meta property="og:locale" content="ar_EG" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${esc(absoluteImage)}" />`,
    `<meta name="theme-color" content="${esc(shop.accent_color || '#b3202a')}" />`,
    `<script type="application/ld+json">${JSON.stringify(structuredData(data, origin)).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
}

let templateCache: string | null = null

async function pageWithSeo(req: Request, env: Env, url: URL) {
  const assetUrl = new URL('/', url)
  const res = await env.ASSETS.fetch(new Request(assetUrl, req))
  const html = templateCache || (await res.text())
  templateCache = html
  let data: any = { shop: {} }
  try {
    data = await readSite(env.DB, true)
  } catch {
    /* لو الداتابيز لسه بتتظبط، نرجع الميتا الافتراضية */
  }
  const withSeo = html.replace(/<!--SEO-START-->[\s\S]*?<!--SEO-END-->/, seoBlock(data, url.origin))
  return new Response(withSeo, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' },
  })
}

/* --------------------------------- الراوتر -------------------------------- */

const attempts = new Map<string, { n: number; reset: number }>()

async function handleApi(req: Request, env: Env, url: URL) {
  const db = env.DB
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const method = req.method
  const password = env.ADMIN_PASSWORD || ''

  if (path === '/api/site' && method === 'GET') {
    return json(await readSite(db, true), 200, { 'cache-control': 'public, max-age=0, s-maxage=30' })
  }

  if (path === '/api/me' && method === 'GET') {
    return json({ ok: password ? await sessionValid(req, password) : false })
  }

  if (path === '/api/login' && method === 'POST') {
    if (!password) return json({ error: 'كلمة سر الأدمن مش متظبطة على السيرفر' }, 500)
    const ip = req.headers.get('cf-connecting-ip') || 'local'
    const now = Date.now()
    const record = attempts.get(ip)
    if (record && record.reset > now && record.n >= 8) {
      const minutes = Math.max(1, Math.ceil((record.reset - now) / 60000))
      return json({ error: `محاولات كتير غلط. جرّب تاني بعد ${minutes} دقيقة.` }, 429)
    }
    const body: any = await req.json().catch(() => ({}))
    if (!body?.password || !safeEqual(String(body.password), password)) {
      const fresh = record && record.reset > now ? record : { n: 0, reset: now + 10 * 60 * 1000 }
      attempts.set(ip, { n: fresh.n + 1, reset: fresh.reset })
      return json({ error: 'كلمة السر غلط' }, 401)
    }
    attempts.delete(ip)
    const token = await makeSession(password)
    const secure = url.protocol === 'https:' ? '; Secure' : ''
    return json(
      { ok: true },
      200,
      { 'set-cookie': `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${secure}` },
    )
  }

  if (path === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, {
      'set-cookie': `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`,
    })
  }

  if (!path.startsWith('/api/admin')) return json({ error: 'مش موجود' }, 404)
  if (!password) return json({ error: 'كلمة سر الأدمن مش متظبطة على السيرفر' }, 500)
  if (!(await sessionValid(req, password))) return json({ error: 'unauthorized' }, 401)

  if (path === '/api/admin/site' && method === 'GET') {
    return json(await readSite(db, false))
  }

  if (path === '/api/admin/shop' && (method === 'PUT' || method === 'PATCH')) {
    const body: any = await req.json().catch(() => ({}))
    const fields: Record<string, FieldType> = {
      name: 'text',
      tagline: 'text',
      about: 'long',
      logo_url: 'url',
      main_phone: 'text',
      main_whatsapp: 'text',
      accent_color: 'text',
      theme: 'enum',
      seo_title: 'text',
      seo_description: 'long',
      share_image_url: 'url',
      qr_url: 'text',
    }
    const data: Record<string, any> = {}
    for (const [key, type] of Object.entries(fields)) {
      if (!Object.prototype.hasOwnProperty.call(body, key)) continue
      const value = String(body[key] ?? '').trim()
      if (type === 'url' && value && !/^(https?:\/\/[^\s]+|\/[^\s]*)$/i.test(value)) throw new Error(`${LABELS[key] || key} لازم يبدأ بـ https://`)
      if (type === 'long' && value.length > 1200) throw new Error('النص طويل أوي')
      if (type === 'text' && value.length > 160) throw new Error('النص طويل أوي')
      data[key] = value
    }
    if (typeof body.hours_json === 'string') {
      try {
        JSON.parse(body.hours_json)
        data.hours_json = body.hours_json
      } catch {
        throw new Error('صيغة المواعيد غير صحيحة')
      }
    }
    if (data.accent_color && !/^#[0-9a-f]{6}$/i.test(data.accent_color)) throw new Error('اللون لازم يكون بصيغة #RRGGBB')
    if (typeof data.theme === 'string' && !['light', 'dark'].includes(data.theme)) data.theme = 'light'
    await updateRow(db, 'shop', 1, data)
    return json({ ok: true })
  }

  if (path === '/api/admin/reorder' && method === 'POST') {
    const body: any = await req.json().catch(() => ({}))
    const table = String(body?.table || '')
    if (!TABLES[table]) return json({ error: 'جدول غير معروف' }, 400)
    const ids = Array.isArray(body?.ids) ? body.ids.map(Number).filter(Number.isFinite) : []
    await reorder(db, table, ids)
    return json({ ok: true })
  }

  if (path === '/api/admin/bulk' && method === 'POST') {
    const body: any = await req.json().catch(() => ({}))
    const table = String(body?.table || '')
    if (!['products', 'photos'].includes(table)) return json({ error: 'نوع غير مدعوم' }, 400)
    const rows = Array.isArray(body?.rows) ? body.rows.slice(0, 200) : []
    const ids: number[] = []
    for (const row of rows) {
      const data = validate(table, row)
      if (!data.image_url && table === 'products') continue
      if (!data.url && table === 'photos') continue
      ids.push(await insertRow(db, table, data))
    }
    return json({ ok: true, ids, count: ids.length })
  }

  if (path === '/api/admin/bulk-delete' && method === 'POST') {
    const body: any = await req.json().catch(() => ({}))
    const table = String(body?.table || '')
    if (!TABLES[table]) return json({ error: 'جدول غير معروف' }, 400)
    const ids = Array.isArray(body?.ids) ? body.ids.map(Number).filter(Number.isFinite).slice(0, 300) : []
    if (!ids.length) return json({ ok: true })
    await db.batch(ids.map((id: number) => db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id)))
    return json({ ok: true })
  }

  const match = path.match(/^\/api\/admin\/(branches|categories|products|albums|photos|link_sections|links)(?:\/(\d+))?$/)
  if (!match) return json({ error: 'مش موجود' }, 404)

  const table = match[1]
  const id = match[2] ? Number(match[2]) : null

  if (method === 'POST' && id === null) {
    const body: any = await req.json().catch(() => ({}))
    const newId = await insertRow(db, table, validate(table, body))
    return json({ ok: true, id: newId })
  }

  if ((method === 'PATCH' || method === 'PUT') && id !== null) {
    const body: any = await req.json().catch(() => ({}))
    await updateRow(db, table, id, validate(table, body, true))
    return json({ ok: true })
  }

  if (method === 'DELETE' && id !== null) {
    if (table === 'categories') {
      await db.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').bind(id).run()
      await db.prepare('UPDATE categories SET parent_id = NULL WHERE parent_id = ?').bind(id).run()
    }
    if (table === 'albums') {
      await db.prepare('UPDATE photos SET album_id = NULL WHERE album_id = ?').bind(id).run()
      await db.prepare('UPDATE albums SET parent_id = NULL WHERE parent_id = ?').bind(id).run()
    }
    if (table === 'link_sections') {
      await db.prepare('UPDATE links SET section_id = NULL WHERE section_id = ?').bind(id).run()
    }
    await db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run()
    return json({ ok: true })
  }

  return json({ error: 'method not allowed' }, 405)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'

    try {
      if (path.startsWith('/api/')) {
        await ensureDb(env.DB)
        return await handleApi(req, env, url)
      }

      if (path === '/admin' || path === '/styleguide') {
        const page = await env.ASSETS.fetch(req)
        if (page.status < 400) return page
      }
      if (path === '/robots.txt') {
        return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${url.origin}/sitemap.xml\n`, {
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        })
      }
      if (path === '/sitemap.xml') {
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemap.org/schemas/sitemap/0.9"><url><loc>${url.origin}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url></urlset>`,
          { headers: { 'content-type': 'application/xml; charset=utf-8' } },
        )
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && path === '/') {
        await ensureDb(env.DB)
        return await pageWithSeo(req, env, url)
      }

      if (path.startsWith('/api')) return json({ error: 'مش موجود' }, 404)

      const res = await env.ASSETS.fetch(req)
      if (
        res.status === 404 &&
        (req.method === 'GET' || req.method === 'HEAD') &&
        !path.startsWith('/assets/') &&
        !path.split('/').pop()?.includes('.')
      ) {
        await ensureDb(env.DB)
        return await pageWithSeo(req, env, url)
      }
      return res
    } catch (err: any) {
      if (path.startsWith('/api/')) return json({ error: err?.message || 'خطأ في السيرفر' }, 500)
      return new Response('حصلت مشكلة مؤقتة في السيرفر', { status: 500 })
    }
  },
}
