// @ts-check
'use strict';

const path = require('node:path');
const { Common } = require('./common');
const { WslDistribution } = require('./wslDistribution');

class PathInput {
    /**
     * @param {string} input
     * @param {'win' | 'wsl' | 'native'} host
     * @returns {Promise<string | null>}
     */
    static async forHost(input, host) {
        const typed = input.trim();

        if (typed.includes('\0')) {
            return null;
        }

        if (host === 'wsl' && /^[a-z]:(?:[\\/]|$)/i.test(typed)) {
            const windowsPath = path.win32.normalize(typed.length === 2 ? `${typed}\\` : typed);
            const drive = windowsPath[0].toLowerCase();
            const tail = windowsPath.slice(3).replaceAll('\\', '/');
            return tail ? `/mnt/${drive}/${tail}` : `/mnt/${drive}`;
        }

        if (host !== 'win' || !typed.startsWith('/') || typed.startsWith('//')) {
            return typed;
        }

        const linuxPath = path.posix.resolve(typed);

        if (Common.hasC0Control(linuxPath) || /[\\:*?"<>|]/.test(linuxPath)) {
            return null;
        }

        const mount = /^\/mnt\/([a-z])(?:\/(.*))?$/i.exec(linuxPath);

        if (mount) {
            return `${mount[1].toUpperCase()}:\\${(mount[2] ?? '').replaceAll('/', '\\')}`;
        }

        const distribution = await WslDistribution.defaultOnWindows();
        return distribution ? `\\\\wsl.localhost\\${distribution}${linuxPath.replaceAll('/', '\\')}` : null;
    }
}

module.exports.PathInput = PathInput;
