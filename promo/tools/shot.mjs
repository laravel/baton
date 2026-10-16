import { chromium } from 'playwright'
const [, , out = 'editor.png'] = process.argv
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
page.on('console', (m) => console.log('console:', m.type(), m.text()))
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto('http://localhost:9123/')
await page.waitForTimeout(4000)
await page.screenshot({ path: out })
await browser.close()
