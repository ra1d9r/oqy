/**
 * Runs after `expo export`: lists the files the app needs offline and writes
 * dist/sw.js from pwa/sw.template.js. No dependencies.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Files of the export, split for the service worker. Left out: service pages
 * of expo-router (+not-found, _sitemap, copies inside route groups such as
 * "(tabs)") and its debug images; those load from the network if ever needed.
 * @param {string} distDir
 */
export function collectFiles(distDir) {
  const files = readdirSync(distDir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(distDir, join(e.parentPath, e.name)).replaceAll('\\', '/'))
    .sort();

  /** @type {string[]} */
  const hashed = [];
  /** @type {{ url: string, file: string }[]} */
  const pages = [];
  for (const file of files) {
    if (/^_expo\/static\/.+\.(js|css)$/.test(file) || /^assets\/.+\.(ttf|otf|woff2?)$/.test(file)) {
      hashed.push(encodeURI(`/${file}`));
    } else if (/^[^+_(][^(]*\.html$/.test(file)) {
      pages.push({ url: file === 'index.html' ? '/' : `/${file.replace(/(\/index)?\.html$/, '')}`, file });
    } else if (file === 'manifest.webmanifest' || /^icons\/.+\.png$/.test(file)) {
      pages.push({ url: `/${file}`, file });
    }
  }
  return { pages, hashed };
}

/**
 * @param {string} distDir
 * @param {string} template
 */
export function renderServiceWorker(distDir, template) {
  const { pages, hashed } = collectFiles(distDir);
  const urls = pages.map((p) => p.url);
  if (!urls.includes('/') || hashed.length === 0) throw new Error(`No web export in ${distDir}`);
  const hash = createHash('sha256').update(template).update(JSON.stringify([urls, hashed]));
  for (const p of pages) {
    const content = readFileSync(join(distDir, p.file));
    // A page without a bundle is a blank screen: stop the build before it is deployed.
    if (p.file.endsWith('.html') && !content.includes('/_expo/static/js/')) throw new Error(`${p.file} loads no bundle`);
    hash.update(content);
  }
  return template
    .replace('__VERSION__', hash.digest('hex').slice(0, 12))
    .replace('__PAGES__', JSON.stringify(urls))
    .replace('__HASHED__', JSON.stringify(hashed));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dist = join(root, 'dist');
  writeFileSync(join(dist, 'sw.js'), renderServiceWorker(dist, readFileSync(join(root, 'pwa', 'sw.template.js'), 'utf8')));
  const { pages, hashed } = collectFiles(dist);
  console.log(`Service worker: ${pages.length} pages and ${hashed.length} hashed files work offline`);
}
