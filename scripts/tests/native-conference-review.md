# Native conference intake and checkout regression checks

These fixtures use synthetic records, local PostgreSQL-WASM, a mocked provider, and an isolated browser; they do not send email, charge a payment method, or write to a live database.

- Install the app's locked dependencies using `pnpm install --frozen-lockfile`.
- Supply `SV_PGLITE_ENTRY` with the ES module path of a separately installed `@electric-sql/pglite` test dependency (or use the package in the local development environment).
- Run `node --experimental-transform-types scripts/tests/native-guest-sql.mjs`, `node --experimental-transform-types scripts/tests/native-guest-route-fixture.mjs`, and `node --experimental-transform-types tests/analytics/native-checkout-sql.mjs`.
- Run `node --experimental-transform-types --test scripts/tests/abstract-parity.mjs tests/guide-catalog.test.mjs tests/analytics/*.test.mjs` and `node --experimental-transform-types scripts/check-chat-attachments.mjs`.
- Optional actual-browser analytics isolation fixture: `SV_CHROMIUM=/path/to/chromium python tests/analytics/isolated-browser.py` (requires Python Playwright). All network requests are intercepted.

## Release requirements

Apply the two additive migrations for native guest intake and native conference Dodo checkout tracking. Native guest writes are restricted to the exact configured public app origin and enabled native email delivery flags; preview aliases do not write guest records. Existing official guest forms and historical records remain available. Existing Vercel conference payment callback remains authoritative: do not switch webhook routing as part of this release. Dodo uses the original USD product ledger with adaptive MYR customer currency, and verification rejects missing or mismatched settlement facts. Live provider payment and email delivery need a controlled real-world transaction after release; tests do not create one. Existing GA4 stream is retained, with optional consent and private-app isolation.
