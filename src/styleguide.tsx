import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { Icon } from './icons'
import './styles.css'

const COLORS = [
  ['--bg', '#fbf6ec', 'خلفية كريمي'],
  ['--surface', '#fffdf8', 'أسطح الكروت'],
  ['--ink', '#241811', 'نص أساسي'],
  ['--muted', '#7b6759', 'نص ثانوي'],
  ['--accent', '#b3202a', 'الأحمر الأساسي'],
  ['--gold', '#c1933f', 'ذهبي للتفاصيل'],
  ['--line', '#e7d9c3', 'حدود'],
  ['--green', '#1f7a4d', 'مفتوح الآن'],
]

function App() {
  const [toast, setToast] = useState(false)

  return (
    <div className="sg">
      <div className="page" style={{ paddingBottom: 0 }} />
      <h1>دليل التصميم</h1>
      <p className="lead">صفحة مرجعية لنظام التصميم — قابلة للحذف في أي وقت (styleguide.html + src/styleguide.tsx).</p>

      <h2>المزاج والألوان</h2>
      <p className="lead">دافي وشهي وموثوق: خلفية كريمي، أحمر عميق للهوية، وذهبي في الخيوط والتفاصيل.</p>
      <div className="swatches">
        {COLORS.map(([token, hex, label]) => (
          <div className="swatch" key={token}>
            <div className="box" style={{ background: `var(${token})` }} />
            <div className="meta">
              <span>{label}</span>
              <span dir="ltr">{hex}</span>
            </div>
          </div>
        ))}
      </div>

      <h2>الخط والأحجام</h2>
      <p className="lead" style={{ fontFamily: 'var(--font)' }}>
        Cairo — خط عربي واضح بتباعد أسطر مريح (1.75) وأوزان 400 / 600 / 700 / 800.
      </p>
      <div style={{ display: 'grid', gap: 8 }}>
        <span style={{ fontSize: 40, fontWeight: 800, lineHeight: 1.2 }}>طيور الرشيدي — 40/800</span>
        <span style={{ fontSize: 28, fontWeight: 800 }}>كل حاجة طازة النهاردة — 28/800</span>
        <span style={{ fontSize: 20, fontWeight: 700 }}>اسم المنتج — 20/700</span>
        <span style={{ fontSize: 15 }}>نص عادي بتباعد 1.75 لقراية مريحة على الموبايل — 15/400</span>
        <span className="hint">نص مساعد 12/400 بلون باهت.</span>
      </div>

      <h2>الأزرار</h2>
      <div className="demo-row">
        <button className="cta cta--primary" style={{ minWidth: 150 }}>
          <Icon name="phone" size={18} /> اتصل بينا
        </button>
        <button className="cta cta--ghost" style={{ minWidth: 150 }}>
          <Icon name="whatsapp" size={18} /> واتساب
        </button>
        <button className="btn btn--primary">حفظ</button>
        <button className="btn">إلغاء</button>
        <button className="btn btn--danger">حذف</button>
        <button className="btn btn--icon" aria-label="حذف">
          <Icon name="trash" size={16} />
        </button>
      </div>

      <h2>الشرائح والوسوم</h2>
      <div className="demo-row">
        <div className="chips">
          <button className="chip is-active">كل المنتجات <b>36</b></button>
          <button className="chip">فراخ <b>14</b></button>
          <button className="chip">متبلات <b>10</b></button>
          <button className="chip chip--sub is-active">أجزاء الفراخ</button>
        </div>
        <span className="open-pill is-open"><span className="dot" /> مفتوح الآن</span>
        <span className="open-pill"><span className="dot" /> مغلق حالياً</span>
        <span className="badge">مخفي</span>
        <span className="badge badge--dirty">غير محفوظ</span>
      </div>

      <h2>الكروت</h2>
      <div className="product-grid" style={{ marginTop: 0 }}>
        {['صدور بالعظم', 'بط مسكوفي', 'شيش متبل', 'رومي بلدي'].map((name, index) => (
          <div className="pcard" key={name}>
            <div className="pcard-media">
              <div className="pcard-fallback"><Icon name="image" size={28} /></div>
            </div>
            <div className="pcard-body">
              <span className="pcard-name">{name}</span>
              <span className="pcard-desc">{index % 2 ? 'طازج يومياً من الفرع' : 'بيتجهز قدامك'}</span>
            </div>
          </div>
        ))}
      </div>

      <h2>المدخلات</h2>
      <div className="demo-row" style={{ display: 'grid', gap: 10 }}>
        <label className="field">
          <span>اسم المنتج</span>
          <input className="input" placeholder="مثلاً: كبدة فراخ" />
        </label>
        <label className="field">
          <span>لينك الصورة</span>
          <input className="input" dir="ltr" placeholder="https://raw.githubusercontent.com/..." />
        </label>
        <div className="actions">
          <label className="switch"><input type="checkbox" defaultChecked /> ظاهر</label>
          <button className="btn btn--primary" onClick={() => setToast(true)}>إظهار التوست</button>
        </div>
      </div>

      <h2>المسافات والحركة</h2>
      <p className="lead">
        شبكة 8px، زوايا 10 / 16 / 22 / 32px، أهداف لمس 44px أو أكثر، وحلقة تركيز واضحة. الحركة هادئة (0.2s) وبتتحول
        لصفر مع <code>prefers-reduced-motion</code>.
      </p>

      <h2>حالات</h2>
      <div className="demo-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div className="alert">كلمة السر غلط — جرّب تاني.</div>
        <div className="empty">مفيش صور لسه — ضيف أول صورة من لوحة التحكم.</div>
        <div className="empty-card"><strong>مفيش أصناف في التصنيف ده</strong> جرّب تصنيف تاني.</div>
        <div className="skel" style={{ height: 60 }} />
      </div>

      {toast && <div className="toast">تم الحفظ بنجاح</div>}
    </div>
  )
}

createRoot(document.getElementById('styleguide-root')!).render(<App />)
