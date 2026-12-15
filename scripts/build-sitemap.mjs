// Rebuilds sitemap.xml from the public pages. Run before each deploy: npm run sitemap
// A page is listed if it has a canonical tag and no noindex. lastmod is the date of its
// last commit, or today if it has uncommitted edits.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', ['-c', 'core.fileMode=false', ...args], { encoding: 'utf8' }).trim();
const today = new Date().toLocaleDateString('en-CA');

const priority = (path) => {
  if (path === '/') return ['weekly', '1.0'];
  if (path === '/services' || path === '/projects' || path === '/contact') return ['monthly', '0.9'];
  if (path.startsWith('/services/')) return ['monthly', '0.8'];
  return ['monthly', '0.7'];
};

const pages = git('ls-files', '*.html').split('\n').flatMap((file) => {
  const html = readFileSync(file, 'utf8');
  const loc = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!loc || /<meta name="robots"[^>]*noindex/i.test(html)) return [];
  const edited = git('diff', 'HEAD', '--name-only', '--', file) !== '';
  return [{ loc, path: new URL(loc).pathname, lastmod: edited ? today : git('log', '-1', '--format=%cs', '--', file) }];
});

const depth = (p) => (p.path === '/' ? 0 : p.path.split('/').length - 1);
pages.sort((a, b) => depth(a) - depth(b) || a.path.localeCompare(b.path));

const urls = pages.map(({ loc, path, lastmod }) => {
  const [changefreq, prio] = priority(path);
  return `  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${prio}</priority>
  </url>`;
});

writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`);
console.log(`sitemap.xml: ${pages.length} pages`);
