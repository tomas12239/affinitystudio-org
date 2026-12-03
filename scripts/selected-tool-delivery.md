# Selected tool delivery

The ordinary Next.js client graph must not import the selected tool, even with
`next/dynamic`: its global webpack runtime exposes lazy chunk filenames.

`build-selected-tool.mjs` compiles the existing component separately and writes a
content-addressed browser module plus a **server-only** manifest. `next.config`
and the typecheck command generate these files automatically. React is external;
the generic host injects the same React/JSX runtime and passes the existing app
state and callbacks as props. There is no extra React root or auth provider.

Only the existing server presentation decision passes the module URL to the
host. Country, browser hints, account overrides and generation APIs remain
independent of this delivery change. This removes the ordinary homepage's
module-discovery chain; it is not authorization and cannot conceal the module
from visitors who are intentionally given the tool or already know its URL.

When editing the independent component during `next dev`, restart dev (or run
`node scripts/build-selected-tool.mjs`) to regenerate the asset and manifest.
Do not publish `.generated`, build scripts or source maps as public assets.

For a production build served locally, run:

```sh
node scripts/audit-public-tool-boundary.mjs http://127.0.0.1:3217/
```

The audit follows HTML script URLs and current Next/Webpack runtime chunk maps,
including lazy chunks that the browser did not request. A missing script makes
the audit incomplete rather than passing. Also run the desktop/mobile selected
tool and face-swap tests; their provider requests are mocked. After changing the
bundler/version, check the audit parser against that runtime format again.
