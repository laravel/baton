/**
 * Code highlighting beyond Baton's built-in languages. Loads highlight.js but not the timeline, so a CLI can
 * register languages at startup without paying for the terminal renderer.
 */
export { registerLanguage } from './highlight.js'
