import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import matter from 'gray-matter';
import { href } from './routes.mjs';

// Astro bundles this module before prerendering; the source checkout is the cwd.
export const root = process.cwd();
export const readJSON = (file, base = root) => JSON.parse(fs.readFileSync(path.join(base, file), 'utf8'));
// Review approval must survive Windows CRLF ↔ Linux LF checkout conversion.
export const hash = (value) => createHash('sha256').update(String(value).replace(/\r\n?/g, '\n')).digest('hex');

export function postPaths(slug, base = root) {
  if (!/^\d{4}-\d{2}-\d{2}-[a-zA-Z0-9_-]+$/.test(slug || '')) throw new Error('Use a filename such as 2026-11-04-research-note (without .md).');
  const date = slug.slice(0, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid post date: ${slug}`);
  }
  return {
    source: path.join(base, 'content/ko/posts', `${slug}.md`),
    translation: path.join(base, 'content/en/posts', `${slug}.md`),
    draft: path.join(base, '.review', slug, 'translation.md'),
    request: path.join(base, '.review', slug, 'request.json'),
    prompt: path.join(base, '.review', slug, 'prompt.md'),
    reviews: path.join(base, 'content/reviews.json'),
  };
}

const isPublished = status => status === 'approved' || status === 'legacy';

export function translationStatus(source, translation, review) {
  if (!translation || !isPublished(review?.status)) return 'pending';
  if (hash(source) !== review.sourceHash || hash(translation) !== review.translationHash) return 'stale';
  return review.status;
}

function parsePost(slug, lang, text, status) {
  const { data, content } = matter(text);
  if (typeof data.title !== 'string' || !data.title.trim()) throw new Error(`Missing title: ${lang}/posts/${slug}.md`);
  const length = content.replace(/```[\s\S]*?```/g, '').length;
  return {
    slug, status, content,
    date: slug.slice(0, 10),
    title: data.title,
    subtitle: data.subtitle || '',
    category: data.categories || '',
    tags: Array.isArray(data.tags) ? data.tags : (data.tags || '').split(/\s+/).filter(Boolean),
    minutes: Math.max(1, Math.ceil(length / (lang === 'ko' ? 600 : 1000))),
    url: href(lang, `posts/${slug}`),
  };
}

export function loadPosts(base = root) {
  const reviews = readJSON('content/reviews.json', base);
  const posts = { ko: [], en: [] };
  for (const filename of fs.readdirSync(path.join(base, 'content/ko/posts'))) {
    if (!filename.endsWith('.md')) continue;
    const slug = filename.slice(0, -3);
    const paths = postPaths(slug, base);
    const source = fs.readFileSync(paths.source, 'utf8');
    const translation = fs.existsSync(paths.translation) ? fs.readFileSync(paths.translation, 'utf8') : null;
    const status = translationStatus(source, translation, reviews[slug]);
    posts.ko.push(parsePost(slug, 'ko', source, status));
    if (isPublished(status)) posts.en.push(parsePost(slug, 'en', translation, status));
  }
  for (const list of Object.values(posts)) list.sort((a, b) => b.date.localeCompare(a.date));
  return posts;
}
