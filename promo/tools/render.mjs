// Drives the Motion Canvas editor headlessly: writes the render settings into project.meta, clicks
// Render, and waits for the exporter to finish.
//   node tools/render.mjs frames [fps] [from] [to]   PNGs in output/project/ for review
//   node tools/render.mjs video                       output/project.mp4 at 60fps
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const [, , mode = 'frames', fps = '4', from = '0', to] = process.argv
const metaPath = new URL('../src/project.meta', import.meta.url)
const meta = JSON.parse(readFileSync(metaPath, 'utf8'))

meta.shared.range = [Number(from), to === undefined ? null : Number(to)]
meta.rendering.fps = mode === 'video' ? 60 : Number(fps)
meta.rendering.exporter =
  mode === 'video'
    ? { name: '@motion-canvas/ffmpeg', options: { fastStart: true, includeAudio: true } }
    : { name: '@motion-canvas/core/image-sequence', options: { fileType: 'image/png', quality: 100, groupByScene: false } }
writeFileSync(metaPath, JSON.stringify(meta, null, 2))
if (mode !== 'video') rmSync(new URL('../output/project', import.meta.url), { recursive: true, force: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
await page.goto('http://localhost:9123/')
await page.waitForTimeout(3000)
const started = Date.now()
await page.click('#render')
await page.waitForFunction(() => document.querySelector('#render')?.textContent !== 'Render', null, { timeout: 10_000 })
await page.waitForFunction(() => document.querySelector('#render')?.textContent === 'Render', null, { timeout: 30 * 60_000, polling: 500 })
console.log(`rendered in ${((Date.now() - started) / 1000).toFixed(1)}s`)
await browser.close()
