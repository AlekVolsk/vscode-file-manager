// @ts-check
'use strict';

const { ArchiveListing } = require('../archiveListing');
const { SevenZipEngine } = require('./sevenZipEngine');
const { ArchiveCatalog: LegacyCatalog } = require('../archiveCatalog');

class ArchiveCatalog {
    /** @param {string} name */
    static formatOf(name) {
        return SevenZipEngine.formatOf(name);
    }

    /**
     * @param {string} file
     * @param {{ cancelled: boolean }} cancellation
     */
    static async read(file, cancellation) {
        if (SevenZipEngine.formatOf(file) === 'zip') {
            const listing = new ArchiveListing();
            await LegacyCatalog.forEachZipEntry(file, async (entry, name) => {
                const mode = entry.externalFileAttributes >>> 16;
                listing.add({ path: name, isDir: name.endsWith('/'), isLink: (mode & 0o170000) === 0o120000,
                    size: entry.uncompressedSize, mtime: entry.getLastModDate().getTime(), mode: mode || null });
            });
            return listing;
        }

        const listing = new ArchiveListing();

        for (const entry of await new SevenZipEngine().list(file, { cancellation })) {
            listing.add(entry);
        }

        return listing;
    }
}

module.exports.ArchiveCatalog = ArchiveCatalog;
