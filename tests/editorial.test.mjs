import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prepare, approve, translate, postPaths } from '../scripts/content.mjs';
import { hash, translationStatus, loadPosts } from '../src/lib/content.mjs';
import { markdown } from '../src/lib/markdown.mjs';
import { sitePaths } from '../src/lib/routes.mjs';

const slug = '2026-11-04-research-note';
const source = '---\ntitle: 연구 노트\ncategories: Research\n---\n한국어 원문입니다.\n\n```python\nprint("hello")\n```\n';
const english = '---\ntitle: Research note\ncategories: Research\n---\nThis is the English translation.\n\n```python\nprint("hello")\n```\n';
function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'blest-editorial-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const paths = postPaths(slug, base);
  fs.mkdirSync(path.dirname(paths.source), { recursive: true });
  fs.writeFileSync(paths.source, source);
  return { base, paths };
}

test('pending drafts cannot publish; only reviewed content has a valid published hash', t => {
  const { base, paths } = fixture(t);
  prepare(slug, base);
  assert.equal(translationStatus(source, null, null), 'pending');
  assert.throws(() => approve(slug, 'Author', base), /original Korean/);
  fs.writeFileSync(paths.draft, english);
  assert.throws(() => approve(slug, '', base), /human reviewer/);
  const review = approve(slug, 'Author', base);
  assert.equal(fs.readFileSync(paths.translation, 'utf8'), english);
  assert.equal(translationStatus(source, english, review), 'approved');
  assert.equal(translationStatus(source + '\nEdited.', english, review), 'stale');
  assert.equal(translationStatus(source, english + '\nEdited.', review), 'stale');
});

test('source edits and changed code block prevent approval', t => {
  const { base, paths } = fixture(t);
  prepare(slug, base);
  fs.writeFileSync(paths.draft, english.replace('print("hello")', 'print("changed")'));
  assert.throws(() => approve(slug, 'Author', base), /code blocks changed/);
  fs.writeFileSync(paths.draft, english);
  fs.writeFileSync(paths.source, source + '\nUpdated Korean source.');
  assert.throws(() => approve(slug, 'Author', base), /Korean source changed/);
});

test('preparation refuses to overwrite drafts and rejects path traversal', t => {
  const { base } = fixture(t);
  prepare(slug, base);
  assert.throws(() => prepare(slug, base), /already exists/);
  assert.throws(() => postPaths('../../escape', base), /filename/);
});

test('archived translations are distinct from human approvals and expire on source changes', () => {
  const review = { status: 'legacy', sourceHash: hash(source), translationHash: hash(english) };
  assert.equal(translationStatus(source, english, review), 'legacy');
  assert.equal(translationStatus(source + 'edit', english, review), 'stale');
  assert.equal(translationStatus(source, english, { ...review, status: 'pending' }), 'pending');
});

test('review hashes survive Windows to GitHub Linux newline conversion', () => {
  assert.equal(hash(source), hash(source.replace(/\n/g, '\r\n')));
});

test('API translation creates only a draft, and never publishes or approves', async t => {
  const { base, paths } = fixture(t);
  let request;
  await translate(slug, { base, apiKey: 'test-key', model: 'test-model', fetcher: async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    request = JSON.parse(options.body);
    return { ok: true, json: async () => ({ status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: english }] }] }) };
  } });
  assert.equal(request.store, false);
  assert.equal(request.input, source);
  assert.equal(fs.readFileSync(paths.draft, 'utf8'), english);
  assert.equal(fs.existsSync(paths.translation), false);
  assert.equal(fs.existsSync(paths.reviews), false);
});

test('API failures leave a prepared draft intact', async t => {
  const { base, paths } = fixture(t);
  await assert.rejects(translate(slug, { base, apiKey: 'test', model: 'test', fetcher: async () => ({ ok: false, status: 429 }) }), /HTTP 429/);
  assert.equal(fs.readFileSync(paths.draft, 'utf8'), source);
  assert.equal(fs.existsSync(paths.translation), false);
});

test('archived images with spaces render as images without changing source files', () => {
  const source = '![Discovery plan](/assets/images/ICWE 2017/Requirement Processing.png)';
  assert.match(markdown(source), /<img src="\/resources\/images\/ICWE%202017\/Requirement%20Processing.png"/);
  assert.match(markdown('```markdown\n' + source + '\n```'), /\/assets\/images\/ICWE 2017\/Requirement Processing.png/);
  assert.match(markdown('![Experiment](/resources/images/my-post/experiment.jpg)'), /<img src="\/resources\/images\/my-post\/experiment.jpg"/);
});

test('Kramdown emphasis next to Korean particles renders without modifying fenced code', () => {
  assert.match(markdown('**서비스(service)**이다.'), /<strong>서비스\(service\)<\/strong>이다/);
  assert.match(markdown('```text\n**서비스(service)**이다.\n```'), /<code[^>]*>\*\*서비스\(service\)\*\*이다/);
});

test('posting dates must be real calendar dates', () => {
  assert.throws(() => postPaths('2026-02-29-example'), /Invalid post date/);
  assert.doesNotThrow(() => postPaths('2024-02-29-example'));
});

test('only published translations appear in routes, lists and language switches', t => {
  const { base, paths } = fixture(t);
  const reviews = {};
  fs.mkdirSync(path.dirname(paths.translation), { recursive: true });
  for (const [name, status] of [['legacy', 'legacy'], ['reviewed', 'approved'], ['outdated', 'stale'], ['draft', 'pending']]) {
    const key = slug + '-' + name;
    const files = postPaths(key, base);
    fs.writeFileSync(files.source, source);
    fs.writeFileSync(files.translation, status === 'stale' ? 'unreviewed changes' : english);
    reviews[key] = { status: status === 'stale' ? 'legacy' : status, sourceHash: hash(source), translationHash: hash(english) };
  }
  fs.writeFileSync(paths.reviews, JSON.stringify(reviews));
  const posts = loadPosts(base);
  assert.equal(posts.ko.length, 5);
  assert.equal(posts.ko.find(post => post.slug.endsWith('-outdated')).status, 'stale');
  assert.deepEqual(posts.en.map(post => post.status).sort(), ['approved', 'legacy']);
  const pages = sitePaths(posts);
  const routes = new Map(pages.map(({ params, props }) => [params.route, props]));
  assert.equal(routes.size, pages.length);
  assert.equal(routes.get(undefined).alternate, '/en/');
  assert.equal(routes.get('en').alternate, '/');
  assert.equal(routes.get('en/posts').posts.length, 2);
  assert.equal(routes.get('posts').posts.length, 5);
  assert.ok(routes.get('posts').posts.every(post => !('content' in post)));
  for (const post of posts.ko) {
    const route = 'posts/' + post.slug;
    if (['legacy', 'approved'].includes(post.status)) {
      assert.equal(routes.get(route).alternate, '/en/' + route + '/');
      assert.equal(routes.get('en/' + route).alternate, '/' + route + '/');
    } else {
      assert.equal(routes.get(route).alternate, null);
      assert.ok(!routes.has('en/' + route));
    }
  }
});

test('manual draft edits survive an in-flight translation request', async t => {
  const { base, paths } = fixture(t);
  const edits = source + 'Manual notes';
  await assert.rejects(translate(slug, {
    base, apiKey: 'test', model: 'test',
    fetcher: async () => {
      fs.writeFileSync(paths.draft, edits);
      return { ok: true, json: async () => ({ status: 'completed', output: [
        { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: english }] },
      ] }) };
    },
  }), /draft changed/);
  assert.equal(fs.readFileSync(paths.draft, 'utf8'), edits);
});
