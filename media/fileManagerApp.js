// @ts-check
/* exported FileManagerApp */
'use strict';

/**
 * @typedef {object} AppViewState
 * @property {'first' | 'second'} [leftIdentity]
 * @property {number} ratio  share of the left panel
 * @property {'left' | 'right'} active
 * @property {{ left?: Partial<PanelViewState>, right?: Partial<PanelViewState> }} panels
 * @property {{ left: string | null, right: string | null }} [paths]  folders of this tab, restored after a reload
 */

/**
 * @typedef {object} Settings  the `fileManager.*` settings of VS Code the webview uses
 * @property {Record<string, boolean>} [visibility]
 * @property {number} tableScale
 * @property {boolean} hideExtensionOnRename
 * @property {boolean} unpackIntoSubfolder
 * @property {'zip' | 'tgz' | 'tar'} packFormat
 */

/**
 * The two panels, the splitter between them, keyboard routing and the messages to and from the extension host.
 */
class FileManagerApp {
    static #FUNCTION_BUTTONS = [
        { key: 'F2', action: 'rename', label: 'toolbar.rename', description: 'help.key.f2' },
        { key: 'F3', action: 'properties', label: 'toolbar.properties', description: 'help.key.f3' },
        { key: 'F4', action: 'edit', label: 'functionBar.open', description: 'help.key.f4' },
        { key: 'Sh+F4', action: 'newFile', label: 'toolbar.newFile', description: 'help.key.shiftF4' },
        { key: 'F5', action: 'copy', label: 'button.copy', description: 'help.key.f5' },
        { key: 'F6', action: 'move', label: 'button.move', description: 'help.key.f6' },
        { key: 'F7', action: 'newFolder', label: 'toolbar.newFolder', description: 'help.key.f7' },
        { key: 'F8', action: 'delete', label: 'button.delete', description: 'help.key.f8' },
        { key: 'F9', action: 'attributes', label: 'toolbar.attributes', description: 'help.key.f9' },
        { key: 'F10', action: 'close', label: 'button.close', description: 'help.key.f10' },
    ];
    static #MIN_RATIO = 0.15;
    static #MAX_RATIO = 0.85;
    static #SAVE_DELAY_MS = 300;
    /** settings.json is written once the wheel stops, not on every step */
    static #SCALE_SAVE_DELAY_MS = 500;
    static #OPERATION_ACTIONS = new Set([
        'rename',
        'properties',
        'newFile',
        'copy',
        'move',
        'newFolder',
        'delete',
        'attributes',
        'pack',
        'unpack',
    ]);
    static #DOUBLE_CLICK_MS = 500;
    static #EQUAL_RATIO = 0.5;
    static #MIN_FONT_SIZE = 6;
    static #MAX_FONT_SIZE = 48;
    static #FALLBACK_FONT_SIZE = 14;
    static #BASE_FONT_OFFSET = -2;

    #api;
    #icons;
    /** @type {HTMLElement} */
    #root;
    #listMenu = new ListContextMenu();
    #canReveal = false;
    /** @type {{ name: string, path: string }[]} */
    #workspaceFolders = [];
    /** @type {{ left: PanelView, right: PanelView } | null} */
    #panels = null;
    /** @type {'left' | 'right'} */
    #active = 'left';
    #ratio = FileManagerApp.#EQUAL_RATIO;
    /** @type {Settings} */
    #settings = { tableScale: 0, hideExtensionOnRename: true, unpackIntoSubfolder: false, packFormat: 'zip' };
    /** @type {ReturnType<typeof setTimeout> | null} */
    #scaleSaveTimer = null;
    /** @type {'win' | 'linux' | 'mac'} */
    #platformKind = 'linux';
    /** @type {DialogView} */
    #dialogs;
    /** @type {DragController} */
    #drag;
    /** @type {OperationsController} */
    #operations;
    #swapPending = false;
    /** @type {'first' | 'second'} */
    #leftIdentity = 'first';
    /** @type {{ side: 'left' | 'right' }[]} */
    #places = [];
    /** @type {ReturnType<typeof setTimeout> | null} */
    #saveTimer = null;
    /** @type {Array<Record<string, any>>} */
    #queuedMessages = [];

    /**
     * @param {{ postMessage(message: unknown): void, setState(state: unknown): void, getState(): unknown }} api
     * @param {string} nonce
     * @param {HTMLElement} root
     */
    constructor(api, nonce, root) {
        this.#api = api;
        this.#icons = new IconResolver(nonce);
        this.#root = root;
        this.#dialogs = new DialogView(document.body);
        this.#drag = new DragController(
            () => this.#panels,
            (side, names, target, move) => this.#operations.transferTo(side, names, target, move),
        );
        this.#operations = new OperationsController({
            post: (message) => this.#api.postMessage(message),
            panel: (side) => /** @type {{ left: PanelView, right: PanelView }} */(this.#panels)[side],
            platformKind: () => this.#platformKind,
            settings: () => this.#settings,
            updateSetting: (key, value) => this.#updateSetting(key, value),
        }, this.#dialogs, document.body);
    }

    start() {
        window.addEventListener('message', (event) => this.#onMessage(event.data));
        document.addEventListener('keydown', (event) => this.#onKeyDown(event));
        document.addEventListener('contextmenu', (event) => this.#onContextMenu(event));
        document.addEventListener('focusin', (event) => {
            const focused = event.target instanceof HTMLElement && event.target.matches('.viewport');
            this.#api.postMessage({ type: 'panelFocus', focused });
        });
        document.addEventListener('focusout', () => {
            this.#api.postMessage({ type: 'panelFocus', focused: false });
        });
        document.addEventListener('wheel', (event) => this.#onWheel(event), { passive: false });
        new MutationObserver(() => this.#rerenderIcons())
            .observe(document.body, { attributes: true, attributeFilter: ['class'] });
        this.#api.postMessage({ type: 'ready' });
    }

    /**
     * @param {any} message  posted by our own extension host
     */
    #onMessage(message) {
        if (message?.type === 'init') {
            Keys.setPlatform(message.platform.kind);
            I18n.set(message.strings ?? {});
            this.#settings = { ...this.#settings, ...message.settings };
            this.#operations.setTrashAvailable(message.capabilities?.trash === true);
            this.#canReveal = message.capabilities?.revealInOs === true;
            this.#init(message.platform, message.viewState ?? this.#api.getState());
            this.#panels?.left.setRevealAvailable(message.capabilities?.revealInOs === true);
            this.#panels?.right.setRevealAvailable(message.capabilities?.revealInOs === true);

            for (const queued of this.#queuedMessages.splice(0)) {
                this.#onMessage(queued);
            }

            return;
        }

        if (this.#operations.handleMessage(message)) {
            return;
        }

        if (message?.type === 'settings') {
            this.#settings = { ...this.#settings, ...message.settings };
            this.#applyFontSize();
            this.#applyVisibility();
            return;
        }

        if (message?.type === 'workspaceFolders' && this.#panels) {
            this.#workspaceFolders = message.folders;
            this.#panels.left.setWorkspaceFolders(message.folders);
            this.#panels.right.setWorkspaceFolders(message.folders);
            return;
        }

        if (message?.type === 'iconTheme') {
            this.#icons.setTheme(message.theme);
            this.#rerenderIcons();

            if (message.error) {
                this.#panels?.left.showError(message.error);
            }

            return;
        }

        if (!this.#panels) {
            this.#queuedMessages.push(message);
            return;
        }

        if (message?.type === 'panelsSwapped') {
            this.#onPanelsSwapped();
            return;
        }

        if (message?.type === 'action') {
            void this.#runAction(String(message.action));
            return;
        }

        /** @type {unknown} */
        const side = message?.side;
        const panel = side === 'left' || side === 'right' ? this.#panels[side] : null;

        if (!panel) {
            return;
        }

        switch (message.type) {
        case 'favorites':
            panel.setFavorites(message.entries);
            break;
        case 'history':
            this.#leftIdentity = message.leftIdentity;
            panel.setHistory(message.entries);
            this.#scheduleSave();
            break;
        case 'listing':
            this.#listMenu.close();
            panel.setListing(message);

            if (message.isNewFolder) {
                this.#scheduleSave();
            }

            break;
        case 'error':
            panel.showError(message.message);
            break;
        case 'folderSize':
            panel.setFolderSize(message);
            break;
        case 'folderSizesReset':
            panel.resetFolderSizes();
            break;
        case 'folderSizesCancelled':
            panel.folderSizesCancelled();
            break;
        case 'notice':
            panel.showLoading(message.message);
            break;
        }
    }

    /**
     * @param {{ kind: 'win' | 'linux' | 'mac', isWsl: boolean, home: string }} platform
     * @param {Partial<AppViewState> | null} viewState
     */
    #init(platform, viewState) {
        if (this.#panels) {
            return;
        }

        this.#root.innerHTML = '<div class="panes"><div class="panel-slot left"></div>'
            + '<div class="splitter"></div>'
            + '<div class="panel-slot right"></div></div>';
        this.#buildFunctionBar();
        const leftSlot = /** @type {HTMLElement} */ (this.#root.querySelector('.panel-slot.left'));
        const rightSlot = /** @type {HTMLElement} */ (this.#root.querySelector('.panel-slot.right'));
        this.#panels = {
            left: new PanelView(leftSlot, this.#callbacksFor('left'), this.#icons, platform),
            right: new PanelView(rightSlot, this.#callbacksFor('right'), this.#icons, platform),
        };
        this.#panels.left.applyViewState(viewState?.panels?.left);
        this.#panels.right.applyViewState(viewState?.panels?.right);

        if (typeof viewState?.ratio === 'number') {
            this.#ratio = Math.min(FileManagerApp.#MAX_RATIO, Math.max(FileManagerApp.#MIN_RATIO, viewState.ratio));
        }

        this.#applyRatio();
        this.#platformKind = platform.kind;
        this.#applyFontSize();
        this.#bindSplitter(/** @type {HTMLElement} */(this.#root.querySelector('.splitter')));
        this.#activate(viewState?.active === 'right' ? 'right' : 'left');
        this.#applyVisibility();
    }

    /**
     * Updates all controls while keeping keyboard actions enabled.
     */
    #applyVisibility() {
        const visibility = this.#settings.visibility ?? {};
        this.#panels?.left.setVisibility(visibility);
        this.#panels?.right.setVisibility(visibility);
        const bar = /** @type {HTMLElement | null} */ (this.#root.querySelector('.function-bar'));

        if (bar) {
            bar.hidden = visibility.functionBar === false;
        }
    }

    /**
     * Builds equal-width shortcuts for the active pane using the keyboard action handlers.
     */
    #buildFunctionBar() {
        const bar = document.createElement('div');
        bar.className = 'function-bar';

        for (const item of FileManagerApp.#FUNCTION_BUTTONS) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = `${item.key} • ${I18n.t(item.label)}`;
            button.title = `${item.key} • ${I18n.t(item.description)}`;
            button.addEventListener('mousedown', (event) => event.preventDefault());
            button.addEventListener('click', () => void this.#runAction(item.action));
            bar.appendChild(button);
        }

        this.#root.appendChild(bar);
    }

    /**
     * Callbacks of the panel created on `initialSide`; they follow it when the panels swap.
     * @param {'left' | 'right'} initialSide
     * @returns {PanelCallbacks}
     */
    #callbacksFor(initialSide) {
        const place = { side: initialSide };
        this.#places.push(place);
        const post = (/** @type {string} */ type, /** @type {Record<string, unknown>} */ fields = {}) => {
            this.#api.postMessage({ type, side: place.side, ...fields });
        };
        return {
            navigate: (path, focusName) => post('navigate', { path, focusName }),
            submitPath: (path) => post('submitPath', { path }),
            history: (path) => post('navigate', { path, fromHistory: true }),
            clearHistory: () => post('clearHistory'),
            addFavorite: () => post('addFavorite'),
            clearFavorites: () => post('clearFavorites'),
            neighbor: () => {
                const other = this.#panels?.[place.side === 'left' ? 'right' : 'left'];

                if (other?.path !== null && other?.path !== undefined) {
                    post('navigate', { path: other.path, focusName: null });
                }
            },
            openFile: (name, asFile = false) => post('openFile', { name, asFile }),
            pasteToTerminal: (name, pathKind) => post('pasteToTerminal', { name, pathKind }),
            openFolderInTerminal: () => post('terminalFolder'),
            countFolderSizes: (names) => post('countFolderSizes', { names }),
            cancelFolderSizes: () => post('cancelFolderSizes'),
            activate: () => this.#activate(place.side),
            operation: (action, modifiers) => this.#operations.run(action, place.side, modifiers),
            beginDrag: (names, event) => this.#drag.begin(place.side, names, event),
            revealInOs: (name) => post('revealInOs', { name }),
            openAsArchive: (name) => post('openAsArchive', { name }),
            help: () => void this.#showHelp(),
            viewStateChanged: () => this.#scheduleSave(),
        };
    }

    /**
     * Ctrl+U (⌘U on macOS): the panels trade places with everything in them; the active side stays where it was.
     * The host swaps first and answers with panelsSwapped, which ends up in #onPanelsSwapped.
     */
    #requestSwap() {
        if (this.#swapPending) {
            return;
        }

        this.#swapPending = true;
        this.#api.postMessage({ type: 'swapPanels' });
    }

    /**
     * A function key, sent by the extension host from its keybindings. Nothing happens while a dialog is open or
     * a text field has the focus.
     * @param {string} action
     */
    async #runAction(action) {
        if (!this.#panels || this.#dialogs.isOpen) {
            return;
        }

        if (document.activeElement?.closest('input, select, textarea')) {
            return;
        }

        const panel = this.#panels[this.#active];

        if (action === 'refresh') {
            if (document.activeElement?.matches('.viewport')) {
                this.#api.postMessage({ type: 'refresh', side: this.#active });
            }
        } else if (action === 'close') {
            this.#api.postMessage({ type: 'close' });
        } else if (action === 'help') {
            await this.#showHelp();
        } else if (action === 'edit') {
            panel.openCursorFileInEditor();
        } else if (action === 'terminalFolder') {
            if (!this.#listMenu.isOpen) {
                panel.openFolderInTerminal();
            }
        } else if (action === 'terminalAbsolutePath') {
            panel.pasteCursorToTerminal('absolute');
        } else if (action === 'deletePermanently') {
            this.#operations.run('delete', this.#active, { shiftKey: true });
        } else if (FileManagerApp.#OPERATION_ACTIONS.has(action)) {
            this.#operations.run(/** @type {OperationAction} */(action), this.#active, { shiftKey: false });
        }
    }

    #onPanelsSwapped() {
        this.#swapPending = false;

        if (!this.#panels) {
            return;
        }

        const { left, right } = this.#panels;
        this.#slot('left').appendChild(right.element);
        this.#slot('right').appendChild(left.element);
        this.#panels = { left: right, right: left };

        for (const place of this.#places) {
            place.side = place.side === 'left' ? 'right' : 'left';
        }

        this.#activate(this.#active);
        this.#scheduleSave();
    }

    /**
     * @param {'left' | 'right'} side
     */
    #activate(side) {
        if (!this.#panels) {
            return;
        }

        const changed = this.#active !== side;
        this.#active = side;
        this.#panels.left.setActive(side === 'left');
        this.#panels.right.setActive(side === 'right');

        if (changed) {
            this.#scheduleSave();
        }
    }

    /**
     * Preserves the native text input menu and routes breadcrumb and file list targets.
     * @param {MouseEvent} event
     */
    #onContextMenu(event) {
        const target = /** @type {HTMLElement} */ (event.target);

        if (target.closest('input[type="text"]')) {
            this.#listMenu.close();
            return;
        }

        event.preventDefault();
        this.#listMenu.close();

        if (!this.#panels || this.#dialogs.isOpen) {
            return;
        }

        const side = this.#panels.left.element.contains(target) ? 'left' : 'right';
        const panel = this.#panels[side];
        const crumb = target.closest('.breadcrumbs .crumb');

        if (crumb instanceof HTMLElement) {
            this.#showBreadcrumbMenu(event, panel, crumb.dataset.path);
            return;
        }

        if (!target.closest('.viewport')) {
            return;
        }

        const keyboard = event.button === -1 || (event.clientX === 0 && event.clientY === 0);
        const context = panel.contextTarget(target, keyboard);

        if (!context) {
            return;
        }

        this.#activate(side);
        const { kind, names, entries, path } = context;
        const self = kind !== 'entry';
        const titlePath = kind === 'parent' ? panel.path ?? path : path;
        const title = self ? `${kind === 'parent' ? '../' : ''}${Format.lastSegment(titlePath) || titlePath}`
            : names.length > 1 ? I18n.t('context.selected', { count: names.length }) : names[0];
        const separator = this.#platformKind === 'win' ? '\\' : '/';
        const paths = self ? [path] : names.map((name) => `${path.replace(/[\\/]$/, '')}${separator}${name}`);
        const normalize = (/** @type {string} */ value) => this.#platformKind === 'win'
            ? value.replace(/\\/g, '/').toLowerCase() : value;
        const workspace = this.#workspaceFolders.find((folder) => {
            const base = normalize(folder.path).replace(/\/$/, '');
            return normalize(path) === base || normalize(path).startsWith(`${base}/`);
        });
        const item = (/** @type {string} */ key, /** @type {(shift: boolean) => void} */ run) =>
            ({ label: I18n.t(key, { shift: 'Shift' }), run });
        const operation = (/** @type {OperationAction} */ action) => item(
            action === 'delete' ? 'button.delete' : `toolbar.${action}`, (shiftKey) => {
                if (!self) {
                    void this.#operations.run(action, side, { shiftKey });
                    return;
                }

                const name = Format.lastSegment(path) || path;
                const proxy = /** @type {PanelView} */ (/** @type {unknown} */ ({
                    canOperate: true, path, operationNames: [name], operationEntries: [],
                    cursorEntry: { name, isDir: true }, focus: () => panel.focus(),
                    focusEntry: () => panel.focus(), deselect: () => { },
                }));
                void this.#operations.runTarget(action, side, kind, proxy, { shiftKey });
            });
        const clipboard = (/** @type {string} */ key, /** @type {string[]} */ values) => item(key, () => {
            this.#api.postMessage({ type: 'copyContextText', text: values.join('\n') });
        });
        const writable = !panel.inArchive;
        const opening = [];

        if (!self && writable && entries.some((entry) => !entry.isDir)) {
            opening.push(item('functionBar.open', () => {
                for (const entry of entries.filter((entry) => !entry.isDir)) {
                    this.#api.postMessage({ type: 'openFile', side, name: entry.name, asFile: true });
                }
            }));
        }

        if (writable && !self && entries.length === 1 && !entries[0].isDir) {
            opening.push(item('toolbar.openAsArchive', () => this.#api.postMessage({
                type: 'openAsArchive', side, name: entries[0].name,
            })));
        }

        if (writable && this.#canReveal) {
            opening.push(item('toolbar.reveal', () => this.#api.postMessage({
                type: 'revealContext', side, contextTarget: self ? kind : undefined, names,
            })));
        }

        const copying = [clipboard('context.copyName', self ? [Format.lastSegment(path) || path] : names)];

        if (workspace && writable) {
            copying.push(clipboard('context.copyRelativePath', paths.map((value) =>
                value.slice(workspace.path.replace(/[\\/]$/, '').length).replace(/^[\\/]/, '') || '.')));
        }

        copying.push(clipboard('context.copyFullPath', paths));

        if (writable) {
            copying.push(item('context.goToTerminal', () => this.#api.postMessage({
                type: 'terminalContext', side, contextTarget: self ? kind : undefined, names,
            })));
        }

        const root = self && (path === '/' || /^[a-z]:[\\/]?$/i.test(path));
        const changing = writable && !root ? [operation('copy'), operation('move')] : [];

        if (writable && !root) {
            changing.push(operation('rename'));
        }

        if (writable && !root) {
            changing.push(operation('delete'));
        }

        const archives = [];

        if (writable && !self && entries.length > 0 && entries.every((entry) =>
            !entry.isDir && /\.(zip|tar\.gz|tgz|tar)$/i.test(entry.name))) {
            archives.push(operation('unpack'));
        }

        if (writable && !root) {
            archives.push(operation('pack'));
        } else if (panel.inArchive) {
            archives.push(item('toolbar.test', () => void this.#operations.testCurrentArchive(side)));
        }

        const details = writable ? [operation('properties')] : [];

        if (writable && (self || names.length === 1)) {
            details.unshift(operation('attributes'));
        }

        if (panel.inArchive) {
            changing.push(operation('copy'), operation('delete'));
        }

        const creation = writable ? [operation('newFolder'), operation('newFile')] : [operation('newFolder')];
        this.#listMenu.show(
            event,
            title,
            [opening, copying, changing, archives, creation, details],
            () => panel.focus()
        );
    }

    /**
     * @param {MouseEvent} event
     * @param {PanelView} panel
     * @param {string | undefined} crumbPath
     */
    #showBreadcrumbMenu(event, panel, crumbPath) {
        const fullPath = panel.path;

        if (!fullPath || !crumbPath || !Format.pathSegments(fullPath, this.#platformKind)
            .some((segment) => segment.path === crumbPath)) {
            return;
        }

        const copyPath = (/** @type {string} */ key, /** @type {string} */ text) => ({
            label: I18n.t(key),
            run: () => this.#api.postMessage({ type: 'copyContextText', text }),
        });
        const items = [copyPath('context.copyFullPath', fullPath)];

        if (crumbPath !== fullPath) {
            items.unshift(copyPath('context.copyBreadcrumbPath', crumbPath));
        }

        this.#listMenu.show(event, crumbPath, [items], () => panel.focus());
    }

    /**
     * @param {KeyboardEvent} event
     */
    #onKeyDown(event) {
        if (this.#listMenu.isOpen) {
            return;
        }

        if (!this.#panels || this.#dialogs.isOpen) {
            return;
        }

        const target = /** @type {HTMLElement} */ (event.target);

        if (target.closest('input, select, textarea')) {
            return;
        }

        if (event.code === 'KeyU' && Keys.command(event) && !event.shiftKey && !event.altKey && !Keys.unused(event)) {
            event.preventDefault();
            this.#requestSwap();
            return;
        }

        if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
            event.preventDefault();
            this.#activate(this.#active === 'left' ? 'right' : 'left');
            return;
        }

        if (this.#panels[this.#active].handleKey(event)) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    /**
     * @param {HTMLElement} splitter
     */
    #bindSplitter(splitter) {
        let lastPointerDownAt = 0;
        splitter.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) {
                return;
            }

            event.preventDefault();
            const now = Date.now();

            if (now - lastPointerDownAt <= FileManagerApp.#DOUBLE_CLICK_MS) {
                lastPointerDownAt = 0;
                this.#ratio = FileManagerApp.#EQUAL_RATIO;
                this.#applyRatio();
                this.#scheduleSave();
                return;
            }

            lastPointerDownAt = now;
            splitter.setPointerCapture(event.pointerId);
            splitter.classList.add('dragging');
        });
        splitter.addEventListener('pointermove', (event) => {
            if (!splitter.hasPointerCapture(event.pointerId)) {
                return;
            }

            const left = this.#slot('left').getBoundingClientRect();
            const right = this.#slot('right').getBoundingClientRect();
            const splitterWidth = splitter.getBoundingClientRect().width;
            const available = right.right - left.left - splitterWidth;
            const ratio = (event.clientX - left.left - splitterWidth / 2) / available;
            this.#ratio = Math.min(FileManagerApp.#MAX_RATIO, Math.max(FileManagerApp.#MIN_RATIO, ratio));
            this.#applyRatio();
        });
        const finish = (/** @type {PointerEvent} */ event) => {
            if (splitter.hasPointerCapture(event.pointerId)) {
                splitter.releasePointerCapture(event.pointerId);
            }

            splitter.classList.remove('dragging');
            this.#scheduleSave();
        };
        splitter.addEventListener('pointerup', finish);
        splitter.addEventListener('pointercancel', finish);
    }

    async #showHelp() {
        if (this.#dialogs.isOpen) {
            return;
        }

        await this.#dialogs.show({
            title: I18n.t('dialog.help'),
            body: HelpView.element(),
            buttons: [{ action: 'close', label: I18n.t('button.close'), primary: true }],
            cancelAction: 'close',
        });
        this.#panels?.[this.#active].focus();
    }

    /**
     * A choice made in the panel saved to the user settings; this window applies it at once, the others when
     * VS Code reports the change.
     * @param {keyof Settings} key
     * @param {unknown} value
     */
    #updateSetting(key, value) {
        this.#settings = { ...this.#settings, [key]: value };
        this.#api.postMessage({ type: 'updateSetting', key, value });
    }

    /**
     * Ctrl+wheel (⌘+wheel on macOS) scales the tables, one pixel of font size per step, as it does in the editor.
     * @param {WheelEvent} event
     */
    #onWheel(event) {
        if (!this.#panels || !Keys.command(event) || event.shiftKey || event.altKey || Keys.unused(event)) {
            return;
        }

        event.preventDefault();
        const delta = event.deltaY;

        if (delta === 0) {
            return;
        }

        const editorFontSize = getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-font-size');
        const baseSize = parseFloat(editorFontSize) || FileManagerApp.#FALLBACK_FONT_SIZE;
        const next = this.#settings.tableScale + (delta < 0 ? 1 : -1);
        const size = baseSize + FileManagerApp.#BASE_FONT_OFFSET + next;

        if (size < FileManagerApp.#MIN_FONT_SIZE || size > FileManagerApp.#MAX_FONT_SIZE) {
            return;
        }

        this.#settings = { ...this.#settings, tableScale: next };
        this.#applyFontSize();

        if (this.#scaleSaveTimer) {
            clearTimeout(this.#scaleSaveTimer);
        }

        this.#scaleSaveTimer = setTimeout(() => {
            this.#scaleSaveTimer = null;
            this.#updateSetting('tableScale', this.#settings.tableScale);
        }, FileManagerApp.#SCALE_SAVE_DELAY_MS);
    }

    #applyFontSize() {
        document.documentElement.style.setProperty(
            '--table-font-size',
            `calc(var(--vscode-editor-font-size) + ${FileManagerApp.#BASE_FONT_OFFSET + this.#settings.tableScale}px)`,
        );
        this.#panels?.left.updateScale();
        this.#panels?.right.updateScale();
    }

    /**
     * The ratio shares the width without the splitter, so 0.5 gives both panels exactly the same width.
     */
    #applyRatio() {
        this.#slot('left').style.flexBasis = `calc((100% - var(--splitter-width)) * ${this.#ratio})`;
    }

    /**
     * @param {'left' | 'right'} side
     * @returns {HTMLElement}
     */
    #slot(side) {
        return /** @type {HTMLElement} */ (this.#root.querySelector(`.panel-slot.${side}`));
    }

    #rerenderIcons() {
        this.#panels?.left.rerenderIcons();
        this.#panels?.right.rerenderIcons();
    }

    #scheduleSave() {
        if (this.#saveTimer) {
            clearTimeout(this.#saveTimer);
        }

        this.#saveTimer = setTimeout(() => {
            this.#saveTimer = null;

            if (!this.#panels) {
                return;
            }

            /** @type {AppViewState} */
            const state = {
                leftIdentity: this.#leftIdentity,
                ratio: this.#ratio,
                active: this.#active,
                panels: { left: this.#panels.left.viewState, right: this.#panels.right.viewState },
                paths: { left: this.#panels.left.path, right: this.#panels.right.path },
            };
            this.#api.setState(state);
            this.#api.postMessage({ type: 'saveViewState', state });
        }, FileManagerApp.#SAVE_DELAY_MS);
    }
}
