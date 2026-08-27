# bugtail-js

JavaScript SDKs for [bugtail](https://github.com/bugtail/bugtail): `@bugtail/browser`
and `@bugtail/node`, over a shared `@bugtail/core`.

## Why these exist

The Sentry protocol has always been supported, and pointing `@sentry/browser` at a
bugtail DSN works. These exist for the half that protocol cannot do from outside:

- **Only your own errors.** A public page runs extensions, tag managers, analytics
  and chat widgets, all throwing into the same `window.onerror`. Tell the SDK which
  hosts serve your scripts and everything else is dropped **before it is sent** —
  no request, no bandwidth, no slice of your rate limit.
- **`in_app` we know rather than guess.** The server can only infer it from the
  shape of a path, which works for a server stack and much less so for a bundle on
  a CDN. The SDK knows its own origin at runtime, so it just says.
- **One beacon.** A closing page gets one chance to send. Errors, logs, sessions
  and traces go in one body to `POST /ingest/{key}/batch`, so `pagehide` is not
  four requests racing the browser.

## Install

```bash
npm install @bugtail/browser
```

## Browser

```js
import { init, captureException } from '@bugtail/browser';

init({
    dsn: 'https://<public key>@ingest.bugtail.test/1',
    release: 'web@1.4.2',
    environment: 'production',
    ownScripts: ['app.example.com', '*.cdn.example.com'],
});
```

`window.onerror` and `unhandledrejection` are handled from that point on;
`captureException` and `captureMessage` are there for the rest.

### ownScripts

The list of hosts that serve **your** code. Leave it out and everything is sent,
and the collector decides. Some things worth knowing:

- `*.example.com` covers the domain **and** everything under it.
- Ports are ignored, and a pasted URL works: `https://app.example.com:5173/` is
  read as `app.example.com`.
- Source maps are resolved on read by the server, so list the host that **serves
  the bundle**, not the path your sources have.
- A `captureMessage` is never filtered. You called it yourself.

This only saves traffic. Set `own_script_hosts` on the collector as well — that is
the boundary, because anything holding the key can post whatever it likes. The
server counts what it refuses, per host, on the collector's settings screen, so a
CDN host nobody remembered to list shows up as a growing number rather than as bug
reports that quietly stopped.

## Node

```js
import { init, captureException } from '@bugtail/node';

init({ dsn: process.env.BUGTAIL_DSN, release: 'api@2.0.0' });
```

`uncaughtException` and `unhandledRejection` are handled. There is no `ownScripts`:
a server has no third-party scripts, and a stack of file paths carries no host to
match on anyway.

## Layout

| Package | What it holds |
| --- | --- |
| `@bugtail/core` | The wire protocol, DSN parsing, stack parsing, the filter, the batching client. |
| `@bugtail/browser` | Global handlers, browser and OS detection, the beacon transport. |
| `@bugtail/node` | Process handlers and a plain fetch transport. |

`packages/core/src/protocol.ts` is the contract. It mirrors the batch protocol in
the server's `docs/INGEST.md`, and a change in one without the other is a broken
client in the field.

## Working on this

```bash
npm install && npm test
```

```bash
npm run build
```

Tests run against the source rather than `dist`, so a failure never just means you
forgot to build.

## Status

Early. Errors, batching and filtering work. Breadcrumbs, web vitals, page-load
traces and sessions are next; the protocol already carries all four.
