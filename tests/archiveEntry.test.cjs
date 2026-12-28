// @ts-check
'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ArchiveEntry } = require('../src/archives/archiveEntry');

const listing = [
    'Path = docs\\report = 1.txt',
    'Size = 42',
    'Modified = 2026-12-28T10:00:00Z',
    'Mode = -rw-r--r--',
    'Encrypted = -',
    '',
    'Path = docs/',
    'Size = 0',
    'Attributes = D',
    '',
    'Path = link',
    'Size = 0',
    'Mode = lrwxrwxrwx',
    'Symbolic Link = docs/report = 1.txt',
    '',
    'Path = secret.txt',
    'Size = 12',
    'Encrypted = +',
    '',
];

for (const newline of ['\n', '\r\n']) {
    test(`Parses archive listing with ${JSON.stringify(newline)} line endings`, () => {
        const entries = ArchiveEntry.parse(listing.join(newline));
        assert.deepEqual(entries, [
            {
                path: 'docs/report = 1.txt', isDir: false, isLink: false, linkTarget: null,
                encrypted: false, size: 42, mtime: Date.UTC(2026, 11, 28, 10), mode: 0o644,
            },
            {
                path: 'docs', isDir: true, isLink: false, linkTarget: null,
                encrypted: false, size: 0, mtime: null, mode: null,
            },
            {
                path: 'link', isDir: false, isLink: true, linkTarget: 'docs/report = 1.txt',
                encrypted: false, size: 0, mtime: null, mode: 0o777,
            },
            {
                path: 'secret.txt', isDir: false, isLink: false, linkTarget: null,
                encrypted: true, size: 12, mtime: null, mode: null,
            },
        ]);
    });
}

test('Normalizes ordinary archive-relative paths without dropping names', () => {
    assert.equal(ArchiveEntry.safePath('folder\\another\\отчёт.txt'), 'folder/another/отчёт.txt');
    assert.equal(ArchiveEntry.safePath('folder/'), 'folder');
    assert.equal(ArchiveEntry.safePath('folder/.hidden'), 'folder/.hidden');
    assert.deepEqual(ArchiveEntry.parse(''), []);
});

const unsafePaths = [
    '', '.', '..', '../out', 'folder/../out', 'folder/./file', 'folder//file', '/absolute',
    'C:\\absolute', 'C:relative', '\\\\server\\share', 'a\0b', 'a\nb', 'a\x1fb', 'a\x7fb',
];

for (const input of unsafePaths) {
    test(`Rejects unsafe archive path ${JSON.stringify(input)}`, () => {
        assert.throws(() => ArchiveEntry.safePath(input), /Unsafe archive path/);
    });
}

/** @type {Array<[string, RegExp]>} */
const malformedEntries = [
    ['Path = ../escape\nSize = 1', /Unsafe archive path/],
    ['Path = file\nSize = 1\nSize = 2', /Ambiguous archive metadata/],
    ['Path = file\nextra line\nSize = 1', /Unsupported multiline archive metadata/],
    ['Path = file\nSize = -1', /Invalid archive entry size/],
    ['Path = file\nSize = 1.5', /Invalid archive entry size/],
    ['Path = file\nSize = 9007199254740992', /Invalid archive entry size/],
    ['Path = file\nSize = Infinity', /Invalid archive entry size/],
    ['Path = file', /Invalid archive entry size/],
];

for (const [entry, error] of malformedEntries) {
    test(`Rejects the whole listing containing ${JSON.stringify(entry)}`, () => {
        assert.throws(() => ArchiveEntry.parse(`Path = valid.txt\nSize = 1\n\n${entry}`), error);
    });
}
