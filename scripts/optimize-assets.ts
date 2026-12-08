/**
 * يحوّل صور مجلد assets (PNG/JPG) لنسخ WebP خفيفة في public/media
 * عشان الموقع يفتح بسرعة على الموبايل. الأصل بيفضل زي ما هو في assets.
 *
 * التشغيل: bun run images
 */
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const SLUGS: Record<string, string> = {
  'Arabic Chicken Burger Patties Poster.png': 'chicken-burger-patties',
  'Arabic Turkey Leg Poster.png': 'turkey-leg',
  'Bone-In Chicken Leg Quarters Advertisement.png': 'chicken-leg-quarters',
  'Festive Marinated Chicken Oven Bags.png': 'marinated-oven-bags',
  'Fresh Chicken Fillets with Arabic Branding.png': 'chicken-fillets',
  'Fresh Chicken Gizzards Pack (1).png': 'chicken-gizzards',
  'Fresh Chicken Liver Tray Advertisement.png': 'chicken-liver',
  'Fresh Chicken Wings Tray Ad.png': 'chicken-wings',
  'Fresh Farm Rabbit with Herbs and Pepper.png': 'farm-rabbit',
  'Fresh Poultry Product Advertisement (2).png': 'poultry-ad',
  'Fresh Shish Chicken Tray Ad.png': 'shish-tray',
  'Fresh Turkey Cubes with Herbs and Spices.png': 'turkey-cubes',
  'Glossy Chicken Breast Fillets Tray.png': 'chicken-breast-fillets',
  'Golden Breaded Nuggets with Arabic Branding.png': 'nuggets',
  'Jumbo Pigeons Premium Poultry Tray.png': 'pigeons',
  'Marinated Chicken Skewers Feast.png': 'marinated-skewers',
  'Premium Duck Cubes Packaging Ad.png': 'duck-cubes',
  'Spiced Chicken Shawarma Fajita Tray.png': 'shawarma-fajita',
  'بالخضار الزيتوني_ روستو رومي طازج.png': 'turkey-roast',
  'حَمام محشي بتصميم طيور الرشيدي.png': 'stuffed-pigeon',
}

const source = 'assets'
const target = 'public/media'
mkdirSync(target, { recursive: true })

const files = readdirSync(source).filter((name) => /\.(png|jpe?g|webp)$/i.test(name))
let saved = 0

for (const name of files) {
  const slug =
    SLUGS[name] ||
    name
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  const input = join(source, name)
  const output = join(target, `${slug}.webp`)
  const before = statSync(input).size
  await sharp(input).rotate().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toFile(output)
  const after = statSync(output).size
  saved += before - after
  console.log(`${slug}.webp  ${(before / 1024 / 1024).toFixed(1)}MB → ${(after / 1024).toFixed(0)}KB`)
}

console.log(`\n${files.length} صورة — توفير ${(saved / 1024 / 1024).toFixed(1)}MB`)
