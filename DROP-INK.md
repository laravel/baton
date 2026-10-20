# Dropping Ink

nib's rendering is rebuilt on the `drop-ink` branch with no Ink or React. The visual design is unchanged: every frame the Ink version drew was captured first, and the new renderer matches them cell by cell, character and color. Nothing is committed yet.

## How it works now

- **Blocks** (notes, boxes, tables, code) are plain functions that return lines of text.
- **Live views** (prompts, spinners, tasks) share one contract: a state, a `render(state, columns)` function, an optional `keypress` handler and an optional `start` hook for timers and work. A small runtime of about 300 lines replaces Ink's redraw loop and key handling.
- **Building your own views**, for people and agents alike:
  - `ui.show(view)` draws a live view, `ui.ask(prompt)` asks a question, and `ui.block(lines)` writes a static block.
  - `renderView` in `@laravel/nib/testing` drives any view with no terminal.
  - Every built-in prompt is exported as a value to adjust, e.g. `ui.ask({ ...selectPrompt(…), answer })`.
  - The README's examples run as a test, so the docs can't drift from the API.
- **Now possible:** a prompt opened inside a `spin` or `task` covers it and hands back (before, it threw), and anything printed during a spinner lands above it.
- **Speed:** human runs no longer pay about 130ms to load Ink and React; the new UI costs about 25ms. JSON runs still never load the UI: `BaseCommand.init()` loads it only when someone is watching. `this.open()` is now synchronous, and existing `await` calls still work.
- **Removed:** the `ink` and `react` peer dependencies, the old JSX components, the lazy-import guard script, and `nib-check` (its only two checks were about Ink).

## Verification

- All 443 tests pass.
- The 1,177 prompt frames and per-keystroke steps match the Ink capture exactly.
- Every prompt was driven in a real terminal through tmux: typing, search, Escape, paging, server search, Ctrl-C, and a prompt inside a spinner.
- The end-to-end scaffold check passes: a new CLI installs, builds and tests with no Ink.
- Lint is clean except for existing errors in `promo/`, which the branch doesn't touch.

## Where the output differs, or a choice was made

- Two Ink quirks were kept to preserve the current design, though the code comments say the opposite was intended. Each is a one-line change:
  - Blank lines inside a note collapse.
  - A task's log area grows line by line instead of being padded to full height.
- Two narrow-terminal layout bugs were fixed rather than copied:
  - A long URL in a note overflowed the terminal by one column.
  - The metric chart at 40 columns had each cell squeezed independently.
- Narrowing the terminal while a prompt is showing can leave a stale copy above it in tmux. Ink had the same limitation.
- When a prompt is canceled with Ctrl-C, the value returned is now the text shown in the canceled block, not the raw value. Multiselect gives `'Banana'` instead of `['Banana']`. A few tests changed to match.

## Changing the design

Edit the views, then run `NIB_CAPTURE=1 pnpm test` to rewrite the snapshots. The diff shows exactly what changed on screen.

## Token usage

About 1.25 million tokens in total: roughly 350,000 in the main session and 905,000 across three parallel agents. Billed input is higher, since each turn re-reads the conversation, though most of that comes from cache.
