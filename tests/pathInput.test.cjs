// @ts-check
'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PathInput } = require('../src/pathInput');
const { WslDistribution } = require('../src/wslDistribution');

/** @type {Array<[string, 'win' | 'wsl' | 'native', string | null]>} */
const paths = [
    ['D:\\work folder', 'wsl', '/mnt/d/work folder'],
    ['C:', 'wsl', '/mnt/c'],
    ['E:\\', 'wsl', '/mnt/e'],
    ['C:/old/../new', 'wsl', '/mnt/c/new'],
    ['/mnt/d/work folder', 'win', 'D:\\work folder'],
    ['/mnt/d', 'win', 'D:\\'],
    ['/mnt/c/old/../new', 'win', 'C:\\new'],
    ['../docs', 'win', '../docs'],
    ['relative/path', 'wsl', 'relative/path'],
    ['~/docs', 'wsl', '~/docs'],
    ['/home/alek', 'wsl', '/home/alek'],
    ['D:\\work', 'native', 'D:\\work'],
    ['\\\\wsl.localhost\\Ubuntu\\home', 'win', '\\\\wsl.localhost\\Ubuntu\\home'],
    ['//server/share', 'win', '//server/share'],
    ['/mnt/d/bad:name', 'win', null],
    ['/mnt/d/bad\nname', 'win', null],
    ['bad\0name', 'wsl', null],
];

for (const [input, host, expected] of paths) {
    test(`${host}: ${JSON.stringify(input)} resolves to ${JSON.stringify(expected)}`, async (context) => {
        const lookup = context.mock.method(WslDistribution, 'defaultOnWindows', async () => null);
        assert.equal(await PathInput.forHost(input, host), expected);
        assert.equal(lookup.mock.callCount(), 0);
    });
}

test('Absolute Linux paths on Windows use the default WSL distribution', async (context) => {
    context.mock.method(WslDistribution, 'defaultOnWindows', async () => 'Debian Dev');
    assert.equal(await PathInput.forHost('/home/alek/docs', 'win'), '\\\\wsl.localhost\\Debian Dev\\home\\alek\\docs');
    assert.equal(await PathInput.forHost('/', 'win'), '\\\\wsl.localhost\\Debian Dev\\');
    assert.equal(await PathInput.forHost('/mnt/data/docs', 'win'), '\\\\wsl.localhost\\Debian Dev\\mnt\\data\\docs');
});

test('A missing default WSL distribution rejects Linux paths but not mounted drives', async (context) => {
    const lookup = context.mock.method(WslDistribution, 'defaultOnWindows', async () => null);
    assert.equal(await PathInput.forHost('/home/alek', 'win'), null);
    assert.equal(await PathInput.forHost('/mnt/d/docs', 'win'), 'D:\\docs');
    assert.equal(lookup.mock.callCount(), 1);
});
