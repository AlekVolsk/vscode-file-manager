// @ts-check
'use strict';

const path = require('path');
const { SevenZipEngine } = require('./sevenZipEngine');
const { OperationAborted } = require('../operationAborted');
const { Common } = require('../common');

class ArchiveTester {
    /**
     * @param {object} options
     * @param {string} options.archivePath
     * @param {{ cancelled: boolean }} options.cancellation
     * @param {(progress: Record<string, unknown>) => void} options.onProgress
     */
    constructor(options) {
        this.options = options;
    }

    async run() {
        const options = this.options;

        if (/\.zip$/i.test(options.archivePath)) {
            return new (require('../archiveTester').ArchiveTester)({ ...options,
                onProgress: (progress) => options.onProgress(progress),
            }).run();
        }

        /** @type {{ name: string, problem: string }[]} */
        const problems = [];
        let checked = 0;
        try {
            await new SevenZipEngine().test(options.archivePath, {
                cancellation: options.cancellation,
                onProgress: (progress) => options.onProgress({
                    ...progress, archiveProgress: true, doneFiles: 0, totalFiles: 0,
                }),
            });
            checked = 1;
        } catch (error) {
            if (error instanceof OperationAborted) {
                throw error;
            }

            problems.push({ name: path.basename(options.archivePath), problem: Common.errorMessage(error) });
        }
        return { checked, problems };
    }
}

module.exports.ArchiveTester = ArchiveTester;
