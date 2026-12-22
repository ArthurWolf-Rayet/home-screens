# Building a plugin

A working guide for writing a plugin for this hub: how to start, how to keep working when Home Screens updates, and how to share a wall with other plugins without stepping on them.

Companions, in the order you will want them:

| Where | What it gives you |
|---|---|
| [Plugin development](https://homescreens.dev/docs/plugin-development) (`website/content/docs/plugin-development.md`) | The field-by-field reference: every manifest key, every SDK member, every proxy option |
| [Plugin template](https://github.com/home-screens/home-screens-plugin-template) | A repo you can clone that already builds a bundle and runs against a local hub |
| [Standings plugin](https://github.com/home-screens/home-screens-plugin-standings) | A real plugin with a proxy, a custom panel, several views and a migration |
| This document | The things that are not obvious from a field list: what breaks on update, and what breaks other people |

Read "The deal" and "What your plugin does not get to assume" before writing code. They decide most of the rest.

---

## The deal

A plugin is a module the hub loads at runtime. It is not a fork, not a patch, and it runs inside the same browser tab as the wall, the editor and every other plugin.

| The host promises | The host does not promise |
|---|---|
| `window.__HS_SDK__` stays a stable, documented surface (typed as `HsSdk` in `src/types/plugins.ts`) | Any member of `window.__HS_SDK__` you found by reading host source but that is not in `HsSdk` |
| Your module type (`plugin:<moduleType>`) keeps resolving as long as you keep the name | That the host's React version, Tailwind classes, DOM structure or CSS variables stay as they are |
| Your config reaches you through `config`, and it is migrated when you ship a migration | That host API routes, host modules, or `data/` file shapes are an interface |
| `pluginFetch`, secrets, tokens and shared state keep their documented behaviour | Isolation from other plugins: there is none, and there will not be any |
| Your plugin directory is replaced on update, while settings, secrets and tokens are kept | That you can write files at runtime, or run any server-side code |

The practical reading: **talk to the host only through the documented SDK, and treat everything else as an implementation detail that a future release may change without notice.**

---

## The moving parts

| Thing | Rule |
|---|---|
| `id` | Letters, digits, `_` and `-` only. It is the folder name under `data/plugins/`, the key for secrets and tokens, and the prefix of your shared-state keys (`plugin:<id>:`, lowercased). **Never change it.** |
| `moduleType` | Registers as `plugin:<moduleType>`. It is written into `config.json` on every placed card. **Never change it.** Renaming it orphans every module: each one turns into a "needs its plugin" placeholder and there is no migration for it. |
| `version` | Semver. Bumping it is what makes the update path run; the bundle URL is version-stamped and config migrations only run when the version changes. |
| `minAppVersion` | The release you actually need. Checked at install time against the hub's release line (a `1.8.0-rc.0` build satisfies `1.8.0`). Raising it never breaks an existing install, but it does block new installs on older hubs. |
| Bundle | One file, `dist/bundle.js`, a classic IIFE. Loaded with an inline `<script>`, so it executes once, synchronously, with no module loader. |
| Manifest | `manifest.json` at the plugin root. The hard floor is `id`, `name`, `version`, `moduleType`, `category`; everything else degrades or is optional. |
| `icon` | Matched against the host's curated list of lucide names, in PascalCase (`Droplets`, `Thermometer`, `Radar`, `Star`). An unknown name is not an error: it silently falls back to a puzzle piece, so check the palette after you install. |
| Settings | Values shared by every instance, stored on the installed record, declared with `settingsSchema`. |
| Secrets | API keys and credentials, declared with `secrets`, stored outside the plugin folder, never sent to the browser. |
| Tokens | Sign-ins run by the host from a manifest `auth` declaration, stored outside the plugin folder. |
| State keys | Published with `publishState`, namespace forced to `plugin:<id>:`. |

---

## Build setup

The bundle must be a single classic script that ends by exposing its exports. React and React DOM come from the host; a second copy of React anywhere in the page breaks hooks for every module, not just yours.

The one fiddly part is mapping `react` to the host's global. Marking it external is not enough: esbuild then emits a `require("react")` that only exists under Node and throws in a browser. Map the module names to `window.React` / `window.ReactDOM` instead.

```js
// esbuild.config.mjs
import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/index.tsx'],
  outfile: 'dist/bundle.js',
  bundle: true,
  format: 'iife',
  globalName: '__HS_PLUGIN__',
  target: 'chrome100',
  minify: true,
  sourcemap: false,
  // The classic JSX transform emits React.createElement, so no
  // `react/jsx-runtime` import is generated that the host cannot satisfy.
  // Each file that uses JSX needs React in scope, so import it.
  jsx: 'transform',
  plugins: [{
    name: 'host-react',
    setup(build) {
      const hostGlobals = { react: 'React', 'react-dom': 'ReactDOM' };
      build.onResolve({ filter: /^react(-dom)?$/ }, (args) =>
        hostGlobals[args.path] ? { path: args.path, namespace: 'host-react' } : undefined);
      build.onLoad({ filter: /.*/, namespace: 'host-react' }, (args) => ({
        loader: 'js',
        contents: `module.exports = window.${hostGlobals[args.path]};`,
      }));
    },
  }],
});
```

If you prefer another bundler, the requirements are the same: classic script output, one file, `window.__HS_PLUGIN__` as the global export name, React and React DOM resolved to the host's globals. Rollup/Vite library mode with `output.globals = { react: 'React', 'react-dom': 'ReactDOM' }` does this natively.

Things that will not work:

- ESM output (`export` at the top level), top-level `await`, or code splitting. There is no module loader.
- Dynamic `import()`: it resolves against the page's origin, where your extra chunks do not exist.
- Assigning `window.__HS_PLUGIN__` asynchronously. The loader reads it immediately after the script runs and throws `Bundle did not set window.__HS_PLUGIN__` otherwise. With `globalName` set, your `export default` does this for you; if you hand-write the bundle, assign it at the end, synchronously.
- A heavy dependency tree. Every wall parses your bundle on every load, on a Pi. A few hundred kilobytes is fine; megabytes are not.

### A minimal manifest

```json
{
  "id": "acme-tides",
  "name": "Tides",
  "version": "1.0.0",
  "description": "Today's tides for one station.",
  "author": "Acme",
  "license": "MIT",
  "minAppVersion": "1.2.0",
  "moduleType": "acme-tides",
  "category": "Weather & Environment",
  "icon": "Droplets",
  "defaultConfig": { "station": "9414290", "refreshSeconds": 900 },
  "defaultSize": { "w": 360, "h": 220 },
  "exports": { "component": "default" },
  "allowedDomains": ["api.example.com"],
  "permissions": ["network", "secrets"],
  "secrets": [
    {
      "key": "api_key",
      "label": "API key",
      "description": "From example.com/keys.",
      "required": true,
      "placeholder": "sk-..."
    }
  ],
  "configSchema": {
    "type": "object",
    "properties": {
      "station": { "type": "string", "title": "Station", "ui:widget": "text" },
      "refreshSeconds": {
        "type": "number",
        "title": "Refresh every (seconds)",
        "minimum": 300,
        "maximum": 7200,
        "ui:widget": "slider",
        "ui:step": 300
      }
    }
  },
  "providesState": [
    { "key": "next_high", "label": "Next high tide", "sampleValues": ["06:12"] }
  ],
  "translations": { "en-US": "translations/en-US.json", "de-DE": "translations/de-DE.json" }
}
```

### A minimal component

The wall renders your component bare, inside a positioned box. There is no card, wrapper, theme class or padding around it: **your root element paints the card**, including the style the household chose.

```tsx
import React, { useEffect, useState } from 'react';

type Config = { station: string; refreshSeconds: number };

// `style.fontFamily` is a font registry id ("inter", "georgia"), not a CSS
// stack. The SDK does not expose the host's resolver, so keep the ids you
// support and let anything else inherit the wall's font.
const FONT_STACKS: Record<string, string> = {
  inter: 'var(--font-inter), system-ui, sans-serif',
  georgia: 'Georgia, var(--font-gelasio), serif',
  mono: 'ui-monospace, Menlo, monospace',
};

export default function TideCard({ config, style }: { config: Config; style: Record<string, unknown> }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sdk = window.__HS_SDK__;
  const s = style as Record<string, string | number | undefined>;

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;

    const load = async () => {
      try {
        const res = await sdk.pluginFetch('acme-tides', {
          url: `https://api.example.com/tides?station=${encodeURIComponent(config.station)}`,
          secretInjections: { header: { Authorization: 'Bearer {{api_key}}' } },
          cacheTtlMs: config.refreshSeconds * 1000,
        });
        if (!res.ok) throw new Error(`Upstream ${res.status}`);
        const json = await res.json();
        if (alive) {
          setText(json?.next_high ?? sdk.translate('plugin:acme-tides.noTides'));
          setError(null);
          sdk.publishState('acme-tides', 'next_high', String(json?.next_high ?? ''));
        }
      } catch (err) {
        // Keep the last reading on screen; say it is not updating.
        if (alive) setError((err as Error).message);
      }
    };

    load();
    timer = setInterval(load, Math.max(300, config.refreshSeconds) * 1000);
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [config.station, config.refreshSeconds]);

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        backgroundColor: s.backgroundColor as string,
        color: s.textColor as string,
        padding: s.padding as number,
        fontFamily: FONT_STACKS[s.fontFamily as string],
        fontSize: s.fontSize as number,
        borderRadius: s.borderRadius as number,
        border: s.borderWidth ? `${s.borderWidth}px solid ${s.borderColor}` : undefined,
        opacity: s.opacity as number,
        backdropFilter: s.backdropBlur ? `blur(${s.backdropBlur}px)` : undefined,
      }}
    >
      <div style={{ fontSize: '0.8em', opacity: 0.7 }}>{sdk.translate('plugin:acme-tides.title')}</div>
      <div style={{ fontSize: '1.8em', fontWeight: 600 }}>{text ?? sdk.translate('plugin:acme-tides.loading')}</div>
      {error && <div style={{ fontSize: '0.75em', opacity: 0.6 }}>{sdk.translate('plugin:acme-tides.stale')}</div>}
    </div>
  );
}
```

If you ship a `ConfigSection`, export it too; with `globalName` set, every named export lands on `window.__HS_PLUGIN__` automatically. Reference it from the manifest.

---

## Props your component receives

| Prop | Meaning |
|---|---|
| `config` | This instance's saved config. New keys are filled from `defaultConfig` when a module is added and on the next version change, so a restored or hand-edited instance may lack them: read with a fallback |
| `style` | The resolved `ModuleStyle` (background, text colour, padding, font, size, radius, border, opacity, blur, shadow). `fontSize` already has the household's Text size applied, and `fontFamily` is a registry id, not a CSS stack |
| `timezone` | The household timezone, unless the instance config carries its own `timezone` key |
| `timeFormat` | The household clock preference, possibly absent |
| `fullscreenTheme` | The display's full-screen theme id |

Plus data, only when your manifest declares `dataRequirements`:

| Requirement | Props |
|---|---|
| `location` | `latitude`, `longitude` |
| `weather` | `hourly`, `forecast`, `minutely`, `alerts`, `units`, `locationName`, and `weatherError` / `weatherStaleSince` / `locationMissing` while things are missing or failing |
| `calendar` | `events`, plus `calendarSetup`, `calendarStatus`, `calendarLoading`, `sourceStatus`, `people`, `groups`, `calendarOrder`, `swatches` while the matching situation applies |

Two things people assume and are wrong about:

- **You are not told your instance id.** `moduleId` and `screenId` are passed to a `ConfigSection`, not to the wall component. If you need per-instance identity, put it in the instance config.
- **You do not get the box size.** Lay out with `width: 100%` / `height: 100%`, and use a `ResizeObserver` if you genuinely need pixel dimensions. `getHostSettings()` gives the whole display's size, not your card's.

Every prop can be absent on a hand-edited or restored config. Read with `??`, never with `config.foo.bar` on an unguarded object.

---

## Data

### `pluginFetch` is the only door out

External calls go through the hub's proxy, which injects secrets, enforces the domain allowlist, applies the SSRF rules and caches the answer. Secrets never reach the browser.

```js
const res = await sdk.pluginFetch('acme-tides', {
  url: 'https://api.example.com/tides?station=9414290',
  method: 'GET',                                  // GET, POST, PUT, PATCH
  headers: { 'Accept': 'application/json' },
  secretInjections: {
    header: { Authorization: 'Bearer {{api_key}}' }, // {{key}} from your secrets
    // query: { apikey: '{{api_key}}' },
  },
  cacheTtlMs: 15 * 60_000,                        // 0 disables, 1 hour max
});
```

Budgets and limits, so you design for them instead of discovering them:

| Limit | Value |
|---|---|
| Requests | 60 per minute per plugin; 240 with `localNetwork` |
| Request body | 1 MB |
| Response body | 5 MB |
| Upstream timeout | 15 seconds on the hub |
| Client timeout | 60 seconds on the wall, then the request rejects |
| Redirects | 5 hops, each re-checked against the allowlist |
| Cache | 50 entries total, shared by every plugin, keyed by plugin id, URL and headers |
| Domains | Only `allowedDomains`; `*` needs `localNetwork` |

Consequences worth respecting:

- Poll no faster than the data changes. The cache is small and shared: a plugin fetching many distinct URLs evicts everyone else's entries, and a plugin hammering the proxy slows the household's calendar and weather fetches on the same Pi.
- Set `cacheTtlMs` at or below your poll interval, not above it, so a manual refresh is not answered from a cache older than the screen.
- Use `skipAuth: true` only for a public endpoint on a token domain that would reject the header.
- Do not call the upstream API directly from the browser. It works for some hosts, but you lose secret injection, the allowlist, and any chance of keeping a key off the wall.
- Do not call the host's own API routes to write things. The wall has a display session and some writes are permitted; a plugin writing family data because it could is a bug, not a feature.

### `useFetchData` is for host routes only

`useFetchData(url, intervalMs)` issues a GET, so it can only read host endpoints such as `/api/weather`. The plugin proxy only accepts POST, so pointing `useFetchData` at it returns 405 forever.

It returns `[data, errorMessage, updatedAt]`. `data` is null until the first answer, `errorMessage` is a string (not an Error), `updatedAt` moves on every successful fetch, and each fetch hands you a fresh deep copy. Errors keep the last data.

### Keep the last good value

A wall with no network is the normal case, not the exception. On failure, keep drawing the last reading and say it is not updating. Never replace the card with an empty box. A plugin that blanks on a blip makes the whole wall look broken.

### Report an outage once

When your upstream is down, conditions that depend on your keys look wrong for no visible reason. Report it so the editor can explain:

```js
sdk.reportProviderHealth('acme-tides', {
  ok: false,
  message: sdk.translate('plugin:acme-tides.down'),
  since: firstFailureAt, // stay the same for the whole outage
});
// exactly once, on recovery:
sdk.reportProviderHealth('acme-tides', { ok: true });
```

Report nothing while healthy. `message` is rendered verbatim, so translate it yourself first.

---

## Config, settings, secrets

Three different places to put a value, and picking the wrong one is how keys leak or updates lose data.

| Where | Scope | Survives update | Use for |
|---|---|---|---|
| `config` (`configSchema` or `ConfigSection`) | One module instance | Yes, migrated | What this card shows: a station id, a view mode, a list of entities |
| `settingsSchema` | Every instance of the plugin | Yes | Connection URLs, poll cadence, one shared login-free endpoint |
| `secrets` | Every instance | Yes, and never sent to the browser | API keys, app passwords |

Rules:

- **A key is never config and never a setting.** Config lives in `config.json` and settings in `installed.json`: both are plaintext, both are readable through the ordinary API, and both are in every backup. A secret lives in its own 0600 file, is never sent to the browser, and only travels inside a backup's locked credential payload. That is the only place a key belongs.
- `configSchema` and `ConfigSection` are mutually exclusive. Shipping a `ConfigSection` silently removes every `configSchema` control from the property panel, with no error. A `ConfigSection` must render every control you want people to have.
- Keep config small. It rides every config read, every editor save and every backup. Cap list lengths and validate anything the user typed.
- Settings are type-checked against the `settingsSchema` property type, unknown keys are dropped, and the whole object is capped at 32 KB. Declare a `default` per field and the host seeds it on save.
- Settings are not a prop your card receives, and saving them deliberately does not remount your card, because that would restart every instance's fetch loop. A `stateProvider` gets them as a `settings` prop; a card should read `getPluginSettings()` when it fetches, not assume a save will re-render it.
- Secrets are declared in the manifest and stored at `data/plugin-secrets/<id>.json`, mode 0600, outside the plugin folder. The client can ask whether one is set, never what it is. `{{key}}` placeholders resolve server-side only.
- For OAuth, declare `auth` and let the host run the flow. Two rules catch people out at install: `tokenTargetDomains` must list concrete hosts that appear verbatim in `allowedDomains` (a `*.example.com` wildcard does not cover `api.example.com`), and `scopes` must be non-empty even for `client_credentials`.
- `getAuthStatus(pluginId)` returns a Promise and never rejects. Await it. Handle the proxy's `401 auth_expired` body as "ask them to reconnect" and `503 upstream_unavailable` as "try again later", not as a reason to reconnect.

### Migrations for a changed config shape

Key each entry by the version that **introduces** the change. Updating from `old` to `new` runs every entry in `(old, new]` in ascending order, then deep-merges `defaultConfig`.

```json
{
  "version": "1.2.0",
  "configMigrations": {
    "1.1.0": { "renames": { "zipCode": "postalCode" } },
    "1.2.0": { "defaults": { "units": "auto" } }
  }
}
```

What the engine does and does not do:

- `renames` move a **top-level** key only, and only when the old key is present and the new one is not. Nested renames are not supported.
- `defaults` fill a key only when it is absent.
- Adding a field is safe but not instant: `defaultConfig` fills it when a module is added and on the next version change, so configs that have not been through an update yet lack it. Read every new field with a fallback.
- The final deep merge with `defaultConfig` fills missing keys, descends into plain objects, never overwrites an existing value, and never merges arrays.
- A migration runs once per module instance, server-side, across every display's screens. A failed run retries on the next load.
- Keying it one version too low is the classic bug: it is skipped for the update that ships it, and still runs for anyone who jumps past that version, so two households end up with different shapes.

Migration is for config shape, not for behaviour. If you change what a saved value means, migrate it or stop reading it, because a value written three releases ago still arrives.

---

## What your plugin does not get to assume

This is the update-safety section. Each item is a real failure mode, not a style preference.

### Use only `HsSdk`

`src/types/plugins.ts` declares the contract, and `src/components/PluginGlobals.tsx` is what installs it. If it is not in that type, do not call it, even if you can see it on `window.__HS_SDK__` today.

- `AccordionSection` and `useModuleConfig` are **absent on the wall**. Guard with `?.` or a `typeof` check if one component can run on both surfaces.
- `startAuth` and `setPluginSettings` are always present, but on the wall they are inert: `startAuth` no-ops and `setPluginSettings` resolves `{ ok: false }`. Never depend on either having an effect there.
- Wrap calls in `try/catch`. A throw during render is contained to your card; a throw in an event handler, a promise or a timer is not contained by anything.
- Use `getHostSettings()` for timezone, units, coordinates and display size, rather than reading `/api/config` or the browser's own locale.
- Pin `minAppVersion` to the release that first shipped the member you use. If you start using a newer member, raise it in that release and keep a fallback for a version or two.

### Be idempotent: every plugin change re-executes every bundle

The hub hashes every installed plugin's id, version and enabled flag. Any install, update, enable or disable changes that hash, and **every wall re-executes every bundle**, including yours.

So top-level code must be side-effect free:

- No `addEventListener` at module scope, no timers, no fetches.
- A `<style>` tag injected by the bundle needs a fixed `id` plus a check, or a reload adds another copy each time.
- Module-scope caches vanish on reload; do not treat them as durable.
- Anything you keep in `localStorage` is shared with the host and every other plugin. Prefix it (`acme-tides:...`), version it, and validate it on read, because a reload may hand you a value an older build wrote.
- A dev bundle change, or another plugin being installed, is enough to trigger this. Assume it happens while your card is on screen.

### Never touch the host's globals

`window.React`, `window.ReactDOM`, `window.__HS_SDK__` and `window.__HS_PLUGIN__` belong to the host. Do not assign to them, do not add keys to the SDK, do not monkey-patch `fetch`, `console`, `history` or `document.title`. `window.__HS_PLUGIN__` is cleared immediately after your bundle is read; anything that reads it later gets another plugin's exports or nothing.

### Do not rely on host styling

- **Tailwind classes from the host's source do not exist for you.** Your bundle is loaded at runtime from `data/`, which the stylesheet build never scans. Inline styles, or a `<style>` element your bundle owns, are what you control.
- Do not target host class names, DOM structure or nesting. A host restyle is not a breaking change you get to veto.
- Do not write global CSS: no `html`, `body`, `:root`, `*` or element selectors. Scope every class with your plugin prefix.
- Do not depend on host CSS variables for colour or theme: the token names are guarded inside the host and change with a theme. The `--font-*` variables are the one exception, because the host's own font stacks are built from them.
- External fonts are blocked by the page's content policy (`font-src 'self' data:`). Bundle a font as data, or use the host font stack.
- `style.fontFamily` is a registry id (`inter`, `georgia`, `mono`, ...), not a CSS stack, and the resolver is not in the SDK. Map the ids you support to stacks yourself, and let an unknown id inherit, which every release can add to.
- Inline `style` is allowed, so the `style` prop always works.

### React rules

- Function components and hooks only, from the host's React. No `ReactDOM.render`, no legacy class lifecycles, no bundled helper that expects a different React.
- React's development mode can run effects twice, and your component unmounts every time the screen rotates. Every effect needs an idempotent body and a cleanup.
- Never mutate `config` or `style`. Emit changes through `onChange` in a `ConfigSection`.
- Do not block the main thread with long synchronous loops, large JSON parsing per render, or a `requestAnimationFrame` loop that never stops. One busy module makes screen transitions and timers feel slow for every other module, on a Pi.

### Manifest and registry rules

- `id` and `moduleType` are permanent. So is the meaning of a saved config value, unless you migrate it.
- The module registry is a map: a second plugin with the same `moduleType` overwrites the first, and the load order is a parallel race, so which one wins can change between loads. Prefix your module type with your vendor name.
- An uninstall removes every one of your modules from every screen before deleting anything. Disabling keeps them and shows the placeholder. That asymmetry is why renaming `moduleType` is unrecoverable.

---

## Sharing a wall with other plugins

Everything runs in one JavaScript realm, one DOM, one browser process, one Pi. "Isolation" does not exist, so good citizenship is the only mechanism.

### Namespace everything you own

| Resource | Do this |
|---|---|
| Plugin `id`, `moduleType` | One vendor-prefixed name each, used forever |
| Shared-state keys | Pass the un-prefixed key (`next_high`); the host adds `plugin:<id>:`. Never try to write into another plugin's namespace: the host only strips your own prefix, so such a key ends up double-prefixed in your own |
| `localStorage` | `acme-tides:...`. The host uses `hs-` and `hs:` prefixes; do not reuse either |
| CSS classes | `acme-tides-...`, and a style tag id of the same name |
| DOM ids | Prefixed; the page has one document |
| Window properties | None. If you truly need one, prefix it and expect it to be wiped by a reload |
| Global listeners | None outside an effect with cleanup |

### The shared-state bus has a budget

The bus holds 256 keys and 1 KB per value, **for the whole tab**, host keys included. A plugin that publishes one key per entity can starve every other producer. Design for demand instead of publishing the world.

- Static keys: manifest `providesState`.
- Config-driven keys: export `deriveProvidedKeys(config)`, which the editor calls per instance.
- A large or remote key space: export `searchStateKeys(query, { limit, settings })`. Match on the **full prefixed key** as well as the label; the host calls it with a saved key to resolve it back to its descriptor, and a label-only matcher quietly costs every saved condition its value picker.
- Best option for a data feed: a `stateProvider` component (manifest `exports.stateProvider`). The host mounts one per plugin, independent of any placed module, and hands it `demandedKeys`: exactly the keys some condition, rule or Text token actually references. Publish those, clear the ones that drop out, and stay idle while the list is empty. It receives plugin settings, not per-module config; if keys depend on instance config, keep using a background provider instance plus `deriveProvidedKeys`.

Clearing rules, which are the sharpest edge on the bus:

- `clearState` is unconditional. There is no reference count.
- **Never clear in an unmount cleanup.** Screens rotate, so unmounting is routine, and a module clearing on unmount wipes a value its own background provider still owns. A cleared value is held for 15 seconds and then dropped; an event-driven producer may not publish again for hours, so every conditioned module stays hidden until it does.
- Clear only when the value genuinely no longer exists: the entity was removed, the connection ended for good.

### Facts for the meal board

A plugin that knows what came home from the shop can tell the meal board which ingredients need thawing or should be used first. Publish one key named `meal-came-home` (the host prefixes it as `plugin:<id>:meal-came-home`). The value is JSON, at most 1 KB:

```json
{ "items": [ { "name": "Chicken", "frozen": true, "useBy": "2026-12-24" } ] }
```

- `name` matches the ingredient name on a saved meal (`groceryItemKey` ignores case and spacing).
- `frozen: true` makes the board show when to take the item out of the freezer, counted back from the meal's serving time.
- `useBy` (`YYYY-MM-DD`) shows the meal as "Use first" and displays the date.
- Keep the list to the items that are actually frozen or short-dated. A bare list also works, and `inFreezer` is accepted for `frozen`. See `src/lib/meal-board.ts`.

### Share the proxy politely

- One poll per plugin, not per card. If ten instances are on screen, they still share one upstream and one budget.
- Few distinct URLs, because the response cache is 50 entries for everyone.
- Respect 429. Back off rather than retrying in a tight loop.
- Do not pass a household secret through another plugin's route to get around your own allowlist. The proxy is keyed by plugin id, not by caller: any installed plugin can call any other's proxy route and receive its authenticated response. That is accepted inside the install trust boundary, but it means another plugin is not a place to hide anything.

### Behave on a wall

A wall is a shared object in a family room, showing one screen at a time, running for months.

- Do not call `emit({ type: 'navigate' })` on a timer. It takes the screen from the rotator, the profile schedule and everyone else. Emit navigation only in response to a person tapping your card.
- `emit({ type: 'refresh' })` forces the host's own data fetch. Do not loop it.
- No `alert`, `confirm`, `prompt`, `window.open`, top-level navigation or `beforeunload`. A blocking dialog freezes the whole kiosk.
- No `position: fixed` overlays, popups or tooltips outside your card. You own your box, not the page.
- No global keyboard, wheel or scroll handlers; the wall has its own tap, hold and screen behaviour.
- No audio autoplay, and mute anything that plays. Nothing should suddenly make noise in a kitchen at 6am.
- Cap lists, images and DOM size. A thousand-row table is a slow wall for everyone.
- Cancel in-flight work on unmount. A fetch that resolves into a dead component is a leak, not a bug report someone can act on.

### Errors and voice

- Catch async errors and render a short line, in the household's language. An uncaught rejection is not contained by the module boundary; it lands in the wall's console.
- Log through `emit({ type: 'log', level, message })`, sparingly, and never log a secret or a full response body.
- Strings: ship `translations`, call `translate('plugin:<id>.<key>')`, and accept that a miss returns the raw key. Use `formatDate`, `wallClock` and `formatNumber` rather than the device's own locale and clock.
- Plain, kind language. The people reading the wall include children: no jargon, no "admin", no error codes. The host's own strings avoid em-dashes, and matching that keeps the wall consistent.
- Never render an empty card. Unconfigured, loading, offline and one-member households all need words or a placeholder. Placeholder content in an unconfigured module is intentional.
- Member-based views must work with five or more people: aggregate, do not draw one widget per person.

---

## Testing your plugin

### Development loop

1. Serve `manifest.json` and `dist/bundle.js` from a local server's root.
2. In the editor, open the **Developer** tab and paste that URL.
3. The plugin appears in the palette, registers server-side (so `pluginFetch` works), and hot-reloads when the bundle's ETag changes, about every 2 seconds.

Two limits worth knowing before you conclude something is broken:

- Dev overrides apply in the editor tab and the window its **Preview** button opens. A `/display` tab loads the installed copy on purpose, so a dev override cannot blank the kiosk.
- To see a build on a real Pi, install it: **Install from file...** takes the tarball straight from your computer, and an update can carry the same version number, which is the fast way to test a rebuilt bundle without a version bump.

### Before you ship

- Manifest passes validation. The installer runs the full check, so an invalid manifest fails before anything renders.
- Install, update (with a version bump), disable, re-enable, uninstall. After uninstall, no card is left behind and no secret remains.
- The update path with a real migration, starting from the **previous** release's config, and from two releases back.
- Empty config, missing secret, wrong secret, 401, 429, timeout, offline, and a response with a field missing.
- Two instances on one screen, and five on one screen.
- Portrait 1080x1920 and landscape, and a card resized small and large.
- Locale change: every string you draw follows it.
- Editor and display both: your `ConfigSection` does not assume `AccordionSection` exists on the wall, and your card does not assume `useModuleConfig` exists.
- Install a second, unrelated plugin while yours is on screen: every bundle is re-executed, so yours must come back with its data and must not double its timers, duplicate its styles or leak handlers.

Anything you could not test is a limitation to write down, not a pass.

---

## Packaging and shipping

```
acme-tides/            <- one top-level folder, stripped on install
  manifest.json
  dist/bundle.js
  translations/en-US.json
  translations/de-DE.json
```

```bash
tar -czf plugin.tar.gz -C build acme-tides
# or: npm pack   (a package/ folder strips to the root the same way)
```

- The archive is capped at 50 MB. A real bundle is well under a megabyte.
- Links and special files are refused, as is a missing `manifest.json` or `dist/bundle.js`.
- Registry installs verify a SHA-256 you publish. Update the hash with every release.
- A plugin installed from a file or URL shows an **External** pill and keeps its stored link across updates.
- `channel: "beta"` on a version ships a pre-release without moving the whole plugin to beta. Turning beta off never removes an installed beta; there is a "go back to stable" row for that.
- Bump the version for every release. The bundle URL is version-stamped, and migrations only run when the version changes.
- To get listed, submit the repository through homescreens.dev/plugins/submit; it checks for a public repo, a valid manifest and a release with `plugin.tar.gz` attached.

---

## Symptoms and what they mean

| What you see | Likely cause |
|---|---|
| `Invalid hook call` or a wall that dies when your card renders | React was bundled instead of taken from the host |
| `Bundle did not set window.__HS_PLUGIN__` | No default export, or ESM output, or the assignment is not synchronous |
| `Bundle missing component export "default"` | `exports.component` names an export your bundle does not have |
| Every card shows the "needs its plugin" placeholder | The plugin is disabled or failed to load, or `moduleType` was renamed |
| Your config controls vanished from the panel | You ship a `ConfigSection`, which replaces `configSchema` |
| `405` from `useFetchData` | It GETs; the plugin proxy only accepts POST. Use `pluginFetch` |
| `403` from the proxy | Host not in `allowedDomains`, or a LAN address without `localNetwork` |
| `429` | Over 60 requests a minute (240 with `localNetwork`). Poll slower, or set a cache TTL |
| `401 auth_expired` | The grant is gone: ask for a reconnect. `503 upstream_unavailable` means wait instead |
| `Secret "x" is not configured` | The placeholder is right but nobody saved that key |
| A conditioned module is hidden for hours | Something cleared the key on unmount, or the producer stopped publishing |
| Conditions show no value picker or unit | `searchStateKeys` does not match on the full prefixed key |
| Old config shape after an update | A migration keyed to the wrong version, or a rename nested below the top level |
| Data stops after an update | A Host SDK member you relied on was never part of the contract |
| Everything gets slow after installing your plugin | A render loop, a per-instance poll, or an unbounded list on a Pi |

---

## Where to check the truth in this repo

| Question | File |
|---|---|
| Which SDK members exist, and with what signature | `src/types/plugins.ts` (`HsSdk`) |
| What the SDK actually does, per surface | `src/components/PluginGlobals.tsx`, `src/components/PluginGlobalsEditor.tsx`, `src/lib/plugin-sdk-display-stubs.ts` |
| What a manifest may contain, and what is rejected | `src/lib/plugins.ts` (`validateManifest`) |
| How bundles are fetched, executed and registered | `src/lib/plugin-loader.ts` |
| Proxy rules, limits and redirects | `src/app/api/plugins/proxy/[pluginId]/route.ts`, `src/lib/plugin-proxy.ts` |
| Shared-state key rules and caps | `src/lib/shared-state-types.ts`, `src/lib/shared-state-store.ts` |
| Config migration semantics | `src/lib/plugin-config-migration.ts` |
| What props a module is given | `src/lib/module-props.ts`, `src/components/display/ModuleMount.tsx` |
| Style fields a card can paint | `src/types/config.ts` (`ModuleStyle`, `DEFAULT_MODULE_STYLE`) |

Reading the host's source tells you what today's build does. It tells you what tomorrow's build promises only when the thing you read is in `HsSdk`, the manifest type, or the public docs.
