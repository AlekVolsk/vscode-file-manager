// @ts-check
'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { OperationAborted } = require('../operationAborted');

/**
 * @typedef {object} ArchiveProgress
 * @property {string} phase
 * @property {string} currentName
 * @property {number | null} percent
 */

class SevenZipProcess {
    /** @param {string} [root] */
    constructor(root = path.resolve(__dirname, '../..', 'vendor/7zip')) {
        const platform = process.platform === 'win32' ? 'win'
            : process.platform === 'darwin' ? 'mac' : process.platform;
        this.binary = path.join(root, platform, process.arch, process.platform === 'win32' ? '7z.exe' : '7zz');
    }

    /**
     * @param {string[]} args
     * @param {object} [options]
     * @param {string} [options.cwd]
     * @param {{ cancelled: boolean }} [options.cancellation]
     * @param {(progress: ArchiveProgress) => void} [options.onProgress]
     * @param {string} [options.phase]
     * @returns {Promise<string>}
     */
    async run(args, options = {}) {
        if (options.cancellation?.cancelled) {
            throw new OperationAborted();
        }

        options.onProgress?.({ phase: options.phase ?? 'scanning', currentName: '', percent: null });
        return new Promise((resolve, reject) => {
            const archive = args[args.indexOf('--') + 1] ?? '';
            const codepage = /\.zip$/i.test(archive) ? ['-mcp=866'] : [];
            const command = [args[0], '-sccUTF-8', ...codepage, '-bsp2', '-bso1', '-bse2', '-y', ...args.slice(1)];
            const child = spawn(this.binary, command, {
                cwd: options.cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
            });
            let output = '';
            let diagnostics = '';
            let pending = '';
            let stopped = false;
            const timer = setInterval(() => {
                if (options.cancellation?.cancelled && !stopped) {
                    stopped = true;
                    child.kill();
                }
            }, 100);
            child.stdout.setEncoding('utf8');
            child.stderr.setEncoding('utf8');
            child.stdout.on('data', (text) => {
                output += text;

                if (Buffer.byteLength(output) > 67_108_864) {
                    stopped = true;
                    child.kill();
                    reject(new Error('7-Zip output exceeds 64 MiB'));
                }
            });
            child.stderr.on('data', (text) => {
                diagnostics = (diagnostics + text).slice(-16_384);
                pending += text;
                const lines = pending.split(/[\r\n\b]+/);
                pending = lines.pop() ?? '';

                for (const line of lines) {
                    const match = /\s*(\d{1,3})%\s*(.*)/.exec(line);

                    if (match) {
                        options.onProgress?.({ phase: options.phase ?? 'packing',
                            currentName: match[2].trim(), percent: Math.min(100, Number(match[1])) });
                    }
                }
            });
            child.on('error', (error) => {
                clearInterval(timer);
                reject(error);
            });
            child.on('close', (code) => {
                clearInterval(timer);

                if (options.cancellation?.cancelled) {
                    reject(new OperationAborted());
                } else if (code !== 0 || stopped) {
                    reject(new Error(`7-Zip (${code}): ${diagnostics.trim() || output.slice(-4096).trim()}`));
                } else {
                    resolve(output);
                }
            });
        });
    }
}

module.exports.SevenZipProcess = SevenZipProcess;
