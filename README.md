# File Manager

A two-panel file manager in an editor tab, in the spirit of Total Commander and Midnight Commander: copy, move, rename, delete, attributes, properties and archives, by toolbar, context menu, keys and drag and drop.

> This extension was created and is maintained with the help of AI tools.

![File Manager: two panels in an editor tab](images/screen.png)

## Installation

```bash
code --install-extension file-manager.vsix
```

Or in VS Code: **Extensions** panel → `...` menu → **Install from VSIX…**. After installing, reload the window (**Developer: Reload Window**).

Requires VS Code 1.94 or later. In a remote window (WSL, SSH, containers) the extension runs on the remote side and shows its file system.

## Opening

- The File Manager button in the title bar of any editor tab shows the File Manager tab used last, or opens one.
- The same button on a File Manager tab opens one more next to it.
- The button on the right side of the status bar reveals the last active File Manager tab, creating one only if none is open.
- **File Manager: Open File Manager** in the Command Palette.
- In Explorer, **Open in Left Panel / Open in Right Panel** opens a folder or reveals a file in the chosen panel of the last used File Manager.

A new tab opens both panels in the folder chosen by the `fileManager.startFolder` setting: the folders last open in this workspace (the default), the home folder, the project folder or the root. A tab restored after a window reload reopens its own folders.

## Panels

- Columns: name, extension, size, date, attributes. The date column shows modification, creation or access time, chosen in its header.
- Click a column header to sort by it, again to reverse. Folders always come first.
- Sizes are shown in KB, MB, GB with two decimals; the `KB` button in the header switches to bytes. A folder shows `<dir>` until its size is counted.
- The extension and size columns fit their longest value in the folder. Drag a divider in the header to set a width by hand; double-click it to go back to the automatic width.
- Ctrl+mouse wheel scales the panels, as in the editor; the scale is kept in the `fileManager.tableScale` setting.
- Drag the line between the panels to resize them; double-click it for equal halves.
- Click a breadcrumb to open its folder, or right-click it to copy the path up to that breadcrumb or the full path. Click after the breadcrumbs to type a path (relative, `~` and paths to files work).
- The path field accepts Windows drive paths in WSL under `/mnt`, and Linux paths on Windows via the default WSL distribution. A Linux path under `/mnt/<drive>` maps directly to that Windows drive.
- The list follows changes on disk while it is open. Folders on file systems that report no changes (WSL `/mnt/c`, network shares, FUSE) are polled.
- The status line under each panel counts folders and files, selected and all, and their size.
- File icons come from the active file icon theme.

## Toolbar

- Parent folder, home folder, project folder (a list when the workspace has several), root (the drive list on Windows).
- Show the cursor entry in the system file manager.
- Show or hide hidden files.
- New folder, new file, rename, copy, move, properties, attributes.
- Pack, unpack, test archives; open a file as an archive regardless of its extension.
- Delete; with Shift, permanently.
- Help (`F1`), favorites and folder history.

Favorites are shared by all panels and tabs; add the current folder, open a saved folder or clear the list. Each logical panel keeps its own persistent history of up to 300 unique folders, shared across tabs; `Ctrl+U` swaps the panels together with their histories.

The bottom function button bar provides clickable F2–F10 actions, including Shift+F4, for the active panel.

Buttons that do not fit a narrow panel go, from the end, into the `⋯` menu next to Help.

An operation works on the selected entries, or on the entry under the cursor when nothing is selected. Copy and move go to the folder of the other panel.

## Context menu

Right-click an entry or use the keyboard context-menu key on the cursor row. Right-clicking a selected entry keeps the group; right-clicking another entry makes it the target. On empty space, applicable actions target the current folder; on `..`, they target the parent folder.

The menu offers file operations, archive actions, creation, attributes and properties where applicable. Copy names or full paths to the clipboard, one per line for a selection; relative paths are available inside a workspace folder. Properties support a selection; attributes are available for a single target. Hold Shift when choosing Delete to request permanent deletion.

Use arrow keys to choose an action, Enter to run it and Escape to close the menu.

## Keys

The function keys work while a File Manager tab is active; elsewhere VS Code keeps its own. On macOS ⌘ takes the place of Ctrl everywhere in the File Manager, including Ctrl+click and Ctrl at a drop, and the tooltips and the help write the keys with the Mac symbols: ⌘U, ⇧F8, ⌥F5.

- `Tab` — other panel
- `↑` `↓` `PgUp` `PgDn` `Home` `End` — move the cursor
- `Enter`, double-click — open a folder or an archive; a file opens in an editor tab
- `Backspace` — parent folder
- `Insert` — select or unselect, cursor down
- `Space` — select or unselect; selecting a folder starts counting its size unless already running or queued
- `Ctrl+Enter` — paste the name of the entry into the active terminal
- `Ctrl+Shift+Enter` — paste its path from the project folder into the active terminal
- `Ctrl+Alt+Enter` — paste its absolute path into the active terminal
- `Alt+Shift+Enter` — count the size of every folder
- `Esc` — stop counting
- `Ctrl+U` — swap the panels
- `Ctrl+R` — refresh the focused file list if automatic updates stall; cancels counting and resets folder sizes
- `F1` — help: keys, mouse, toolbar
- `F2` — rename
- `F3` — properties
- `F4` — open the file in an editor tab, an archive included
- `Shift+F4` — new file
- `F5` — copy
- `F6` — move
- `F7` — new folder
- `F8`, `Delete` — delete
- `Shift+F8`, `Shift+Delete` — delete permanently
- `F9` — attributes
- `Alt+F5` — pack
- `Alt+F9` — unpack
- `F10` — close the tab
- `F12` — switch the terminal to the active panel's folder

## Mouse

- Click on an icon, or Ctrl+click — select or unselect one entry.
- Shift+click — select a range; Ctrl+Shift+click adds it to the selection.
- Right-click in a file list opens its context menu. Text fields keep VS Code's Cut, Copy and Paste menu.
- Click on a row — cursor there, selection cleared.
- Ctrl+double-click, with Shift or Alt — the same as Ctrl+Enter, Ctrl+Shift+Enter and Ctrl+Alt+Enter. Each of the two clicks is still a Ctrl+click and does what it does.

## Terminal

**Go to Folder in Terminal** in the Explorer and File Manager context menus changes the active terminal's directory and focuses it, creating a terminal if needed. Files target their containing folder. The **Terminal** button after **Properties** uses that panel's folder, and `F12` uses the active panel's folder, regardless of the selection. These work at an empty shell prompt.

Ctrl+Enter and Ctrl+double-click type the entry into the terminal that is active or was active last, at its cursor and followed by a space, without pressing Enter: it completes the command already typed there, e.g. `php` or `bash`. The terminal then takes the focus, so the next Enter runs the command there. The project folder of Ctrl+Shift is the workspace folder that holds the entry, the first workspace folder when none does, and the home folder without a workspace; `..` stands for the folder above. A name the shell would read as anything but text — spaces, quotes, `$`, `*`, `;` and the like — is quoted for the shell of the terminal (bash, zsh and other POSIX shells, PowerShell, cmd), and one starting with `-` gets `./` in front, so it is not taken for an option. Ctrl+Alt+Enter is a keybinding of the extension rather than a key of the panel: VS Code gives that key to Replace All of the Search view, and the keybinding keeps it from firing while the File Manager has the focus. Names with control characters are refused, since a line break would run the command line. Inside an archive and in the drive list there is nothing to paste.

## Drag and drop

Drag entries to the other panel to move them; hold Ctrl at the drop to copy. Dropped on a folder row, they go into that folder; anywhere else, into the folder the panel shows. A dialog with the destination comes first. Esc cancels the drag. Nothing is dropped inside the panel the drag started from.

## File operations

- **Copy and move** show the destination in a dialog; for a single entry it includes the name, so the copy can get a new one. Every copied file is read back and compared with the checksum taken while copying (CRC-32, or SHA-1 where Node has no CRC-32). A move between volumes deletes a source file only after its copy has passed that check; inside one volume a move is a rename. Dates and permissions of the source are kept where the file system allows.
- **Name conflicts** ask, for one file or for all: overwrite, keep both (`name (1).ext`), skip, cancel. Overwriting replaces the file in place.
- **Errors** on single files ask: retry, skip, skip all, abort.
- **Progress** shows in a corner of the tab, with the current file for big files, totals, speed and Cancel; the panels stay usable.
- **Delete** always asks. Without a trash, or with Shift, the same dialog confirms permanent deletion with a three-second button countdown. The trash is used where VS Code reaches one: in a local window, not in WSL or other remote windows.
- **Rename** opens a dialog; "Hide file extension" (on by default, kept in the `fileManager.hideExtensionOnRename` setting) leaves the extension as it is.
- **Names** are checked before anything is written. Under Windows and WSL the Windows rules apply: no `< > : " / \ | ? *`, no reserved names such as `CON`, no trailing dot or space.
- **Attributes**: permission bits with an octal field on Linux and macOS, Read-only, Hidden, System and Archive on Windows. Only the bits changed in the dialog are applied, also to a selection with different attributes, and optionally to everything inside folders. Links are not changed.
- **Properties**: type, size, dates, attributes, owner, link target. Folder content is counted while the dialog is open.

## Archives

- ZIP, 7Z, TAR, tar.gz (`.tgz`) and RAR open like folders. Copy selected entries out; ZIP, 7Z and TAR also support copying entries in, creating folders and permanent deletion, with the usual file conflict dialogs.
- **Open as Archive**, in the toolbar and a file's context menu, detects supported containers by content rather than extension. ZIP-based documents and packages such as XLSX, ODT and APK support the same operations as ZIP. A warning precedes the first modification: changes can invalidate the document structure or digital signature. Nested archives cannot be opened this way.
- **Unpack** extracts whole archives into a folder, optionally into a subfolder named after each archive. Unsafe paths are refused; extraction through 7-Zip also refuses linked or encrypted entries. Old ZIP filenames in the Russian DOS code page (CP866) retain compatible reading and extraction; updates are refused if 7-Zip cannot preserve their encoding.
- **Pack** creates a ZIP, TAR or tar.gz and checks it afterwards. **Test** checks archive integrity and reports errors.
- Archive operations show progress and support cancellation. Updates require space for a complete temporary archive; 7-Zip extraction uses temporary staging, and reading TGZ requires a temporary uncompressed TAR.
- 7-Zip is bundled; no separate installation is needed. The package includes binaries for all supported platforms and is about 12 MB.

Not supported yet:

- writing to TGZ or RAR;
- moving, renaming, creating files or changing attributes inside archives;
- opening files inside archives directly in an editor;
- encrypted, password-protected archives;
- folders protected by file system encryption (EFS on Windows, fscrypt, eCryptfs and similar).

## Settings

All settings are in **Settings → Extensions → File Manager** and apply to both panels of every tab. The language settings are user settings only, so a workspace cannot change them.

- `fileManager.language` — language of the interface; `auto` follows VS Code.
- `fileManager.customTranslationsFile` — absolute path to your JSON translation file, see [Languages](#languages).
- `fileManager.startFolder` — `last`, `home`, `project` or `root`: where a new tab opens.
- `fileManager.tableScale` — pixels added to the editor font size in the tables; Ctrl+mouse wheel changes it.
- `fileManager.hideExtensionOnRename` — the rename dialog shows the name without its extension.
- `fileManager.unpackIntoSubfolder` — unpack into a subfolder named after the archive.
- `fileManager.packFormat` — `zip`, `tgz` or `tar`, offered when packing.
- `fileManager.visibility.*` — show or hide the toolbar, button groups, help, history, favorites, breadcrumbs, attributes column and function button bar.

## Languages

English, Čeština, Deutsch, Español, Français, Italiano, 日本語, 한국어, Polski, Português (Brasil), Русский, Türkçe, 简体中文, 繁體中文 — the languages VS Code ships language packs for. With `auto` the language of VS Code is used; without a dictionary for it, English. Command titles and setting descriptions follow the language of VS Code.

*The translations were made with an AI tool and may be inaccurate. A native speaker is always welcome to send a pull request with corrections to `i18n/<language>.json` and `package.nls.<language>.json`.*

Set `fileManager.customTranslationsFile` to the absolute path of a UTF-8 JSON file: keys and string values as in [`i18n/en.json`](i18n/en.json), with `{name}` placeholders preserved. For example, use `i18n/ko.json` for Korean, not `package.nls.ko.json`, which translates VS Code commands and settings. The path belongs to the extension host environment: in WSL, use a Linux path. The file takes priority over `fileManager.language`, including for languages not in the list; missing keys use English. An empty object also uses English. An empty path uses the selected language. An unreadable file, invalid JSON or a non-object root produces an error notification and an English interface. Non-string values are ignored. Changing the setting updates open File Manager tabs; after editing the file itself, run Reload Window. Users are responsible for installing the fonts required by their translation.

## Platforms

- **Windows**: the drive list above the drive roots; attributes are read and changed through one PowerShell process started when needed.
- **WSL**: names follow the Windows rules, since the same folders are used from Windows. The system file manager button opens Windows Explorer.
- **Linux, macOS**: POSIX permissions and owners.

## Building from source

```bash
npm install
npm run check
npm run build
```

`npm run check` runs the TypeScript checker over the JavaScript sources; `npm run build` writes `file-manager.vsix`.

## Changelog

Release pages carry no detailed notes; what changed in each version is in [CHANGELOG.md](CHANGELOG.md).

## License

BSD 3-Clause License.
