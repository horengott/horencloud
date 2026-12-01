import { listFolders, updateFolder } from "../api/folders.js";
import { updateFile } from "../api/files.js";
import { showToast } from "./notifications.js";


export function openMovePicker({
    items,
    onMoved = async () => {},
}) {
    if (!Array.isArray(items) || items.length === 0) {
        showToast("no hay elementos seleccionados");
        return;
    }

    const selectedFolders = new Set(
        items
            .filter(item => item.type === "folder")
            .map(item => item.id)
    );

    const path = [];

    let currentFolders = [];
    let requestVersion = 0;
    let busy = false;
    let closed = false;

    const overlay = document.createElement("section");

    overlay.className = "move-picker-overlay";

    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Mover elementos");

    overlay.innerHTML = `
        <header class="move-picker-header">

            <button
                type="button"
                class="move-picker-back"
                aria-label="Volver a la carpeta anterior"
            >
                ‹
            </button>

            <div class="move-picker-heading">
                <p class="eyebrow">ORGANIZACIÓN</p>
                <h1>Mover a</h1>
            </div>

            <button
                type="button"
                class="move-picker-close"
                aria-label="Cerrar"
            >
                ×
            </button>

        </header>


        <main class="move-picker-main">

            <div
                class="move-picker-breadcrumbs"
                aria-label="Destino actual"
            ></div>

            <div class="move-picker-description">
                Selecciona la carpeta de destino.
            </div>

            <div class="move-picker-folders"></div>

            <div
                class="move-picker-error"
                role="alert"
                hidden
            ></div>

        </main>


        <footer class="move-picker-footer">

            <div class="move-picker-current-destination">
                <span>DESTINO</span>
                <strong data-destination-name>Galería</strong>
            </div>

            <button
                type="button"
                class="move-picker-confirm"
            >
                <span>Mover aquí</span>
                <span>↗</span>
            </button>

        </footer>
    `;

    document.body.appendChild(overlay);

    const backButton = overlay.querySelector(".move-picker-back");
    const closeButton = overlay.querySelector(".move-picker-close");

    const breadcrumbsElement = overlay.querySelector(
        ".move-picker-breadcrumbs"
    );

    const foldersElement = overlay.querySelector(
        ".move-picker-folders"
    );

    const errorElement = overlay.querySelector(
        ".move-picker-error"
    );

    const destinationName = overlay.querySelector(
        "[data-destination-name]"
    );

    const confirmButton = overlay.querySelector(
        ".move-picker-confirm"
    );


    function getCurrentFolderId() {
        return path.at(-1)?.id ?? null;
    }


    function getCurrentFolderName() {
        return path.at(-1)?.name ?? "Galería";
    }


    function isAlreadyInDestination(item) {
        const currentId = getCurrentFolderId();

        if (item.type === "folder") {
            return item.parent_id === currentId;
        }

        return item.folder_id === currentId;
    }


    function updateControls() {
        const targetId = getCurrentFolderId();

        const targetIsSelectedFolder =
            targetId !== null && selectedFolders.has(targetId);

        const allAlreadyThere = items.every(
            isAlreadyInDestination
        );

        confirmButton.disabled =
            busy ||
            targetIsSelectedFolder ||
            allAlreadyThere;

        backButton.disabled = busy || path.length === 0;

        destinationName.textContent = getCurrentFolderName();

        const count = items.length;

        confirmButton.querySelector("span:first-child").textContent =
            busy
                ? "moviendo..."
                : allAlreadyThere
                    ? "ya están aquí"
                    : `mover ${count === 1 ? "" : `${count} elementos`} aquí`;
    }


    function showError(message) {
        errorElement.textContent = message;
        errorElement.hidden = false;
    }


    function renderBreadcrumbs() {
        breadcrumbsElement.replaceChildren();

        const rootButton = document.createElement("button");

        rootButton.type = "button";
        rootButton.className = "move-picker-crumb";
        rootButton.textContent = "Galería";

        rootButton.addEventListener("click", () => {
            path.length = 0;
            void renderCurrentFolder();
        });

        breadcrumbsElement.appendChild(rootButton);

        path.forEach((folder, index) => {
            const separator = document.createElement("span");

            separator.className = "move-picker-separator";
            separator.textContent = "/";

            const button = document.createElement("button");

            button.type = "button";
            button.className = "move-picker-crumb";
            button.textContent = folder.name;

            if (index === path.length - 1) {
                button.classList.add("is-current");
                button.disabled = true;
            } else {
                button.addEventListener("click", () => {
                    path.splice(index + 1);
                    void renderCurrentFolder();
                });
            }

            breadcrumbsElement.append(separator, button);
        });
    }


    function createFolderRow(folder) {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "move-picker-folder";

        const isSelectedFolder = selectedFolders.has(folder.id);

        button.disabled = busy || isSelectedFolder;

        const icon = document.createElement("span");
        icon.className = "move-picker-folder-icon";
        icon.textContent = "▱";

        const information = document.createElement("span");
        information.className = "move-picker-folder-information";

        const name = document.createElement("strong");
        name.textContent = folder.name;

        const description = document.createElement("small");
        description.textContent = isSelectedFolder
            ? "No puedes entrar en una carpeta que estás moviendo"
            : "Abrir carpeta";

        information.append(name, description);

        const arrow = document.createElement("span");
        arrow.className = "move-picker-folder-arrow";
        arrow.textContent = isSelectedFolder ? "—" : "›";

        button.append(icon, information, arrow);

        button.addEventListener("click", () => {
            if (button.disabled) return;

            path.push({
                id: folder.id,
                name: folder.name,
            });

            void renderCurrentFolder();
        });

        return button;
    }


    async function renderCurrentFolder() {
        const version = ++requestVersion;

        foldersElement.replaceChildren();

        errorElement.hidden = true;

        const loading = document.createElement("p");

        loading.className = "move-picker-loading";
        loading.textContent = "Cargando carpetas...";

        foldersElement.appendChild(loading);

        renderBreadcrumbs();
        updateControls();

        try {
            currentFolders = await listFolders(getCurrentFolderId());

            if (closed || version !== requestVersion) return;

            foldersElement.replaceChildren();

            if (currentFolders.length === 0) {
                const empty = document.createElement("div");

                empty.className = "move-picker-empty";
                empty.textContent = path.length === 0
                    ? "No tienes carpetas en la raíz."
                    : "Esta carpeta no contiene subcarpetas.";

                foldersElement.appendChild(empty);

            } else {
                const fragment = document.createDocumentFragment();

                for (const folder of currentFolders) {
                    fragment.appendChild(
                        createFolderRow(folder)
                    );
                }

                foldersElement.appendChild(fragment);
            }

        } catch (error) {
            if (closed || version !== requestVersion) return;

            console.error("cant load destination folders:", error);

            foldersElement.replaceChildren();

            showError(
                error.message || "no se han podido cargar las carpetas"
            );

        } finally {
            if (!closed && version === requestVersion) {
                updateControls();
            }
        }
    }


    async function moveSelectedItems() {
        if (busy || closed) return;

        const destinationId = getCurrentFolderId();

        if (
            destinationId !== null &&
            selectedFolders.has(destinationId)
        ) {
            showError("no se puede mover una carpeta dentro de si misma");
            return;
        }

        const itemsToMove = items.filter(
            item => !isAlreadyInDestination(item)
        );

        if (itemsToMove.length === 0) {
            showToast("elementos ya están en esta ubicación");
            return;
        }

        busy = true;

        errorElement.hidden = true;
        updateControls();

        const failures = [];
        let movedCount = 0;

        try {
            for (const item of itemsToMove) {
                try {
                    if (item.type === "folder") {
                        await updateFolder(item.id, {
                            parent_id: destinationId,
                        });

                    } else if (item.type === "file") {
                        await updateFile(item.id, {
                            folder_id: destinationId,
                        });

                    } else {
                        throw new Error("tipo de elemento desconocido");
                    }

                    movedCount++;

                } catch (error) {
                    console.error(
                        `Could not move ${item.name}:`,
                        error
                    );

                    failures.push({
                        name: item.name,
                        message: error.message,
                    });
                }
            }

        } finally {
            busy = false;
        }

        if (movedCount > 0) {
            close();

            try {
                await onMoved();

            } catch (error) {
                console.error("gallery refresh failed:", error);
            }

            if (failures.length === 0) {
                showToast(
                    movedCount === 1
                        ? "elemento movido correctamente"
                        : `${movedCount} elementos movidos correctamente`
                );

            } else {
                showToast(
                    `${movedCount} movidos; ${failures.length} no se ha podido mover`,
                    4500
                );

                console.warn("move errors:", failures);
            }

            return;
        }

        updateControls();

        const firstFailure = failures[0];

        showError(
            firstFailure?.message ||
            "no se ha podido mover elementos"
        );
    }


    backButton.addEventListener("click", () => {
        if (busy || path.length === 0) return;

        path.pop();

        void renderCurrentFolder();
    });


    function close() {
        if (closed || busy) return;

        closed = true;
        requestVersion++;

        document.removeEventListener("keydown", handleEscape);

        overlay.remove();
    }


    function handleEscape(event) {
        if (event.key === "Escape") {
            close();
        }
    }


    closeButton.addEventListener("click", close);

    confirmButton.addEventListener(
        "click",
        () => {
            void moveSelectedItems();
        }
    );

    document.addEventListener("keydown", handleEscape);


    void renderCurrentFolder();

    return {
        close,
    };
}