/**
 * Build-time sitemap generator.
 *
 * Pulls the live active course list from the public API and writes
 * `public/sitemap.xml`. If the API is unreachable (offline build, first deploy,
 * API maintenance) it falls back to the four canonical offerings so the build
 * always produces a valid sitemap.
 *
 * Runs automatically via the `prebuild` npm script. Can also be run manually:
 *   npm run sitemap
 *   SITE_URL=https://example.com API_URL=https://api.example.com/api npm run sitemap
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const SITE_URL = (process.env.SITE_URL || 'https://globalnagasinstitute.com').replace(/\/+$/, '');
const API_URL = (process.env.API_URL || 'https://api.globalnagasinstitute.com/api').replace(/\/+$/, '');

const FALLBACK_SLUGS = [
  'ancient-tamil-art-heritage-workshop',
  'sacred-metal-casting-jewellery-workshop',
  '60-day-heritage-creator-journey',
  '30-day-classical-iconography-sculptural-forms',
];

const STATIC_PAGES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/register', changefreq: 'monthly', priority: '0.8' },
];

const escapeXml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

async function loadCourseSlugs() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`${API_URL}/courses`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const payload = await response.json();
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    const slugs = rows
      .filter((c) => c && c.is_active !== 0 && c.is_active !== false)
      .map((c) => String(c.slug || c.id || '').trim())
      .filter(Boolean);

    if (slugs.length === 0) throw new Error('No active courses returned');
    return [...new Set(slugs)];
  } catch (err) {
    console.warn(`[sitemap] Live courses unavailable (${err.message}); using canonical fallback.`);
    return FALLBACK_SLUGS;
  } finally {
    clearTimeout(timer);
  }
}

function buildSitemap(slugs) {
  const today = new Date().toISOString().slice(0, 10);

  const entries = [
    ...STATIC_PAGES.map(
      (page) => `  <url>
    <loc>${escapeXml(SITE_URL + page.path)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`
    ),
    ...slugs.map(
      (slug) => `  <url>
    <loc>${escapeXml(`${SITE_URL}/courses/${encodeURIComponent(slug)}`)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>`
    ),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>
`;
}

async function main() {
  const slugs = await loadCourseSlugs();
  const xml = buildSitemap(slugs);

  await fs.mkdir(PUBLIC_DIR, { recursive: true });
  await fs.writeFile(path.join(PUBLIC_DIR, 'sitemap.xml'), xml, 'utf8');

  console.log(`[sitemap] Wrote ${slugs.length + STATIC_PAGES.length} URLs for ${SITE_URL}`);
}

main().catch((err) => {
  // Never break a deploy because of the sitemap.
  console.warn('[sitemap] Generation skipped:', err.message);
});
