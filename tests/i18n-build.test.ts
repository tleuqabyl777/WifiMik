import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { SUPPORTED_LANGUAGES } from '../src/i18n/index.js';
import { en } from '../src/i18n/locales/en.js';
import { es } from '../src/i18n/locales/es.js';
import { kk } from '../src/i18n/locales/kk.js';
import { ru } from '../src/i18n/locales/ru.js';
import { tr } from '../src/i18n/locales/tr.js';

const LOCALES: Record<string, Record<string, string>> = { ru, en, kk, tr, es };

describe('i18n Dictionaries & Production Build Code-Splitting', () => {
  it('SUPPORTED_LANGUAGES includes all 5 required languages (ru, kk, en, tr, es)', () => {
    const codes = SUPPORTED_LANGUAGES.map((l) => l.code).sort();
    assert.deepEqual(codes, ['en', 'es', 'kk', 'ru', 'tr']);
  });

  it('All 5 locale dictionaries have identical key sets matching ru', () => {
    const ruKeys = Object.keys(ru).sort();
    assert.ok(ruKeys.length >= 100, `Expected at least 100 i18n keys, got ${ruKeys.length}`);

    for (const [code, dict] of Object.entries(LOCALES)) {
      const keys = Object.keys(dict).sort();
      const missing = ruKeys.filter((k) => !(k in dict));
      const extra = keys.filter((k) => !(k in ru));
      assert.deepEqual(missing, [], `Locale "${code}" is missing keys: ${missing.join(', ')}`);
      assert.deepEqual(extra, [], `Locale "${code}" has extra keys: ${extra.join(', ')}`);
    }
  });

  it('Zero empty or whitespace-only values across all 5 locale dictionaries', () => {
    for (const [code, dict] of Object.entries(LOCALES)) {
      for (const [key, value] of Object.entries(dict)) {
        assert.equal(typeof value, 'string', `Locale "${code}" key "${key}" must be a string`);
        assert.ok(
          value.trim().length > 0,
          `Locale "${code}" key "${key}" must not be empty`
        );
      }
    }
  });

  it('Interpolation placeholders ({{var}}) match across all 5 locales', () => {
    const extractVars = (str: string) =>
      [...str.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

    for (const [key, ruVal] of Object.entries(ru)) {
      const expectedVars = extractVars(ruVal);
      if (expectedVars.length === 0) continue;
      for (const [code, dict] of Object.entries(LOCALES)) {
        const actualVars = extractVars(dict[key]);
        assert.deepEqual(
          actualVars,
          expectedVars,
          `Locale "${code}" key "${key}" has mismatched placeholders`
        );
      }
    }
  });

  it('npm run build succeeds and produces separate lazy chunks for en, kk, tr, es', () => {
    const rootDir = process.cwd();
    execSync('npm run build', { cwd: rootDir, stdio: 'pipe' });

    const distIndex = path.join(rootDir, 'dist', 'index.html');
    assert.ok(fs.existsSync(distIndex), 'dist/index.html should exist');

    const assetsDir = path.join(rootDir, 'dist', 'assets');
    assert.ok(fs.existsSync(assetsDir), 'dist/assets directory should exist');

    const files = fs.readdirSync(assetsDir);
    const jsFiles = files.filter((f) => f.endsWith('.js'));
    assert.ok(jsFiles.some((f) => f.startsWith('index-')), 'Main index JS bundle should exist');

    // Verify lazy-loaded chunks exist for every non-ru locale
    for (const lazyLocale of ['en', 'kk', 'tr', 'es']) {
      const chunk = jsFiles.find((f) => f.startsWith(`${lazyLocale}-`));
      assert.ok(
        chunk,
        `Expected separate lazy chunk for locale "${lazyLocale}" in dist/assets/ (found: ${jsFiles.join(', ')})`
      );
    }

    // Verify ru is bundled in main chunk (not a separate lazy chunk)
    const ruSeparateChunk = jsFiles.find((f) => f.startsWith('ru-'));
    assert.equal(ruSeparateChunk, undefined, 'Default locale "ru" should be bundled synchronously');
  });
});
