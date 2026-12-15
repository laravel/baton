# Baton

Baton is a TypeScript package for building beautiful command-line applications that work just as well for CI jobs and AI agents as they do for the people at the keyboard.

```sh
my-cli deploy                # a person: prompts, spinners, a timeline down the left
my-cli deploy --json         # a script: one line of JSON on stdout, errors on stderr
CLAUDECODE=1 my-cli deploy   # an agent: JSON automatically, and never a question it can't answer
```

## Contents

- [Introduction](#introduction)
- [Installation](#installation)
- [Your First Command](#your-first-command)
- [Writing Output](#writing-output)
  - [Notes](#notes)
  - [Callouts](#callouts)
  - [Details and Tables](#details-and-tables)
  - [Code](#code)
  - [Spinners and Tasks](#spinners-and-tasks)
- [Prompts](#prompts)
- [Forms](#forms)
- [Lists](#lists)
- [Machine Output](#machine-output)
  - [JSON](#json)
  - [Masking Sensitive Values](#masking-sensitive-values)
  - [Errors](#errors)
  - [Exit Codes](#exit-codes)
- [Destructive Commands and Updates](#destructive-commands-and-updates)
- [Testing](#testing)
- [Help, Completions, and Typos](#help-completions-and-typos)
- [Building Your Own Views](#building-your-own-views)
  - [Markdown](#markdown)
- [Entry Points](#entry-points)
- [Conventions](#conventions)
- [The Kitchen Sink](#the-kitchen-sink)
- [Contributing](#contributing)
- [Code of Conduct](#code-of-conduct)
- [Security Vulnerabilities](#security-vulnerabilities)
- [License](#license)

<a name="introduction"></a>

## Introduction

A modern CLI has three kinds of users. A person wants beautiful prompts, clear output, and a helpful suggestion when they mistype a command. A CI job wants predictable exit codes and output it can parse. An agent wants all of that, and it needs to know a command will never stop to ask a question nobody is there to answer.

Baton serves all three from a single code path. You write each command once, and Baton decides how it should behave for whoever is running it:

- When CI or a coding agent runs a command, it answers in JSON, and a prompt nobody can answer falls back to a flag or a default instead of waiting forever.
- `--json`, `--fields`, masked secrets, stable exit codes, and structured errors on stderr are built in.
- When your API rejects an answer, a form asks again for just that field, with the rejected value filled in.
- Tables load as you scroll, and a list never passes off part of its items as the whole thing.
- You may test both what a script receives and what a person sees, with no terminal at all.

Baton is built on [oclif](https://oclif.io) and draws with a small renderer of its own. It is also opinionated: the timeline, the colors, the wording of confirmations, and the shape of every JSON error have already been decided, so you may spend your time on what your CLI actually does.

<a name="installation"></a>

## Installation

Baton requires Node 22 or later. The quickest way to start a new CLI is the `create-baton` scaffolder:

```sh
npm create @laravel/baton my-cli
```

The scaffolder will ask a few questions, then write a CLI with an example command and a test for it, shell completions, Baton's help screen, and everything oclif needs to run it. It also writes an `AGENTS.md`, the rules an AI agent needs to work on a Baton CLI, and a `CLAUDE.md` that pulls them in for Claude Code. Once it finishes, you may try your new command right away:

```sh
cd my-cli
npm run dev hello
npm run dev hello --json
```

If you would rather add Baton to an existing oclif CLI, install it alongside its peers:

```sh
npm install @laravel/baton @oclif/core
```

Next, extend `BaseCommand` in your commands, and point oclif at the command map, help class, and typo handler your `src/index.ts` exports, as shown in [Your First Command](#your-first-command):

```json
{
  "oclif": {
    "commands": { "strategy": "explicit", "target": "./dist/index.js", "identifier": "COMMANDS" },
    "helpClass": { "target": "./dist/index.js", "identifier": "HELP" },
    "hooks": {
      "command_not_found": { "target": "./dist/index.js", "identifier": "COMMAND_NOT_FOUND" }
    }
  }
}
```

The scaffolder's output is the best reference for a CLI wired up by hand. If an agent works on your CLI, point your own `AGENTS.md` or `CLAUDE.md` at the guide Baton ships in `node_modules/@laravel/baton/docs/AGENTS.md`.

<a name="your-first-command"></a>

## Your First Command

Every Baton command extends `BaseCommand`. Here is the `hello` command the scaffolder writes for you:

```ts
import { BaseCommand } from '@laravel/baton/oclif'
import { Flags } from '@oclif/core'

export default class Hello extends BaseCommand {
  static override description = 'Say hello'

  static override flags = {
    name: Flags.string({ description: 'Who to greet' }),
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Hello)

    const ui = this.open('Say Hello', flags)

    const form = this.form(ui, { flags })

    const name = await form.submit(() =>
      form.field('name', {
        prompt: (current) =>
          ui.text({
            label: 'Who should we greet?',
            defaultValue: current ?? '',
            required: true,
          }),
        fallback: () => 'world',
      }),
    )

    this.respond({ greeting: `Hello, ${name}!` })

    ui.success(`Said hello to \`${name}\`.`)
  }
}
```

There is a lot packed into these few lines, so let's walk through them.

The `open` method draws the command's title and hands back `ui`, the object you will use for every prompt and every line of output. On a JSON run, `ui` is a silent stand-in: every method is still there, but nothing is drawn, and the timeline is never even loaded. So you never need to check whether someone is watching before calling `ui.intro` or `ui.success`.

The `form` asks for the name. If `--name` was passed, the flag answers the question. If a person is at the terminal, they are asked. If nobody is, the `fallback` answers instead.

Finally, `respond` is the command's answer on a JSON run: it writes the JSON and ends the run. For a person it does nothing at all, so everything after it is for people.

> [!WARNING]
> `respond` ends the run by throwing a `CommandExit`, the way oclif's `this.exit` does. If you wrap it in a `try`, rethrow the `CommandExit`, or the command will carry on past its answer.

Commands are registered in your CLI's `src/index.ts`:

```ts
import { BaseHelp, commandNotFound, Completions } from '@laravel/baton/oclif'
import Hello from './commands/hello.js'

export const COMMANDS = {
  completions: Completions,
  hello: Hello,
}

export const HELP = BaseHelp

export const COMMAND_NOT_FOUND = commandNotFound
```

<a name="writing-output"></a>

## Writing Output

Baton draws all of its output on a single timeline: a gray rail down the left edge, with each block of output attached to it. The rail opens with the first block and closes once, when the process exits, so a command that runs another command still draws one continuous timeline.

<a name="notes"></a>

### Notes

A note is a single line. Baton offers one for each kind of news:

```ts
ui.info('Your changes are live in about a minute.')
ui.success('Cache `sessions` created.')
ui.warning('No registry token, so publishing is off.')
ui.error('Could not reach the server.')
```

Every command should open with `ui.intro` (which `open` calls for you) and, typically, end with `ui.success`.

<a name="callouts"></a>

### Callouts

When a message needs more than a line, reach for a callout. A callout is a titled box that may hold prose, headings, bullets, numbered steps, key-value pairs, and links. The building blocks live in `@laravel/baton/callout`:

```ts
import { heading, link, pairs, steps } from '@laravel/baton/callout'

ui.callout(
  'Your application is ready',
  [
    'Nothing is deployed yet. Push a commit to `main`.',
    heading('Deploy it'),
    steps(['Run `my-cli deploy`.', 'Watch it with `my-cli deploy:monitor`.']),
    pairs({ Region: 'us-east-2', Environment: 'production' }),
    link('https://example.com/docs', 'Deployment docs'),
  ],
  { type: 'warning', info: 'app-a2249faa' },
)
```

A pair's value may be a link, which keeps its link styling and lines up with the other values:

```ts
pairs({ URL: link('https://example.com'), Dashboard: link(dashboardUrl), Local: '~/Dev/app' })
```

<a name="details-and-tables"></a>

### Details and Tables

To show the details of one thing, use `details`. Each entry has a label and a value, and may have a `suffix`, drawn dim after the value, such as an id after a name. A value may also be a list, whose items may carry suffixes of their own:

```ts
ui.details([
  { label: 'Name', value: 'sessions', suffix: 'cache-1' },
  { label: 'Region', value: 'us-east-2' },
  { label: 'Databases', value: [{ value: 'main', suffix: 'db-1' }, 'logs'] },
  { label: 'Replicas', value: null },
])
```

An absent value, like `null` above, is drawn as a dim dash. For several things at once, use a table:

```ts
ui.table({
  headers: ['Script', 'Runs'],
  rows: [
    ['dev', 'vite'],
    ['test', 'vitest\nWatches unless CI is set.'],
  ],
  subtext: true,
})
```

When `subtext` is enabled, every line of a cell after the first is drawn dim.

<a name="code"></a>

### Code

The `codeBlock` method shows code or the output of running something:

```ts
ui.codeBlock('php artisan migrate --force', 'bash')
ui.codeBlock(output, 'output', { title: 'Migrations' })
```

When no language is given, or the language is `output` or `result`, the block is shown as output. Any other language is shown as code, and it is colored once you have registered that language with highlight.js. Baton registers none of its own, so your CLI only pays for the languages it prints:

```ts
import { registerLanguage } from '@laravel/baton/highlight'
import php from 'highlight.js/lib/languages/php'

registerLanguage('php', php)
```

When someone needs to copy the text and paste it somewhere else, such as a command or a line for a dotfile, use `copyable` instead. It draws nothing beside the text and never wraps a line, so each line copies out whole with no border characters in it:

```ts
ui.copyable('fpath=(~/.zsh/completions $fpath)', { title: 'Add to `~/.zshrc`' })
```

<a name="spinners-and-tasks"></a>

### Spinners and Tasks

Anything that takes a moment deserves a spinner, and anything that costs a request should say so:

```ts
const caches = await ui.spin('Fetching caches...', () => fetchCaches())
```

Anything you say while a spinner runs, such as `ui.info(...)`, lands above the spinner, and a prompt asked from inside the work covers the spinner until it is answered.

When the work has more to say while it runs, use a task instead. A task hands your callback a logger, which is always safe to call. On a JSON run, it writes nothing:

```ts
await ui.task({ label: 'Creating `sessions`', keepSummary: true }, async (log) => {
  log.status('Provisioning')
  log.line('created cache-1')
  log.success('Cache is ready.')
})
```

<a name="prompts"></a>

## Prompts

Baton includes a prompt for every kind of answer:

```ts
const name = await ui.text({ label: 'Name', placeholder: 'my-app', required: true })
const secret = await ui.password({ label: 'API token' })
const notes = await ui.textarea({ label: 'Notes', hint: 'Ctrl-D to finish.' })
const port = await ui.number({ label: 'Port', defaultValue: 5173, min: 1024, max: 65535 })
const license = await ui.autocomplete({ label: 'License', options: ['MIT', 'ISC', 'Apache-2.0'] })
const region = await ui.select({ label: 'Region', options: regions, searchable: true })
const features = await ui.multiselect({ label: 'Features', options: features })
const sure = await ui.confirm({ label: 'Delete cache `sessions`?', defaultValue: false })
const at = await ui.dateTime({ label: 'Restore to', earliest, latest })
```

Once answered, each prompt collapses into a small box that shows its answer, so the timeline reads as a record of everything that was decided. You may draw the same box yourself with `ui.value('Region', 'us-east-2')`, for a value your command found rather than asked for. A `select` or `multiselect` with `searchable: true` offers search once it has ten or more options. Below that, the whole list is already on screen.

The `dateTime` prompt works in the machine's local time. If every other timestamp your CLI prints is UTC, pass `utc: true`, so the one timestamp people type always agrees with the ones they read.

For a table people choose from, use `dataTable`. You give it your items and the columns to show them in, and it gives you back the item that was chosen:

```ts
const REGION_COLUMNS: Columns<Region> = {
  headers: ['Name', 'Area'],
  row: (region) => [region.name, region.area],
}

const region = await ui.dataTable({ title: 'Region', items: regions, columns: REGION_COLUMNS })
```

Given a `feed`, the table loads more items as you scroll and can search on the server. Search results come back as items too, even ones the table never loaded.

<a name="forms"></a>

## Forms

Asking questions is only half the job. Sooner or later, a server will reject one of the answers. Baton's forms handle this for you: when your request is rejected, the form asks again for exactly the fields that were wrong, filled in with the rejected value, and nothing else.

Place your command's body inside `submit`, and resolve every input with `field`:

```ts
const form = this.form(ui, { flags, args })

const cache = await form.submit(async () => {
  const name = await form.field('name', {
    prompt: (current) => ui.text({ label: 'Name', defaultValue: current ?? '', required: true }),
    fallback: () => 'sessions',
  })

  const region = await form.field('region', {
    prompt: (current) => ui.select({ label: 'Region', options: regions, defaultValue: current }),
    fallback: () => 'us-east-2',
  })

  return createCache({ name, region })
})
```

A field named after a flag or argument takes that input's type, so `name` above is a `string`. If a field has no matching input, or its prompt returns a different type, give the type explicitly: `form.field<number | null>('port', …)`.

When `createCache` throws a rejected `CliError`, the body runs again from the top. Fields that were not rejected return their answers instantly, so only the rejected field is asked again:

```ts
throw new CliError('The name is taken.', {
  rejected: true,
  fields: { name: ['has already been taken.'] },
})
```

Typically, you will throw this from the one place your CLI talks to its API, whenever the API refuses what it was sent. For a Laravel application, that is a `422` response and its `errors` object.

On a headless run, nobody can fix the answer, so the form writes a single JSON error to stderr instead, including the values it sent, and exits with code `5`. A field marked `sensitive` is reported as `*****`, since that output tends to land in CI logs. A field whose key names a secret, such as `token` or `password`, is sensitive unless you pass `sensitive: false`, and `declare` takes the same option.

> [!WARNING]
> Everything inside `submit` runs again after a rejection, not just the fields. Keep the request that may be rejected as the last thing in the body, and make sure anything before it is safe to repeat.

<a name="lists"></a>

## Lists

A list command is a single call to `browse`. It fetches the first page under a spinner, says so when there is nothing to show, draws a table that loads as you scroll, and opens the chosen row in another command:

```ts
import { BaseCommand, listFlags } from '@laravel/baton/oclif'

export default class CacheList extends BaseCommand {
  static override flags = { ...listFlags }

  async run(): Promise<void> {
    const { flags } = await this.parse(CacheList)
    const ui = this.open('Caches', flags)

    await this.browse(ui, fetchCaches, {
      label: 'Cache',
      fetching: 'Fetching caches...',
      empty: 'No caches found.',
      id: (cache) => cache.id,
      columns: CACHE_COLUMNS,
      opens: 'cache:get',
    })
  }
}
```

Columns describe every cell in a row, starting with the id, so the headers and cells always line up:

```ts
const CACHE_COLUMNS: Columns<Cache> = {
  headers: ['ID', 'Name', 'Region'],
  row: (cache) => [cache.id, cache.name, cache.region],
}
```

Your fetcher returns one page at a time, and Baton decides how far to go. Printing stops at `--limit`, which defaults to 1,000, and `--limit=0` fetches everything. A lookup that walks the whole list stops at 5,000 items and fails with `too_many_results` rather than quietly returning a partial list that reads as the whole one.

A `Page` holds the items, whether it is the last page, and the total when the server knows it, so your API's pagination may look however it likes:

```ts
const fetchCaches = async (page: number): Promise<Page<Cache>> => {
  const { data, meta } = await api.get('/caches', { page })

  return { items: data, last: meta.current_page >= meta.last_page, total: meta.total }
}
```

<a name="machine-output"></a>

## Machine Output

Scripts and agents need output they can rely on. Baton gives every command the same JSON, masking, errors, and exit codes, so you never have to write them yourself.

<a name="json"></a>

### JSON

A command answers in JSON whenever `--json` is passed, or whenever nobody is there to answer a question: in CI, with stdin or stdout piped, with `-n` or `--no-interaction`, or when an AI agent is running it. Baton recognizes Claude Code, Cursor, Codex, Gemini, Copilot, and eleven others, and honors the `AI_AGENT` variable for the rest.

Since agent and CI detection read environment variables, a person's own shell may set them too. In that case, they may set `MY_CLI_INTERACTIVE=1`, named for your CLI's bin, and Baton will treat them as a person. A piped stdin or stdout, `--json`, and `-n` still take priority.

JSON goes to stdout as a single compact line, never pretty-printed or colored, so it pipes cleanly into `jq`. The `--fields` option filters it, using dots to reach into nested values and array elements alike:

```sh
my-cli environment:list --json --fields=name,database.name
```

<a name="masking-sensitive-values"></a>

### Masking Sensitive Values

Every command masks its JSON by default: any value whose key names a secret is replaced with `*****` unless `--show-sensitive` is passed. That key is a password, token, credential, private key, API or access key, authorization header, cookie, session id, or DSN, and lists and objects under such a key are masked value by value. Baton matches whole words in any casing, so `db_password` and `apiKey` are masked, while `bypass_cache` and `private_network` are not.

When the keys alone can't say what is secret, set a command's static `jsonModel`, which replaces the default:

```ts
static override jsonModel = {
  mask: (key: ApiKey, reveal: boolean) => ({ ...key, secret: reveal ? key.secret : '*****' }),
}
```

The default is `maskSensitiveKeys`, which you may call from your own `jsonModel` with your own idea of a sensitive key, typically built on Baton's:

```ts
import { isSensitiveKey, maskSensitiveKeys } from '@laravel/baton/core'

maskSensitiveKeys(connection, reveal, (key) => isSensitiveKey(key) || /url/i.test(key))
```

<a name="errors"></a>

### Errors

Throw a `CliError` for anything the person running your command should read. Baton draws it on the timeline for people, and writes it to stderr for machines:

```ts
throw new CliError(`No region named \`${name}\`.`, { code: 'not_found' })
```

```json
{ "error": true, "message": "No region named nope.", "code": "not_found" }
```

Notice that the JSON message has no backticks. Backticks mark what a person might type, and on stderr they are just noise, so Baton writes the error's `machineMessage` instead. Scripts should branch on `code`, never on the message.

<a name="exit-codes"></a>

### Exit Codes

Every command exits with one of a small set of codes, so a script may tell what happened without reading any output:

| Code  | Meaning                               |
| ----- | ------------------------------------- |
| `0`   | Success                               |
| `1`   | Failure                               |
| `2`   | A flag or argument the parser refused |
| `4`   | Authentication is required            |
| `5`   | An input was rejected                 |
| `127` | No such command                       |
| `130` | Interrupted with Ctrl-C               |

<a name="destructive-commands-and-updates"></a>

## Destructive Commands and Updates

A delete command is a single call to `destroy`. It confirms first, defaulting to no, and a headless run must pass `--force` outright rather than being assumed to mean yes:

```ts
await this.destroy(
  ui,
  {
    confirm: `Delete cache \`${name}\`?`,
    spinner: 'Deleting cache...',
    json: `Cache ${name} deleted.`,
    done: `Cache \`${name}\` deleted.`,
  },
  () => deleteCache(id),
)
```

For updates, `fieldsToChange` lets the flags decide what changes. When no flags were passed, it asks with a multiselect instead:

```ts
const { fields, fromFlags } = await this.fieldsToChange(ui, flags, FIELDS, (field) => field.label)

await this.confirmUpdate(ui, 'cache', fromFlags)
```

When the changes came from flags, nobody has seen them yet, so `confirmUpdate` asks "Update the cache?" before going ahead. It asks nothing when the person just chose the fields themselves, when `--force` is passed, or on a headless run.

<a name="testing"></a>

## Testing

A command has two audiences, so it has two things to check: what a script receives, and what a person sees. The `@laravel/baton/testing` entry checks both, with no terminal at all. That matters most when an agent is building your CLI, since a test is the only way it will ever see the human side of its work.

`runCommand` runs a command the way a script or an agent would, whatever machine the test runs on, and hands back what it wrote and how it ended:

```ts
import { runCommand } from '@laravel/baton/testing'

const run = await runCommand(CacheGet, ['sessions'])

run.exitCode // 0
run.json // { id: 'cache-1', name: 'sessions', … }
run.error // the JSON error on stderr, when there is one
```

`renderCommand` runs it the way a person would. Each prompt is answered by its label, and the timeline comes back as plain text, exactly as a terminal would draw it:

```ts
import { inOrder, renderCommand } from '@laravel/baton/testing'

const run = await renderCommand(CacheCreate, [], {
  answers: {
    Name: inOrder('taken', 'sessions'),
    Region: 'us-east-2',
    'Create cache `sessions`?': true,
  },
})

run.output // ╭ ▐ Create Cache … ✔ Cache `sessions` created. ╰
run.unasked // answers nothing asked for, which usually means a typo
```

An answer is whatever the prompt would return: a string for `text`, an option's value for `select`, a boolean for `confirm`, an array for `multiselect`, and a `Date` for `dateTime`. A `dataTable` takes a row's index, its first cell, or a function of the item. Use `inOrder` for a prompt that is asked more than once, such as a name asked again after your API rejects it. A prompt with no answer fails the run with an error naming its label, so a missing answer never passes silently.

Both helpers run one command at a time, and they only see output that goes through Baton, so write with `ui` and `respond`, never with `console.log`. The scaffolder's `test/hello.test.ts` is a starting point for your own.

For a view of your own, `renderView` runs it on a pretend terminal: you press keys, and read back the frame and the answer. See [Building Your Own Views](#building-your-own-views).

<a name="help-completions-and-typos"></a>

## Help, Completions, and Typos

Baton's `BaseHelp` lists every command on one page, grouped under its topic. You may keep it as it is, or subclass it to give the page a title of your own:

```ts
export default class Help extends BaseHelp {
  protected override title(): string {
    return 'Acme CLI'
  }
}
```

Add `Completions` to your command map, and your CLI gains a `completions` command that installs completion scripts for zsh, bash, and fish. The scripts are generated from your command list, so they never go stale and never run your CLI on a keystroke.

When someone mistypes a command, `commandNotFound` suggests the closest one and offers to run it, or answers in JSON with exit code `127`:

```
✘  deplyo is not a my-cli command.
◆  Did you mean deploy?
```

<a name="building-your-own-views"></a>

## Building Your Own Views

When your CLI needs something Baton does not offer, you may build it from the same pieces Baton uses. There is no framework to learn: everything on the timeline is a function that returns lines of text.

A **block** is written once and stays in the scrollback. Build it from the pieces in `@laravel/baton/components`, and write it with `ui.block`:

```ts
import { boxWidth, glyph, gutter, paint, titledBox } from '@laravel/baton/components'

const usage = (used: number, quota: number) =>
  gutter(
    titledBox([`${paint(String(used), { color: 'green' })} of ${quota} requests`], {
      title: 'Usage',
      width: boxWidth(),
    }),
    { symbol: glyph.dot, box: true },
  )

ui.block(usage(1200, 5000))
```

The `paint` function styles a string and strips any control sequences in it.

> [!WARNING]
> Build every visible string with `paint`. Without it, a value from your API could carry control sequences that rewrite your user's terminal or clipboard.

A **view** is drawn live at the bottom of the timeline until it ends: a state, a `render` that draws it, and the things that change it. `start` runs once, for timers and work; `keypress` takes the keyboard. Show one with `ui.show`:

```ts
import { spinnerFrame, type View } from '@laravel/baton/components'

const deploying = (id: string): View<{ frame: number; status: string }, string> => ({
  state: { frame: 0, status: 'Queued' },
  render: ({ frame, status }, columns) => spinnerFrame(`Deploying: ${status}`, frame, columns),
  start: ({ update, done, fail }) => {
    const spin = setInterval(() => update((state) => ({ ...state, frame: state.frame + 1 })), 80)
    const poll = setInterval(() => {
      fetchDeployment(id).then((deployment) => {
        update((state) => ({ ...state, status: deployment.status }))

        if (deployment.finished) {
          done(deployment.status)
        }
      }, fail)
    }, 1000)

    return () => {
      clearInterval(spin)
      clearInterval(poll)
    }
  },
})

const outcome = await ui.show(deploying('dep-1'))
```

On a JSON run, a view without `keypress` still runs to its end with nothing drawn, so the command above works headlessly as written.

A **prompt** is a view that asks something. Give it a `label` and ask it with `ui.ask`, which does what every built-in prompt does: it collapses the answer into the timeline, prints the canceled block on Ctrl-C, and takes a scripted answer in `renderCommand`. `promptFrame` draws the box every prompt sits in:

```ts
import { promptFrame, type Prompt } from '@laravel/baton/components'

const rating: Prompt<number, number> = {
  label: 'How was it?',
  state: 3,
  render: (stars) => promptFrame({ label: 'How was it?', body: ['★'.repeat(stars)], width: 40 }),
  keypress: (stars, input, key, done) => {
    if (key.return) {
      done(stars)
    }

    return key.rightArrow ? Math.min(5, stars + 1) : key.leftArrow ? Math.max(1, stars - 1) : stars
  },
  answer: (stars) => ({ value: `${stars} stars` }),
  headless: () => 3,
}

const stars = await ui.ask(rating)
```

Every built-in prompt is available as a value too, so you may adjust one rather than start from nothing: `ui.ask({ ...selectPrompt({ label: 'Region', options }), answer: () => null })`.

Because a view is only functions, testing one needs no terminal. `renderView` presses keys and hands back the frame and the answer:

```ts
import { KEY, renderView } from '@laravel/baton/testing'

const view = renderView(rating, { columns: 60 })

await view.press(KEY.right, KEY.enter)

view.frame() // the box, as text
view.result() // { answered: 4 }
```

<a name="markdown"></a>

### Markdown

When a view shows a document, such as a page of docs, release notes or a README, `@laravel/baton/markdown` draws it in Baton's own style. Code spans are cyan, links are cyan and underlined, and code is boxed and highlighted for any language you registered:

```ts
import { markdown } from '@laravel/baton/markdown'

const lines = markdown(page, { width: 80, root: 'https://example.com/docs' })
```

The `root` option is where the document's links start, so a link to `/install` opens `https://example.com/docs/install`. Links are terminal hyperlinks where the terminal takes them; elsewhere the URL follows the label.

A view that lets someone move through a document needs to know where things landed. `markdownDocument` returns the lines with each link and heading and the line it starts on, and draws one link as focused:

```ts
import { markdownDocument } from '@laravel/baton/markdown'

const { lines, links, headings } = markdownDocument(page, { width: 80, focus: 0 })

// links: [{ href: 'https://example.com/docs/install', label: 'install', line: 4 }, ...]
// headings: [{ slug: 'getting-started', text: 'Getting started', line: 0 }, ...]
```

Headings are named by the slug an anchor uses (`#getting-started`), so a link to one can scroll to its line.

<a name="entry-points"></a>

## Entry Points

| Entry                       | Holds                                                                    |
| --------------------------- | ------------------------------------------------------------------------ |
| `@laravel/baton`            | Every prompt and block, plus `show`, `ask`, and `block`                  |
| `@laravel/baton/components` | The pieces for building your own views, and every prompt as a value      |
| `@laravel/baton/oclif`      | `BaseCommand`, `BaseHelp`, `Completions`, `commandNotFound`, `listFlags` |
| `@laravel/baton/core`       | JSON, `--fields`, masking, errors, exit codes, forms, and listings       |
| `@laravel/baton/headless`   | The silent `ui` stand-in, and the `Ui` type                              |
| `@laravel/baton/callout`    | Callout building blocks                                                  |
| `@laravel/baton/markdown`   | `markdown` and `markdownDocument`, for documents in views of your own    |
| `@laravel/baton/testing`    | `runCommand`, `renderCommand`, `inOrder`, `renderView`, `KEY`            |
| `@laravel/baton/highlight`  | `registerLanguage`                                                       |
| `@laravel/baton/utils`      | Truncating, relative time, and sparklines                                |

A command reaches the timeline through `this.open()`, which loads it only when someone is watching.

> [!NOTE]
> Importing `@laravel/baton` or `@laravel/baton/components` in a command works too, but then every run loads the timeline, JSON runs included.

<a name="conventions"></a>

## Conventions

Baton's output reads well because every command follows the same few rules. We encourage you to follow them too:

- **An intro is the command spelled out, in Title Case.** `Create Cache`, `Cache Details`, `Caches`.
- **A command's last word is ``Noun `name` verbed.``** For example, ``Cache `sessions` created.`` There is no need for "successfully", since the green checkmark already says so.
- **A confirmation names the resource the way the success line will.** ``Delete cache `sessions`?``
- **Backticks mark anything someone might type back**, in prose, notes, titles, and spinners alike.
- **Errors say "Could not…"**, never "Failed to…".
- **A yes-or-no question is a verb phrase.** `Enable auto upgrade?` rather than `Auto upgrade?`.

<a name="the-kitchen-sink"></a>

## The Kitchen Sink

The `examples/kitchen-sink` directory holds a small CLI that uses every piece of Baton: every prompt, every block, a form that asks again when its name is taken, a paged table, and a destructive command. It is the best place to see how Baton looks and feels. Once you have cloned the repository and run `pnpm install`, you may try it:

```sh
pnpm kitchen-sink create
pnpm kitchen-sink create --name=taken --json
pnpm kitchen-sink regions
```

<a name="contributing"></a>

## Contributing

Thank you for considering contributing to Baton! The contribution guide can be found in the [Laravel documentation](https://laravel.com/docs/contributions).

<a name="code-of-conduct"></a>

## Code of Conduct

In order to ensure that the Laravel community is welcoming to all, please review and abide by the [Code of Conduct](https://laravel.com/docs/contributions#code-of-conduct).

<a name="security-vulnerabilities"></a>

## Security Vulnerabilities

Please review [our security policy](https://github.com/laravel/baton/security/policy) on how to report security vulnerabilities.

<a name="license"></a>

## License

Baton is open-sourced software licensed under the [MIT license](LICENSE.md).
