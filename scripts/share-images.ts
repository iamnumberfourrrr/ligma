/**
 * Draws public/share/<cloth>.png: the 1200x630 pictures shown when a link to an event,
 * club or book without its own photo is shared (src/lib/share-meta.ts picks one). Each is
 * a cloth cover in the app's colours, read from src/styles.css. Run it after changing
 * those colours: `bun scripts/share-images.ts`, then commit the files.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { THEMES } from '#/lib/catalog'
import { SHARE_IMAGE } from '#/lib/share-meta'

const ROOT = join(import.meta.dirname, '..')
const OUT = join(ROOT, 'public/share')
const css = readFileSync(join(ROOT, 'src/styles.css'), 'utf8')
const font = readFileSync(join(ROOT, 'public/fonts/noto-serif-display-800-latin.woff2'))

function cloth(id: string): { cloth: string; gilt: string } {
  const rule = css.match(new RegExp(`\\.c-${id} \\{\\s*--cl: (#\\w+);\\s*--cg: (#\\w+);`))
  if (!rule?.[1] || !rule[2]) throw new Error(`No .c-${id} colours in src/styles.css`)
  return { cloth: rule[1], gilt: rule[2] }
}

const page = (id: string) => {
  const colour = cloth(id)
  return `<!doctype html><style>
  @font-face { font-family: 'Cover Title'; font-weight: 800; src: url(data:font/woff2;base64,${font.toString('base64')}); }
  body {
    margin: 0; width: ${SHARE_IMAGE.width}px; height: ${SHARE_IMAGE.height}px; position: relative; overflow: hidden;
    color: ${colour.gilt}; background-color: ${colour.cloth};
    background-image:
      repeating-linear-gradient(0deg, rgb(255 255 255 / 0.04) 0 2px, transparent 2px 6px),
      repeating-linear-gradient(90deg, rgb(0 0 0 / 0.05) 0 2px, transparent 2px 6px);
    box-shadow: inset 28px 0 0 rgb(0 0 0 / 0.16), inset 56px 0 48px -24px rgb(0 0 0 / 0.22);
  }
  .frame { position: absolute; inset: 44px 48px 44px 92px; border: 4px solid; display: grid; place-items: center; }
  .frame::after { content: ''; position: absolute; inset: 12px; border: 2px solid; opacity: 0.45; }
  b { font: 800 190px/1 'Cover Title'; letter-spacing: -0.02em; padding-bottom: 24px; }
  </style><div class="frame"><b>Ligma</b></div>`
}

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
    : {},
)
const tab = await browser.newPage({
  viewport: { width: SHARE_IMAGE.width, height: SHARE_IMAGE.height },
})
for (const { id } of THEMES) {
  await tab.setContent(page(id))
  await tab.evaluate(() => document.fonts.ready)
  await tab.screenshot({ path: join(OUT, `${id}.png`) })
}
await browser.close()
