// @ts-check
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const manifest = require('../package.json');

const root = path.join(__dirname, '..');
const languages = manifest.contributes.configuration.properties['fileManager.language'].enum
    .filter((language) => language !== 'auto');

/**
 * @param {string} file
 * @returns {Record<string, string>}
 */
function readDictionary(file) {
    const dictionary = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(dictionary && typeof dictionary === 'object' && !Array.isArray(dictionary), file);

    for (const [key, value] of Object.entries(dictionary)) {
        assert.equal(typeof value, 'string', `${file}: ${key}`);
    }

    return dictionary;
}

/** @param {string} text */
function placeholders(text) {
    return [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
}

const english = readDictionary(path.join(root, 'i18n', 'en.json'));
const englishManifest = readDictionary(path.join(root, 'package.nls.json'));

for (const language of languages) {
    test(`${language}: UI and manifest dictionaries preserve keys and placeholders`, () => {
        const dictionary = readDictionary(path.join(root, 'i18n', `${language}.json`));
        const manifestFile = language === 'en' ? 'package.nls.json' : `package.nls.${language}.json`;
        const localizedManifest = readDictionary(path.join(root, manifestFile));

        for (const [actual, reference] of [[dictionary, english], [localizedManifest, englishManifest]]) {
            assert.deepEqual(Object.keys(actual).sort(), Object.keys(reference).sort());

            for (const [key, text] of Object.entries(reference)) {
                assert.deepEqual(placeholders(actual[key]), placeholders(text), `${language}: ${key}`);
            }
        }
    });
}
