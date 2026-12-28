// @ts-check
'use strict';

const { SevenZipEngine } = require('./sevenZipEngine');
const { OperationAborted } = require('../operationAborted');

class ArchivePacker {
    /**
     * @param {object} options
     * @param {string} options.target
     * @param {string} options.sourceDir
     * @param {string[]} options.names
     * @param {'zip' | 'tar' | 'tgz'} options.format
     * @param {{ cancelled: boolean }} options.cancellation
     * @param {(progress: Record<string, unknown>) => void} options.onProgress
     */
    constructor(options) {
        this.options = options;
    }

    async run() {
        const options = this.options;
        const summary = { done: options.names.length, skipped: 0, failed: 0, metadataWarnings: 0, cancelled: false };
        try {
            await new SevenZipEngine().create(options.target, options.sourceDir, options.names, options.format, {
                cancellation: options.cancellation,
                onProgress: (progress) => options.onProgress({
                    ...progress, archiveProgress: true, doneFiles: 0, totalFiles: 0,
                }),
            });
        } catch (error) {
            if (!(error instanceof OperationAborted)) {
                throw error;
            }

            summary.cancelled = true;
            summary.done = 0;
        }
        return summary;
    }
}

module.exports.ArchivePacker = ArchivePacker;
