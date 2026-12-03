import { listFolders, createFolder, updateFolder } from "../api/folders.js";
import { updateFile } from "../api/files.js";
import { getCachedPreviewUrl } from "../services/gallery.js";
import { showToast } from "./notifications.js";

export function openMovePicker({ items, onMoved = async () => {} }) {
    const selectedFolderIds = new Set(
        items.filter(item => item.type === "folder").map(item => item.id)
    );

    let path = [];
    let currentFolders = [];
    let requestVersion = 0;
    let busy = false;
    let closed = false;

    const overlay = document.createElement("div");
    overlay.className = "move-picker-overlay";

    overlay.innerHTML = `
        <div class="move-picker-dialog">
            <div class="move-picker-header">
                <div class="move-picker-header-top">
                    <button class="move-picker-back" type="button" hidden>←</button>
                    <h2>Mover a</h2>
                    <button class="move-picker-close" type="button">×</button>
                </div>
                <div class="move-picker-breadcrumbs"></div>
            </div>
            <div class="move-picker-list"></div>
            <div class="move-picker-footer">
                <button class="move-picker-cancel" type="button">Cancelar</button>
                <button class="move-picker-confirm" type="button">Mover aquí</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const dialog = overlay.querySelector(".move-picker-dialog");
    const backButton = overlay.querySelector(".move-picker-back");
    const closeButton = overlay.querySelector(".move-picker-close");
    const breadcrumbs = overlay.querySelector(".move-picker-breadcrumbs");
    const folderList = overlay.querySelector(".move-picker-list");
    const cancelButton = overlay.querySelector(".move-picker-cancel");
    const confirmButton = overlay.querySelector(".move-picker-confirm");

    const createButton = document.createElement("button");
    createButton.className = "move-picker-create-button";
    createButton.type = "button";
    createButton.innerHTML = `<span>+</span><span>Nueva carpeta</span>`;
    createButton.hidden = true;
    dialog.appendChild(createButton);

    const createBackdrop = document.createElement("div");
    createBackdrop.className = "move-picker-create-backdrop";
    createBackdrop.hidden = true;

    createBackdrop.innerHTML = `
        <div class="move-picker-create-dialog">
            <h2>Nueva carpeta</h2>
            <form class="move-picker-create-form">
                <label for="move-picker-folder-name">Nombre</label>
                <input
                    id="move-picker-folder-name"
                    type="text"
                    maxlength="100"
                    placeholder="Nombre de carpeta"
                    autocomplete="off"
                    required
                >
                <p class="move-picker-create-error" hidden></p>
                <div class="move-picker-create-actions">
                    <button class="move-picker-create-cancel" type="button">Cancelar</button>
                    <button class="move-picker-create-submit" type="submit">Crear carpeta</button>
                </div>
            </form>
        </div>
    `;

    dialog.appendChild(createBackdrop);

    const createForm = createBackdrop.querySelector("form");
    const createInput = createForm.querySelector("input");
    const createError = createForm.querySelector(".move-picker-create-error");
    const createCancelButton = createForm.querySelector(".move-picker-create-cancel");
    const createSubmitButton = createForm.querySelector(".move-picker-create-submit");

    function getCurrentFolderId() {
        return path.length ? path[path.length - 1].id : null;
    }

    function close() {
        if (closed) return;

        closed = true;
        requestVersion++;
        document.removeEventListener("keydown", handleKeydown);
        overlay.remove();
    }

    function handleKeydown(event) {
        if (event.key === "Escape") {
            if (!createBackdrop.hidden) {
                closeCreateDialog();
                return;
            }

            close();
        }
    }

    function createFolderRow(folder) {
        const row = document.createElement("button");
        row.className = "move-picker-folder-row";
        row.type = "button";

        const cover = document.createElement("div");
        cover.className = "move-picker-folder-cover";

        const image = document.createElement("img");
        image.alt = "";
        image.hidden = true;

        const icon = document.createElement("span");
        icon.className = "move-picker-folder-icon";
        icon.textContent = "▱";

        cover.append(image, icon);

        const name = document.createElement("span");
        name.className = "move-picker-folder-name";
        name.textContent = folder.name;

        const arrow = document.createElement("span");
        arrow.className = "move-picker-folder-arrow";
        arrow.textContent = "›";

        row.append(cover, name, arrow);

        if (folder.cover_file_id) {
            image.addEventListener("load", () => {
                image.hidden = false;
                icon.hidden = true;
            });

            image.addEventListener("error", () => {
                image.hidden = true;
                icon.hidden = false;
            });

            getCachedPreviewUrl(folder.cover_file_id)
                .then(url => {
                    if (!url || closed || !image.isConnected) return;

                    image.src = url;

                    if (image.complete && image.naturalWidth > 0) {
                        image.hidden = false;
                        icon.hidden = true;
                    }
                })
                .catch(() => {
                    image.hidden = true;
                    icon.hidden = false;
                });
        }

        row.addEventListener("click", () => {
            if (busy || closed) return;

            path.push({
                id: folder.id,
                name: folder.name
            });

            renderCurrentFolder();
        });

        return row;
    }

    function renderBreadcrumbs() {
        breadcrumbs.replaceChildren();

        const root = document.createElement("button");
        root.type = "button";
        root.className = "move-picker-breadcrumb";
        root.textContent = "Mi nube";

        root.addEventListener("click", () => {
            if (busy) return;
            path = [];
            renderCurrentFolder();
        });

        breadcrumbs.appendChild(root);

        path.forEach((folder, index) => {
            const separator = document.createElement("span");
            separator.className = "move-picker-breadcrumb-separator";
            separator.textContent = "/";
            breadcrumbs.appendChild(separator);

            const button = document.createElement("button");
            button.type = "button";
            button.className = "move-picker-breadcrumb";
            button.textContent = folder.name;

            button.addEventListener("click", () => {
                if (busy) return;
                path = path.slice(0, index + 1);
                renderCurrentFolder();
            });

            breadcrumbs.appendChild(button);
        });
    }

    async function renderCurrentFolder() {
        const version = ++requestVersion;

        backButton.hidden = path.length === 0;
        createButton.hidden = path.length === 0;
        confirmButton.disabled = busy;

        renderBreadcrumbs();

        folderList.replaceChildren();

        const loading = document.createElement("div");
        loading.className = "move-picker-empty";
        loading.textContent = "Cargando carpetas...";
        folderList.appendChild(loading);

        try {
            const folders = await listFolders(getCurrentFolderId());

            if (closed || version !== requestVersion) return;

            currentFolders = folders.filter(
                folder => !selectedFolderIds.has(folder.id)
            );

            folderList.replaceChildren();

            if (!currentFolders.length) {
                const empty = document.createElement("div");
                empty.className = "move-picker-empty";
                empty.textContent = "No hay carpetas aquí";
                folderList.appendChild(empty);
            } else {
                currentFolders.forEach(folder => {
                    folderList.appendChild(createFolderRow(folder));
                });
            }
        } catch (error) {
            if (closed || version !== requestVersion) return;

            folderList.replaceChildren();

            const message = document.createElement("div");
            message.className = "move-picker-empty";
            message.textContent = "No se han podido cargar las carpetas";
            folderList.appendChild(message);
        }
    }

    function openCreateDialog() {
        if (busy || closed) return;

        createInput.value = "";
        createError.hidden = true;
        createError.textContent = "";
        createBackdrop.hidden = false;
        createInput.focus();
    }

    function closeCreateDialog() {
        createBackdrop.hidden = true;
    }

    async function handleCreateFolder(event) {
        event.preventDefault();

        const name = createInput.value.trim();

        if (!name || busy) return;

        busy = true;
        createSubmitButton.disabled = true;
        createCancelButton.disabled = true;
        createInput.disabled = true;
        createError.hidden = true;

        try {
            await createFolder(name, getCurrentFolderId());

            closeCreateDialog();
            showToast("carpeta creada");
            await renderCurrentFolder();
        } catch (error) {
            createError.textContent =
                error.message || "No se ha podido crear carpeta";
            createError.hidden = false;
        } finally {
            busy = false;
            createSubmitButton.disabled = false;
            createCancelButton.disabled = false;
            createInput.disabled = false;
        }
    }

    async function moveItems() {
        if (busy || closed) return;

        const destinationId = getCurrentFolderId();

        busy = true;
        confirmButton.disabled = true;
        cancelButton.disabled = true;
        closeButton.disabled = true;
        backButton.disabled = true;
        createButton.disabled = true;

        confirmButton.textContent = "Moviendo...";

        const failedItems = [];

        for (const item of items) {
            try {
                if (item.type === "folder") {
                    await updateFolder(item.id, {
                        parent_id: destinationId
                    });
                } else {
                    await updateFile(item.id, {
                        folder_id: destinationId
                    });
                }
            } catch (error) {
                failedItems.push(item);
            }
        }

        close();

        if (failedItems.length === 0) {
            showToast("elementos movidos");
        } else if (failedItems.length === items.length) {
            showToast("no se han podido mover elementos");
        } else {
            showToast("algunos elementos no se han podido mover");
        }

        await onMoved();
    }

    backButton.addEventListener("click", () => {
        if (busy || !path.length) return;

        path.pop();
        renderCurrentFolder();
    });

    closeButton.addEventListener("click", close);
    cancelButton.addEventListener("click", close);
    confirmButton.addEventListener("click", moveItems);
    createButton.addEventListener("click", openCreateDialog);
    createCancelButton.addEventListener("click", closeCreateDialog);
    createForm.addEventListener("submit", handleCreateFolder);

    createBackdrop.addEventListener("click", event => {
        if (event.target === createBackdrop) {
            closeCreateDialog();
        }
    });

    overlay.addEventListener("click", event => {
        if (event.target === overlay) {
            close();
        }
    });

    document.addEventListener("keydown", handleKeydown);

    renderCurrentFolder();

    return { close };
}
