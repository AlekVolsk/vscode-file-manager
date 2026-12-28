// @ts-check
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { SevenZipEngine } = require('./sevenZipEngine');
const { ArchiveEntry } = require('./archiveEntry');
const { CopyOperation } = require('../copyOperation');
const { OperationAborted } = require('../operationAborted');
const { I18n } = require('../i18n');

class ArchiveOperations {
    /**
     * @param {string} requested
     * @returns {Promise<{ file: string, inner: string } | null>}
     */
    static async locate(requested) {
        let file = path.resolve(requested);

        for (;;) {
            const stats = await fs.promises.stat(file).catch(() => null);

            if (stats) {
                return stats.isFile() && SevenZipEngine.formatOf(file)
                    ? { file, inner: path.relative(file, requested).split(path.sep).join('/') } : null;
            }

            const parent = path.dirname(file);

            if (parent === file) {
                return null;
            }

            file = parent;
        }
    }

    /**
     * @param {string} file
     * @param {string} operation
     */
    static requireWritable(file, operation) {
        const format = SevenZipEngine.formatOf(file);

        if (format !== 'zip' && format !== '7z' && format !== 'tar') {
            throw new Error(I18n.t('error.archiveUnsupported', { operation, format: format?.toUpperCase() ?? '?' }));
        }
    }

    /**
     * @param {string} file
     * @param {string} folder
     * @param {string} name
     * @param {Parameters<SevenZipEngine['update']>[4]} options
     */
    static async mkdir(file, folder, name, options) {
        ArchiveOperations.requireWritable(file, I18n.t('dialog.newFolder'));
        const entry = ArchiveEntry.safePath([folder, name].filter(Boolean).join('/'));
        const engine = new SevenZipEngine();
        const entries = await engine.list(file, options);

        if (entries.some((item) => item.path === entry || item.path.startsWith(entry + '/'))) {
            throw new Error(I18n.t('error.exists', { name }));
        }

        const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fm-7z-folder-'));
        try {
            await fs.promises.mkdir(path.join(temporary, ...entry.split('/')), { recursive: true });
            await engine.update(file, 'add', [entry], temporary, options);
        } finally {
            await fs.promises.rm(temporary, { recursive: true, force: true });
        }
    }

    /**
     * @param {object} request
     * @param {string} request.source
     * @param {string[]} request.names
     * @param {string} request.destination
     * @param {(question: import('../copyOperation').OperationQuestion) => Promise<any>} request.ask
     * @param {(progress: Record<string, unknown>) => void} request.onProgress
     * @param {{ cancelled: boolean }} request.cancellation
     */
    static async copy({ source, names, destination, ask, onProgress, cancellation }) {
        const engine = new SevenZipEngine();
        const from = await ArchiveOperations.locate(source);
        const to = await ArchiveOperations.locate(destination);

        if (to) {
            ArchiveOperations.requireWritable(to.file, I18n.t('operation.copy'));
        }

        const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fm-7z-copy-'));
        const report = (/** @type {import('./sevenZipProcess').ArchiveProgress} */ progress) =>
            onProgress({ ...progress, archiveProgress: true, doneFiles: 0, totalFiles: 0 });
        const options = { cancellation, onProgress: report };
        try {
            let sourceFolder = source;

            if (from) {
                const selected = names.map((name) => [from.inner, name].filter(Boolean).join('/'));
                const unpacked = path.join(temporary, 'source');
                await engine.extract(from.file, unpacked, selected, options);
                sourceFolder = path.join(unpacked, ...from.inner.split('/').filter(Boolean));
            }

            if (!to) {
                const items = await CopyOperation.planItems(sourceFolder, names, destination, () => null);
                return await new CopyOperation({ items, move: false, ask, cancellation, onProgress }).run();
            }

            const current = await engine.list(to.file, options);
            const targetIsFolder = !to.inner || current.some((item) => item.path === to.inner && item.isDir
                || item.path.startsWith(to.inner + '/'));
            const staging = path.join(temporary, 'target');
            await fs.promises.mkdir(staging);
            /** @type {string[]} */
            const added = [];
            /** @type {import('../copyOperation').OperationSummary} */
            const summary = { done: 0, skipped: 0, failed: 0, metadataWarnings: 0, cancelled: false };
            /** @type {string | null} */
            let forAll = null;
            const pending = names.map((name) => ({ name,
                entry: targetIsFolder ? [to.inner, name].filter(Boolean).join('/') : to.inner }));

            if (!targetIsFolder && names.length > 1) {
                throw new Error(I18n.t('error.severalIntoFile', { path: destination }));
            }

            for (let index = 0; index < pending.length; index++) {
                const { name, entry: requestedEntry } = pending[index];

                if (cancellation.cancelled) {
                    throw new OperationAborted();
                }

                let entry = requestedEntry;
                ArchiveEntry.safePath(entry);
                const stats = await fs.promises.lstat(path.join(sourceFolder, name));

                if (stats.isSymbolicLink()) {
                    throw new Error(`Unsupported source link: ${name}`);
                }

                const existing = current.find((item) => item.path === entry);

                if (stats.isDirectory() && (!existing || existing.isDir)) {
                    const children = await fs.promises.readdir(path.join(sourceFolder, name));

                    if (children.length) {
                        pending.push(...children.map((child) => ({
                            name: path.join(name, child), entry: `${entry}/${child}`,
                        })));
                        continue;
                    }
                }

                if (existing && !(existing.isDir && stats.isDirectory())) {
                    /** @type {{ action: string, forAll: boolean }} */
                    const answer = forAll ? { action: forAll, forAll: true } : await ask({
                        kind: 'conflict', name, target: `${to.file}/${entry}`,
                        source: { isDir: stats.isDirectory(), size: stats.size, mtime: stats.mtimeMs },
                        existing: { isDir: existing.isDir, size: existing.size, mtime: existing.mtime ?? 0 },
                        canOverwrite: !existing.isDir && !stats.isDirectory(),
                    });

                    if (answer.action === 'cancel') {
                        throw new OperationAborted();
                    }

                    if (answer.forAll) {
                        forAll = answer.action;
                    }

                    if (answer.action === 'skip') {
                        summary.skipped++;
                        continue;
                    }

                    if (answer.action === 'rename') {
                        const parsed = path.posix.parse(entry);
                        let number = 1;

                        do {
                            entry = path.posix.join(parsed.dir, `${parsed.name} (${number++})${parsed.ext}`);
                        } while (current.some((item) => item.path === entry || item.path.startsWith(entry + '/'))
                            || added.includes(entry));
                    } else if (existing.isDir || stats.isDirectory()) {
                        throw new Error(I18n.t('error.exists', { name }));
                    }
                }

                const target = path.join(staging, ...entry.split('/'));
                await fs.promises.mkdir(path.dirname(target), { recursive: true });
                const items = [{ source: path.join(sourceFolder, name), target }];
                const part = await new CopyOperation({ items, move: false, ask, cancellation, onProgress }).run();

                if (part.cancelled || part.failed) {
                    return part;
                }

                summary.done += part.done;
                summary.skipped += part.skipped;
                summary.metadataWarnings += part.metadataWarnings;
                added.push(entry);
            }

            if (added.length) {
                await engine.update(to.file, 'add', added, staging, options);
            }

            return summary;
        } finally {
            await fs.promises.rm(temporary, { recursive: true, force: true });
        }
    }
}

module.exports.ArchiveOperations = ArchiveOperations;
