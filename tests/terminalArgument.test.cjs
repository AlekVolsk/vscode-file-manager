// @ts-check
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { TerminalArgument } = require('../src/terminalArgument');

/** @type {Array<[import('../src/terminalArgument').ShellKind, string, string | null]>} */
const argumentsByShell = [
    ['posix', '/home/alek/отчёт.txt', '/home/alek/отчёт.txt'],
    ['posix', 'work folder', "'work folder'"],
    ['posix', "O'Brien.txt", "'O'\\''Brien.txt'"],
    ['posix', '$budget.txt', "'$budget.txt'"],
    ['posix', 'a;b', "'a;b'"],
    ['powershell', 'D:\\work', 'D:\\work'],
    ['powershell', 'D:\\work folder', "'D:\\work folder'"],
    ['powershell', "O'Brien.txt", "'O''Brien.txt'"],
    ['powershell', 'O’Brien.txt', "'O’’Brien.txt'"],
    ['powershell', '$env:PATH', "'$env:PATH'"],
    ['cmd', 'D:\\work', 'D:\\work'],
    ['cmd', 'D:\\work folder', '"D:\\work folder"'],
    ['cmd', 'a&b', '"a&b"'],
    ['cmd', '%PATH%', null],
    ['cmd', 'a"b', null],
];

for (const [shell, input, expected] of argumentsByShell) {
    test(`${shell}: formats ${JSON.stringify(input)} literally`, () => {
        assert.equal(TerminalArgument.format(input, shell), expected);
    });
}

/** @type {import('../src/terminalArgument').ShellKind[]} */
const shells = ['posix', 'powershell', 'cmd'];

for (const shell of shells) {
    test(`${shell}: rejects empty text and control characters`, () => {
        for (const input of ['', 'a\0b', 'a\tb', 'a\nb', 'a\rb', 'a\x1fb', 'a\x7fb']) {
            assert.equal(TerminalArgument.format(input, shell), null, JSON.stringify(input));
        }
    });
}

test('Leading dashes do not turn a file name into a shell option', () => {
    const prefix = `.${path.sep}`;
    assert.equal(TerminalArgument.format('-rf', 'powershell'), `${prefix}-rf`);
    assert.equal(TerminalArgument.format('–option', 'powershell'), `'${prefix}–option'`);
});

test('Shell detection handles executable paths and case', () => {
    assert.equal(TerminalArgument.shellKind('/bin/bash'), 'posix');
    assert.equal(TerminalArgument.shellKind('C:\\Program Files\\PowerShell\\PWSH.EXE'), 'powershell');
    assert.equal(TerminalArgument.shellKind('powershell'), 'powershell');
    assert.equal(TerminalArgument.shellKind('C:\\Windows\\System32\\cmd.exe'), 'cmd');
});
