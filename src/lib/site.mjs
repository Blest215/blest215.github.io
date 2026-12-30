import fs from 'node:fs';
import path from 'node:path';

export const isMeasurementId = value => typeof value === 'string' && /^G-[A-Z0-9]+$/.test(value);

export function validateSite(site, base = process.cwd()) {
  const ga = site.analytics?.measurementId;
  if (ga && !isMeasurementId(ga)) throw new Error('Set a valid GA4 G- measurement ID, or leave it empty.');

  const { showProfileOnHome, ...resources } = site.resources;
  if (showProfileOnHome !== undefined && typeof showProfileOnHome !== 'boolean') {
    throw new Error('Use true or false for showProfileOnHome.');
  }
  for (const [key, resource] of Object.entries(resources)) {
    if (resource === '') continue;
    if (typeof resource !== 'string' || !resource.startsWith('/resources/') || resource.includes('..') || resource.includes('\\')) {
      throw new Error(`Use a /resources/ URL for ${key}.`);
    }
    const file = path.join(base, 'public', resource);
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`Resource not found: ${resource}`);
  }

  const keys = new Set([...Object.keys(site.copy.ko ?? {}), ...Object.keys(site.copy.en ?? {})]);
  for (const lang of ['ko', 'en']) {
    if (!site.copy[lang]?.footer) throw new Error(`Site copy is incomplete: ${lang}`);
    for (const key of keys) {
      if (!Object.hasOwn(site.copy[lang], key)) throw new Error(`Missing site copy: ${lang}.${key}`);
    }
  }
}
