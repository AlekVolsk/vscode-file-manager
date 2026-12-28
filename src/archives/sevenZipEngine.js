// @ts-check
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { SevenZipProcess } = require('./sevenZipProcess');
const { ArchiveEntry } = require('./archiveEntry');
const { ArchiveCatalog: LegacyCatalog } = require('../archiveCatalog');

class SevenZipEngine {
    static #busy = new Set();
    /** @type {Map<string, 'zip' | '7z' | 'tar' | 'tgz' | 'rar'>} */
    static #detected = new Map();

    /** @param {string} file */
    static isExplicit(file) {
        return SevenZipEngine.#detected.has(path.resolve(file));
    }

    /** @param {string} file */
    static forget(file) {
        SevenZipEngine.#detected.delete(path.resolve(file));
    }

    /** @param {string} file */
    async detect(file) {
        const output = await this.#process.run(['l', '-slt', '--', file]);
        const type = /^Type = (.+)$/m.exec(output)?.[1].trim().toLowerCase();
        const format = type === 'gzip' ? 'tgz' : type;

        if (format !== 'zip' && format !== '7z' && format !== 'tar' && format !== 'tgz' && format !== 'rar') {
            throw new Error(`Unsupported archive container: ${type ?? 'unknown'}`);
        }

        SevenZipEngine.#detected.set(path.resolve(file), format);
        return format;
    }
    #process;

    /** @param {SevenZipProcess} [processRunner] */
    constructor(processRunner = new SevenZipProcess()) {
        this.#process = processRunner;
    }

    /**
     * @param {string} file
     * @returns {'zip' | '7z' | 'tar' | 'tgz' | 'rar' | null}
     */
    static formatOf(file) {
        const detected = SevenZipEngine.#detected.get(path.resolve(file));

        if (detected) {
            return detected;
        }

        if (/\.(tar\.gz|tgz)$/i.test(file)) {
            return 'tgz';
        }

        const extension = path.extname(file).slice(1).toLowerCase();
        return extension === 'zip' || extension === '7z' || extension === 'tar' || extension === 'rar'
            ? extension : null;
    }

    /**
     * @param {string} file
     * @param {Parameters<SevenZipProcess['run']>[1]} [options]
     */
    async list(file, options) {
        return this.#withTar(file, options, async (archive) => {
            const entries = ArchiveEntry.parse(await this.#process.run(['l', '-slt', '-ba', '--', archive], options));

            if (SevenZipEngine.formatOf(file) === 'zip') {
                /** @type {string[]} */
                const decoded = [];
                await LegacyCatalog.forEachZipEntry(file, async (_entry, name) => {
                    decoded.push(ArchiveEntry.safePath(name));
                });

                if (decoded.length !== entries.length || decoded.some((name, index) => name !== entries[index].path)) {
                    throw new Error('7-Zip cannot preserve the filename encoding of this ZIP archive');
                }
            }

            const names = new Set();

            for (const entry of entries) {
                if (names.has(entry.path)) {
                    throw new Error(`Duplicate archive entry: ${entry.path}`);
                }

                names.add(entry.path);
            }

            return entries;
        });
    }

    /**
     * @param {string} file
     * @param {Parameters<SevenZipProcess['run']>[1]} [options]
     */
    async test(file, options) {
        await this.#process.run(['t', '--', file], { ...options, phase: 'testing' });

        if (SevenZipEngine.formatOf(file) === 'tgz') {
            await this.#withTar(file, options, (archive) => this.#process.run(['t', '--', archive], options));
        }
    }

    /**
     * @param {string} file
     * @param {string} destination
     * @param {string[]} names
     * @param {Parameters<SevenZipProcess['run']>[1]} [options]
     */
    async extract(file, destination, names, options) {
        const entries = await this.list(file, options);

        for (const entry of entries) {
            if (entry.isLink || entry.encrypted) {
                throw new Error(`Unsupported encrypted or linked archive entry: ${entry.path}`);
            }
        }

        for (const name of names) {
            ArchiveEntry.safePath(name);
        }

        await this.#withTar(file, options, (archive) => this.#process.run(
            ['x', '-spf2', '-spd', `-o${destination}`, '--', archive, ...names],
            { ...options, phase: 'unpacking' },
        ));
    }

    /**
     * @param {string} file
     * @param {string} source
     * @param {string[]} names
     * @param {'zip' | '7z' | 'tar' | 'tgz'} format
     * @param {Parameters<SevenZipProcess['run']>[1]} [options]
     */
    async create(file, source, names, format, options) {
        for (const name of names) {
            ArchiveEntry.safePath(name);
        }

        await this.#lock(file, async () => {
            if (await fs.promises.lstat(file).then(() => true, () => false)) {
                throw new Error(`Archive already exists: ${file}`);
            }

            try {
                if (format === 'tgz') {
                    const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fm-7z-pack-'));
                    try {
                        const tar = path.join(temporary, 'content.tar');
                        await this.#process.run(['a', '-ttar', '-spf2', '-spd', '--', tar, ...names],
                            { ...options, cwd: source, phase: 'packing' });
                        await this.#process.run(['a', '-tgzip', '--', file, 'content.tar'],
                            { ...options, cwd: temporary, phase: 'packing' });
                    } finally {
                        await fs.promises.rm(temporary, { recursive: true, force: true });
                    }
                } else {
                    await this.#process.run(['a', `-t${format}`, '-spf2', '-spd', '--', file, ...names],
                        { ...options, cwd: source, phase: 'packing' });
                }

                await this.test(file, { ...options, phase: 'verifying' });
            } catch (error) {
                await fs.promises.unlink(file).catch(() => undefined);
                throw error;
            }
        });
    }

    /**
     * @param {string} file
     * @param {'add' | 'delete'} operation
     * @param {string[]} names
     * @param {string} source
     * @param {Parameters<SevenZipProcess['run']>[1]} [options]
     */
    async update(file, operation, names, source, options) {
        const format = SevenZipEngine.formatOf(file);

        if (format !== 'zip' && format !== '7z' && format !== 'tar') {
            throw new Error(`Operation ${operation} is not supported for ${format ?? 'unknown'} archives`);
        }

        for (const name of names) {
            ArchiveEntry.safePath(name);
        }

        if (names.length === 0) {
            throw new Error('No archive entries selected');
        }

        await this.#lock(file, async () => {
            const entries = await this.list(file, options);

            if (entries.some((entry) => entry.encrypted)) {
                throw new Error('Updating encrypted archives is not supported');
            }

            const archiveStats = await fs.promises.stat(file);
            const volume = await fs.promises.statfs(path.dirname(file));

            if (volume.bavail * volume.bsize < archiveStats.size) {
                throw new Error(`Insufficient disk space: at least ${archiveStats.size} bytes required`);
            }

            const work = await fs.promises.mkdtemp(path.join(path.dirname(file), '.fm-7z-'));
            try {
                await this.#process.run([
                    operation === 'add' ? 'a' : 'd', `-t${format}`, '-spf2', '-spd', `-w${work}`, '--', file, ...names,
                ], { ...options, cwd: source, phase: operation === 'add' ? 'packing' : 'deleting' });
                await this.test(file, { ...options, phase: 'verifying' });
            } finally {
                await fs.promises.rm(work, { recursive: true, force: true });
            }
        });
    }

    /**
     * @template T
     * @param {string} file
     * @param {() => Promise<T>} action
     * @returns {Promise<T>}
     */
    async #lock(file, action) {
        const key = process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);

        if (SevenZipEngine.#busy.has(key)) {
            throw new Error(`Archive is busy: ${file}`);
        }

        SevenZipEngine.#busy.add(key);
        try {
            return await action();
        } finally {
            SevenZipEngine.#busy.delete(key);
        }
    }

    /**
     * @template T
     * @param {string} file
     * @param {Parameters<SevenZipProcess['run']>[1]} options
     * @param {(archive: string) => Promise<T>} action
     * @returns {Promise<T>}
     */
    async #withTar(file, options, action) {
        if (SevenZipEngine.formatOf(file) !== 'tgz') {
            return action(file);
        }

        const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fm-7z-tar-'));
        try {
            const streams = ArchiveEntry.parse(await this.#process.run(['l', '-slt', '-ba', '--', file], options));

            if (streams.length !== 1 || streams[0].isDir || streams[0].isLink) {
                throw new Error('Expected one regular TAR stream inside GZIP');
            }

            await this.#process.run(['x', `-o${temporary}`, '--', file], options);
            const files = await fs.promises.readdir(temporary);

            if (files.length !== 1 || !(await fs.promises.lstat(path.join(temporary, files[0]))).isFile()) {
                throw new Error('Expected one TAR stream inside GZIP');
            }

            return await action(path.join(temporary, files[0]));
        } finally {
            await fs.promises.rm(temporary, { recursive: true, force: true });
        }
    }
}

module.exports.SevenZipEngine = SevenZipEngine;
