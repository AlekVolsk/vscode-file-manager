// @ts-check
'use strict';

const { Common } = require('../common');

/**
 * @typedef {object} SevenZipEntry
 * @property {string} path
 * @property {boolean} isDir
 * @property {boolean} isLink
 * @property {string | null} linkTarget
 * @property {boolean} encrypted
 * @property {number} size
 * @property {number | null} mtime
 * @property {number | null} mode
 */

class ArchiveEntry {
    /**
     * @param {string} text
     * @returns {SevenZipEntry[]}
     */
    static parse(text) {
        return text.replace(/[\r\n]+$/, '').split(/\r?\n\r?\n/).filter(Boolean).map((block) => {
            /** @type {Record<string, string>} */
            const fields = {};

            for (const line of block.split(/\r?\n/)) {
                const separator = line.indexOf(' = ');

                if (separator < 0) {
                    throw new Error('Unsupported multiline archive metadata');
                }

                const key = line.slice(0, separator);

                if (Object.hasOwn(fields, key)) {
                    throw new Error('Ambiguous archive metadata');
                }

                fields[key] = line.slice(separator + 3);
            }

            const name = ArchiveEntry.safePath(fields.Path ?? '');
            const size = Number(fields.Size);

            if (!Number.isSafeInteger(size) || size < 0) {
                throw new Error(`Invalid archive entry size: ${name}`);
            }

            const attributes = fields.Mode || fields.Attributes || '';
            const modeText = /[bcdlps-][rwxStTs-]{9}/.exec(attributes)?.[0];
            return {
                path: name,
                isDir: fields.Folder === '+' || /^D(?:\s|$)/.test(attributes) || modeText?.[0] === 'd',
                isLink: Boolean(fields['Symbolic Link'] || fields['Hard Link']) || modeText?.[0] === 'l',
                linkTarget: fields['Symbolic Link'] || fields['Hard Link'] || null,
                encrypted: fields.Encrypted === '+',
                size,
                mtime: Number.isFinite(Date.parse(fields.Modified)) ? Date.parse(fields.Modified) : null,
                mode: modeText ? ArchiveEntry.#mode(modeText) : null,
            };
        });
    }

    /** @param {string} value */
    static safePath(value) {
        const normalized = value.replace(/\\/g, '/').replace(/\/$/, '');

        if (!normalized || Common.hasC0Control(normalized) || normalized.includes('\x7f')
            || normalized.startsWith('/') || /^[a-z]:/i.test(normalized)
            || normalized.split('/').some((part) => !part || part === '.' || part === '..')) {
            throw new Error(`Unsafe archive path: ${JSON.stringify(value)}`);
        }

        return normalized;
    }

    /** @param {string} value */
    static #mode(value) {
        let mode = 0;

        for (let index = 1; index <= 9; index++) {
            if (value[index] !== '-' && value[index] !== 'S' && value[index] !== 'T') {
                mode |= 1 << (9 - index);
            }
        }

        return mode;
    }
}

module.exports.ArchiveEntry = ArchiveEntry;
