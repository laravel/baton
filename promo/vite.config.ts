import { defineConfig } from 'vite'
import motionCanvasPlugin from '@motion-canvas/vite-plugin'
import ffmpegPlugin from '@motion-canvas/ffmpeg'

// Both plugins ship as CommonJS, so the default export arrives wrapped under ESM.
const unwrap = <T>(mod: T): T => ((mod as { default?: T }).default ?? mod)

export default defineConfig({
  plugins: [unwrap(motionCanvasPlugin)(), unwrap(ffmpegPlugin)()],
})
