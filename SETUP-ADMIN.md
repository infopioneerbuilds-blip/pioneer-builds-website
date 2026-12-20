# Admin section: setup

Stack: Supabase (database, login, photo storage) + the existing Vite site on Vercel.
Admin lives at **/admin**. Until Supabase is configured the public site keeps using the bundled catalogue (`src/data/products.js`).

## 1. Supabase (about 10 minutes)
1. Create a project at supabase.com (new project for Pioneer; do not reuse another business's).
2. **SQL Editor → New query**: paste `supabase/schema.sql` → Run. (Safe to re-run.)
3. **Authentication → Users → Add user** (email + password) for each staff member.
4. Give yourself admin (SQL Editor):
   ```sql
   update profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
   ```
   Use `role = 'editor'` for staff who should manage products but not see analytics.
5. **Project Settings → API**: copy the Project URL, the `anon` key and the `service_role` key.

## 2. Environment variables
Local: create `.env.local` (git-ignored; see `.env.example`):
```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
VITE_GTM_ID=GTM-XXXXXXX
```
Vercel: Project → Settings → Environment Variables, add the same variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GTM_ID`). Never put the `service_role` key in a `VITE_` variable or in Vercel; it is only for the one-off import.

## 3. Import the existing 208 products
```bash
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run migrate-catalog
```
Re-running updates rows instead of duplicating them. Photos stay at their current `/products/...` paths.

## 4. Google Analytics
Tracking uses the Google tag created by Analytics (Admin → Data streams → your stream → Configure tag settings → the `GTM-…` ID). Put that ID in `VITE_GTM_ID`. (A plain `G-…` ID in `VITE_GA_MEASUREMENT_ID` also works if you do not use the Google tag container.)
- Tracking only starts after a visitor accepts the cookie banner.
- Events sent: `product_view`, `add_to_cart`, `enquiry_whatsapp`, `enquiry_email`, `contact_click`, `search`. The first page view and page changes are reported automatically by Analytics.
- The admin dashboard shows catalogue stats, and (for admins) live Google Analytics numbers: visitors, sessions, page views, top pages, traffic sources and enquiry events.
- Live numbers need two Vercel variables (server only, never `VITE_`): `GA4_PROPERTY_ID` (568158318) and `GA4_SERVICE_ACCOUNT_JSON` (the full contents of the service-account key file). The service account must be a Viewer on the property. If the Analytics "Add user" form rejects it with "doesn't match a Google Account", add it through Google's Admin API Explorer (`properties.accessBindings.create`, parent `properties/<id>`, user = the service-account email, role `predefinedRoles/viewer`). Without these variables the dashboard simply shows buttons that open Google Analytics.

## 5. Run / deploy
```bash
npm run dev      # site at :5173, admin at :5173/admin/
npm run build    # also rebuilds static SEO pages + sitemap from the LIVE catalogue when VITE_SUPABASE_* are set
```
The public site reads the catalogue live from Supabase on every visit (so edits show immediately). The static SEO pages and sitemap are regenerated on each deploy; to refresh them after a big catalogue change, redeploy (a Vercel Deploy Hook can be wired to a button later).

## Roles
| | editor | admin |
|---|---|---|
| Categories, products, variations, photos | yes | yes |
| Analytics link on dashboard | hidden | shown |
| New staff accounts | no | via Supabase dashboard |

## Product pages
Every product has its own page at `/product/<slug>` (the slug is the "page address" field in the product form; products without one get it from their name). Photos, description, specifications, data sheet and variations come from the admin.
- A product you add or edit in the admin is live at its page within seconds (the page reads the live catalogue).
- The search-engine copy of each page (static HTML, sitemap entry, structured data) is written at build time, so it appears after the next Vercel deploy. The admin triggers that rebuild by itself after catalogue changes (batched, at most one every couple of minutes) once you create a Deploy Hook in Vercel (Settings → Git → Deploy Hooks, branch main) and save its URL as the server-only variable `VERCEL_DEPLOY_HOOK_URL`. The dashboard also has a "Refresh website pages now" button.
- Changing a product's slug changes its address; the old address stops working.

## Arabic site (/ar)

1. Run `supabase/arabic.sql` once in the Supabase SQL editor (adds the Arabic columns).
2. Fill the Arabic text for the existing catalogue: `node --env-file=.env.local scripts/seed-arabic.mjs` (only fills empty fields, safe to re-run).
3. In Vercel add `GEMINI_API_KEY` (and optionally `GEMINI_API_KEY_FALLBACK`) so the admin can translate new or edited products and categories automatically, then redeploy.
4. After changing `src/styles.css`, run `node scripts/gen-rtl.mjs` to refresh the right-to-left styles (`src/rtl.css`).
