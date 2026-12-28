// @ts-check
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { SevenZipEngine } = require('./sevenZipEngine');
const { CopyOperation } = require('../copyOperation');
const { OperationAborted } = require('../operationAborted');

class ArchiveExtractor {
    /**
     * @param {object} options
     * @param {string} options.archivePath
     * @param {string} options.destination
     * @param {(question: import('../copyOperation').OperationQuestion) => Promise<any>} options.ask
     * @param {(name: string) => string | null} options.nameProblem
     * @param {(progress: Record<string, unknown>) => void} options.onProgress
     * @param {{ cancelled: boolean }} options.cancellation
     */
    constructor(options) {
        this.options = options;
    }

    async run() {
        const options = this.options;

        if (/\.zip$/i.test(options.archivePath)) {
            return new (require('../archiveExtractor').ArchiveExtractor)(options).run();
        }

        const temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fm-7z-extract-'));
        try {
            const engine = new SevenZipEngine();
            const entries = await engine.list(options.archivePath, { cancellation: options.cancellation });

            for (const entry of entries) {
                for (const segment of entry.path.split('/')) {
                    const problem = options.nameProblem(segment);

                    if (problem) {
                        throw new Error(problem);
                    }
                }
            }

            await engine.extract(options.archivePath, temporary, [], {
                cancellation: options.cancellation,
                onProgress: (progress) => options.onProgress({
                    ...progress, archiveProgress: true, doneFiles: 0, totalFiles: 0,
                }),
            });
            const names = await fs.promises.readdir(temporary);
            return await new CopyOperation({
                items: names.map((name) => ({ source: path.join(temporary, name),
                    target: path.join(options.destination, name) })),
                move: false, ask: options.ask, cancellation: options.cancellation, onProgress: options.onProgress,
            }).run();
        } catch (error) {
            if (!(error instanceof OperationAborted)) {
                throw error;
            }

            return { done: 0, skipped: 0, failed: 0, metadataWarnings: 0, cancelled: true };
        } finally {
            await fs.promises.rm(temporary, { recursive: true, force: true });
        }
    }
}

module.exports.ArchiveExtractor = ArchiveExtractor;
