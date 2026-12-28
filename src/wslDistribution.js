// @ts-check
'use strict';

const { execFile } = require('node:child_process');
const { Common } = require('./common');

class WslDistribution {
    static #DEFAULT_DISTRIBUTION = [
        "$ErrorActionPreference = 'Stop'",
        '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
        "$registry = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss'",
        '$id = Get-ItemPropertyValue -LiteralPath $registry -Name DefaultDistribution',
        "$key = Join-Path $registry ([guid]::Parse($id).ToString('B'))",
        '[Console]::Write((Get-ItemPropertyValue -LiteralPath $key -Name DistributionName))',
    ].join('; ');
    static #POWERSHELL_OPTIONS = ['-NoProfile', '-NonInteractive', '-Command'];

    /** @returns {Promise<string | null>} */
    static defaultOnWindows() {
        if (process.platform !== 'win32') {
            return Promise.resolve(null);
        }

        return new Promise((resolve) => {
            const args = [...WslDistribution.#POWERSHELL_OPTIONS, WslDistribution.#DEFAULT_DISTRIBUTION];
            execFile('powershell.exe', args, { windowsHide: true, timeout: 5000 }, (error, name) => {
                const valid = name.trim() !== '' && name !== '.' && name !== '..'
                        && !Common.hasC0Control(name) && !/[\\/:*?"<>|]/.test(name);
                resolve(!error && valid ? name : null);
            });
        });
    }
}

module.exports.WslDistribution = WslDistribution;
