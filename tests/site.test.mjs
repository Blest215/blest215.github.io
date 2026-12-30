import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readJSON } from '../src/lib/content.mjs';
import { isMeasurementId, validateSite } from '../src/lib/site.mjs';

test('Astro SVG optimization preserves styles selected by class and position', () => {
  const { optimize } = createRequire(import.meta.resolve('astro'))('svgo');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
    <style>g > .line:first-child { fill: red } .second { stroke: blue }</style>
    <g><path class="line" d="M1 1L9 9"/><path class="second" d="M9 1L1 9"/></g>
  </svg>`;
  const { data } = optimize(svg, { multipass: true });
  assert.match(data, /<path\b[^>]*fill[=:"]+\s*(?:red|#f00(?:000)?)/i);
  assert.match(data, /<path\b[^>]*stroke[=:"]+\s*(?:blue|#00f|#0000ff)/i);
});

test('home photo visibility is independent of image URL validation', () => {
  const site = readJSON('src/data/site.json');
  site.resources.showProfileOnHome = true;
  assert.doesNotThrow(() => validateSite(site));
  site.resources.profileImage = '';
  assert.doesNotThrow(() => validateSite(site));
  site.resources.showProfileOnHome = 'false';
  assert.throws(() => validateSite(site), /showProfileOnHome/);
  site.resources.showProfileOnHome = false;
  site.resources.profileImage = '/assets/image.jpg';
  assert.throws(() => validateSite(site), /profileImage/);
  site.resources.profileImage = '/resources/missing-file.jpg';
  assert.throws(() => validateSite(site), /Resource not found/);
});

test('analytics stays inactive without a measurement ID and rejects malformed IDs', () => {
  const site = readJSON('src/data/site.json');
  site.analytics = { measurementId: '' };
  assert.doesNotThrow(() => validateSite(site));
  assert.equal(isMeasurementId(''), false);
  assert.equal(isMeasurementId(undefined), false);
  assert.equal(isMeasurementId('G-0123456789'), true);
  site.analytics.measurementId = 'invalid';
  assert.throws(() => validateSite(site), /GA4/);
});

test('missing site copy is reported in either language', () => {
  for (const lang of ['ko', 'en']) {
    const site = readJSON('src/data/site.json');
    delete site.copy[lang].cvTitle;
    assert.throws(() => validateSite(site), new RegExp(lang + '\\.cvTitle'));
  }
});
