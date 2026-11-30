# packages/cloudflare

Cloudflare Workers and edge infrastructure for `ikuradio`, version-controlled alongside the rest of the workspace and deployed with standard `wrangler` (no IDE/MCP dependency).

## `archive/` — `https://archive.ikurad.io/`

Streaming CDN proxy in front of Hetzner Object Storage (`https://hel1.your-objectstorage.com/ikuradio/`), using Cloudflare's Workers Cache API (`caches.default`) so third-party S3 responses are actually cached in Cloudflare PoPs under the `archive.ikurad.io` zone:

- **Immutable audio beds** (`recordings/*`, `shows/<show>/recordings/*`): PoP + browser cached for 1 year (`public, max-age=31536000, immutable`), `Range` header support, zero-buffer streaming.
- **Sessions** (`sessions/*.json`, `shows/<show>/sessions/*.json`): 5-minute PoP cache (`s-maxage=300`) + automatic Cloudflare Brotli compression.
- **Manifests** (`index.json`, `names.json`, `version.json`): always `BYPASS` (`Cache-Control: no-store`).
- **Observability header:** every response includes `X-Archive-Cache: HIT | MISS | BYPASS`.
- **Strict allowlist:** internal `diary/*`, `thoughts/*`, bucket listings, and path traversal return `404`.
- **CORS:** `Access-Control-Allow-Origin: *` for cross-origin browser `fetch()` from `ikurad.io` and `joulu.ikurad.io`.
- **Zone setting (Cloudflare Dashboard):** enable **Smart Tiered Cache** under `ikurad.io` → **Caching** → **Tiered Cache** so PoP misses share an upper-tier cache near Hetzner `hel1` instead of hitting S3 per PoP.

### Deploying `archive.ikurad.io`

Requires a Cloudflare account login (`npx wrangler login`) or a scoped `CLOUDFLARE_API_TOKEN` with **Zone Read** + **Workers Scripts Write**:

```bash
# Dry-run package check (no credentials needed)
bun run cf:archive:dry-run

# Deploy Worker via arkku (uses stored `cloudflare` generic-secret)
CLOUDFLARE_ACCOUNT_ID=d62479febba61acc84ab3d0a3ee41601 \
  arkku session open -- arkku auth exec --env CLOUDFLARE_API_TOKEN=cloudflare -- \
  bun run --cwd .arkku/workspaces/lyra/main/packages/cloudflare deploy:archive

# Or directly with local wrangler auth / CLOUDFLARE_API_TOKEN in env
bun run cf:archive:deploy
```

Verify once deployed:

```bash
curl -I https://archive.ikurad.io/shows/joulu/sessions/1.json
```

Then point `PUBLIC_ARCHIVE_URL` in `.khz-k3s/shows/joulu.yaml` (and `.khz-k3s/radio.yaml`) to `https://archive.ikurad.io/...` while keeping `ARCHIVE_URL` pointed directly at Hetzner Object Storage for internal Radio reads.
