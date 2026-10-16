import { makeProject } from '@motion-canvas/core'
import './fonts.css'
import promo from './scenes/promo?scene'

await Promise.all(
  ["400 20px 'JetBrains Mono'", "700 20px 'JetBrains Mono'", "400 20px 'Instrument Sans'", "600 20px 'Instrument Sans'", "700 20px 'Instrument Sans'"].map((f) => document.fonts.load(f)),
)

export default makeProject({
  scenes: [promo],
})
