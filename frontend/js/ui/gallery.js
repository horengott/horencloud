import { loadGalleryContents } from "../services/gallery.js";

import { renderFolderCards } from "./folders.js";
import { renderFileCards } from "./files.js";

import { initializeAddMenu } from "./addMenu.js";
import { initializeContextMenu } from "./contextMenu.js";
import { initializeSelection } from "./selection.js";

import { showToast } from "./notifications.js";
import { openImageViewer } from "./viewer.js";
import { openPdfViewer } from "./pdfViewer.js";

import { openMovePicker } from "./movePicker.js";

import { openFolderEditor } from "./folderEditor.js";
import { openDeleteConfirmation } from "./deleteConfirmation.js";

let renderVersion = 0;


export async function renderGallery(
    root,
    {
        backendUser,
        telegramUser,
        folderId = null,
        breadcrumbs = [],
        onNavigateFolder,
        onNavigateBreadcrumb,
        onRefresh = async () => {},
    }
) {
    const currentVersion = ++renderVersion;

    root.innerHTML = `
        <section class="gallery-loading">
            <span class="loading-indicator"></span>
            <p>Preparando tu galería...</p>
        </section>
    `;

    let contents;

    try {
        contents = await loadGalleryContents(folderId, {progressive: true});

    } catch (error) {
        console.error("Could not load gallery:", error);

        if (currentVersion !== renderVersion) return;

        root.innerHTML = `
            <section class="gallery-loading">
                <h2>No se pudo cargar la galería</h2>

                <p>
                    Comprueba tu conexión e inténtalo de nuevo.
                </p>

                <button type="button" class="retry-button">
                    Reintentar
                </button>
            </section>
        `;

        root.querySelector(".retry-button").addEventListener(
            "click",
            () => {
                void renderGallery(root, {
                    backendUser,
                    telegramUser,
                    folderId,
                    breadcrumbs,
                    onNavigateFolder,
                    onNavigateBreadcrumb,
                    onRefresh,
                });
            }
        );

        return;
    }

    if (currentVersion !== renderVersion) return;


    root.innerHTML = `
        <section class="gallery-screen">

            <header class="gallery-header">

                <div class="gallery-greeting">
                    <p class="eyebrow">TU ESPACIO PERSONAL</p>

                    <h1>
                        Hola,
                        <span data-first-name></span>
                    </h1>

                    <p class="gallery-subtitle">
                        Tus recuerdos, siempre contigo.
                    </p>
                </div>

                <div class="profile-avatar">
                    <img
                        data-profile-photo
                        alt="Foto de perfil"
                        hidden
                    >

                    <span data-profile-initial></span>
                </div>

            </header>


            <nav
                class="gallery-breadcrumbs"
                aria-label="Ruta de navegación"
            ></nav>


            <main class="gallery-content">

                <section
                    class="gallery-section folders-section"
                    data-folders-section
                >
                    <div class="section-heading">
                        <div>
                            <p class="eyebrow">ORGANIZA TU ESPACIO</p>
                            <h2>Carpetas</h2>
                        </div>
                    </div>

                    <div
                        class="folders-grid"
                        data-folders-grid
                    ></div>
                </section>


                <section
                    class="gallery-section files-section"
                    data-files-section
                >
                    <div class="section-heading">
                        <div>
                            <p class="eyebrow">TUS ARCHIVOS</p>
                            <h2>Recuerdos</h2>
                        </div>
                    </div>

                    <div
                        class="files-grid"
                        data-files-grid
                    ></div>
                </section>


                <section
                    class="gallery-empty-state"
                    data-empty-state
                    hidden
                >
                    <div class="empty-state-icon">✳</div>

                    <h3 data-empty-title></h3>

                    <p data-empty-description></p>
                </section>

            </main>


            <!-- Floating add button -->
            <button
                type="button"
                class="add-button"
                aria-expanded="false"
                aria-controls="add-menu"
            >
                <span class="add-button-icon">+</span>
                <span>Añadir</span>
            </button>


            <!-- Selection toolbar -->
            <div class="selection-toolbar" hidden>

                <div class="selection-toolbar-heading">
                    <span class="selection-count">
                        0 seleccionados
                    </span>
                </div>

                <div class="selection-toolbar-actions">

                    <button
                        type="button"
                        class="selection-action-button"
                        data-selection-action="move"
                        disabled
                    >
                        <span>↗</span>
                        <span>Mover</span>
                    </button>

                    <button
                        type="button"
                        class="selection-action-button is-destructive"
                        data-selection-action="delete"
                        disabled
                    >
                        <span>🗑</span>
                        <span>Eliminar</span>
                    </button>

                    <button
                        type="button"
                        class="selection-cancel-button"
                        data-selection-action="cancel"
                        aria-label="Cancelar selección"
                    >
                        ×
                    </button>

                </div>

            </div>


            <!-- Add menu backdrop -->
            <button
                type="button"
                class="add-menu-backdrop"
                aria-label="Cerrar menú"
                tabindex="-1"
            ></button>


            <!-- Add menu -->
            <section
                class="add-menu-sheet"
                id="add-menu"
                role="dialog"
                aria-modal="true"
                aria-label="Añadir contenido"
                aria-hidden="true"
            >

                <div class="add-menu-handle"></div>

                <p class="eyebrow">NUEVO CONTENIDO</p>

                <h2>¿Qué quieres añadir?</h2>

                <button
                    type="button"
                    class="add-menu-option"
                    data-action="create-folder"
                >
                    <span class="add-option-icon">▱</span>

                    <span class="add-option-text">
                        <strong>Crear carpeta</strong>
                        <small>Organiza tus archivos</small>
                    </span>

                    <span class="add-option-arrow">›</span>
                </button>

                <button
                    type="button"
                    class="add-menu-option"
                    data-action="upload-file"
                >
                    <span class="add-option-icon">↑</span>

                    <span class="add-option-text">
                        <strong>Subir archivo</strong>
                        <small>Fotos, vídeos y documentos</small>
                    </span>

                    <span class="add-option-arrow">›</span>
                </button>

            </section>

        </section>
    `;


    const galleryScreen = root.querySelector(".gallery-screen");

    const firstName =
        backendUser?.first_name ||
        telegramUser?.first_name ||
        "amigo";

    const photoUrl = telegramUser?.photo_url || null;

    const nameElement = root.querySelector("[data-first-name]");
    const photoElement = root.querySelector("[data-profile-photo]");
    const initialElement = root.querySelector("[data-profile-initial]");

    nameElement.textContent = firstName;

    initialElement.textContent = firstName
        .charAt(0)
        .toUpperCase();

    if (photoUrl) {
        photoElement.src = photoUrl;

        photoElement.addEventListener("load", () => {
            photoElement.hidden = false;
            initialElement.hidden = true;
        });

        photoElement.addEventListener("error", () => {
            photoElement.hidden = true;
            initialElement.hidden = false;
        });
    }


    function resolveCardItem(card) {
        const folderIdFromCard = card.dataset.folderId;

        if (folderIdFromCard) {
            const folder = contents.folders.find(
                item => item.id === folderIdFromCard
            );

            return folder
                ? { ...folder, type: "folder" }
                : null;
        }

        const fileIdFromCard = card.dataset.fileId;

        if (fileIdFromCard) {
            const file = contents.files.find(
                item => item.id === fileIdFromCard
            );

            return file
                ? { ...file, type: "file" }
                : null;
        }

        return null;
    }


    const breadcrumbsElement = root.querySelector(
        ".gallery-breadcrumbs"
    );

    const rootCrumb = document.createElement("button");

    rootCrumb.type = "button";
    rootCrumb.className = "breadcrumb-item";
    rootCrumb.textContent = "Galería";

    rootCrumb.addEventListener("click", () => {
        void onNavigateBreadcrumb(-1);
    });

    breadcrumbsElement.appendChild(rootCrumb);

    breadcrumbs.forEach((folder, index) => {
        const separator = document.createElement("span");

        separator.className = "breadcrumb-separator";
        separator.textContent = "/";

        const crumb = document.createElement("button");

        crumb.type = "button";
        crumb.className = "breadcrumb-item";
        crumb.textContent = folder.name;

        if (index === breadcrumbs.length - 1) {
            crumb.classList.add("is-current");
            crumb.disabled = true;

        } else {
            crumb.addEventListener("click", () => {
                void onNavigateBreadcrumb(index);
            });
        }

        breadcrumbsElement.append(separator, crumb);
    });


    const foldersSection = root.querySelector(
        "[data-folders-section]"
    );

    const foldersGrid = root.querySelector(
        "[data-folders-grid]"
    );

    if (contents.folders.length > 0) {
        foldersGrid.appendChild(
            renderFolderCards(contents.folders)
        );

    } else {
        foldersSection.hidden = true;
    }


    const filesSection = root.querySelector(
        "[data-files-section]"
    );

    const filesGrid = root.querySelector(
        "[data-files-grid]"
    );


    if (contents.files.length > 0) {
        filesGrid.appendChild(
            renderFileCards(contents.files)
        );

        const hasPdf = contents.files.some(file => {
            const mimeType = (file.mime_type || "")
                .split(";")[0]
                .trim()
                .toLowerCase();

            return (
                mimeType === "application/pdf" ||
                (
                    (
                        mimeType === "application/octet-stream" ||
                        mimeType === ""
                    ) &&
                    file.name?.toLowerCase().endsWith(".pdf")
                )
            );
        });

        if (hasPdf) {
            requestAnimationFrame(() => {
                if (
                    !filesGrid.isConnected ||
                    currentVersion !== renderVersion
                ) {
                    return;
                }

                void import("./pdfThumbnails.js")
                    .then(({ attachPdfThumbnails }) => {
                        if (
                            !filesGrid.isConnected ||
                            currentVersion !== renderVersion
                        ) {
                            return;
                        }

                        attachPdfThumbnails(
                            filesGrid,
                            contents.files
                        );
                    })
                    .catch((error) => {
                        console.warn(
                            "PDF thumbnails initialization failed:",
                            error
                        );
                    });
            });
        }

    } else {
        filesSection.hidden = true;
    }

    
    if (
        contents.folders.length === 0 &&
        contents.files.length === 0
    ) {
        const emptyState = root.querySelector(
            "[data-empty-state]"
        );

        emptyState.hidden = false;

        root.querySelector("[data-empty-title]").textContent =
            folderId
                ? "Esta carpeta está vacía"
                : "Tu espacio está preparado";

        root.querySelector("[data-empty-description]").textContent =
            "crea una carpeta o sube una foto para empezar";
    }

    
    const selection = initializeSelection(galleryScreen, {
        resolveItem: resolveCardItem,

        onMove: async (items) => {
            openMovePicker({
                items,
                onMoved: onRefresh,
            });
        },

        onDelete: async (items) => {
            openDeleteConfirmation({
                items,

                onDeleted: async () => {
                    selection.clear();
                    await onRefresh();
                },
            });
        },
    });

    
    initializeContextMenu(galleryScreen, {
        resolveItem: resolveCardItem,

        isSelectionActive: () => selection.active,

        onSelect: (item) => {
            selection.enter(item);
        },

        onAction: async (action, item) => {
            if (action === "move") {
                openMovePicker({
                    items: [item],
                    onMoved: onRefresh,
                });

                return;
            }

            if (action === "edit" && item.type === "folder") {
                openFolderEditor({
                    folder: item,
                    onSaved: onRefresh,
                });

                return;
            }

            if (action === "delete") {
                openDeleteConfirmation({
                    items: [item],
                    onDeleted: onRefresh,
                });
            }
        },
    });


    foldersGrid.addEventListener("click", (event) => {
        const card = event.target.closest("[data-folder-id]");

        if (!card) return;

        void onNavigateFolder({
            id: card.dataset.folderId,
            name: card.dataset.folderName,
        });
    });


    initializeAddMenu(root, {
        parentFolderId: folderId,
        onChanged: onRefresh,
    });


        filesGrid.addEventListener("click", (event) => {
        const card = event.target.closest("[data-file-id]");

        if (!card || selection.active) return;

        const file = contents.files.find(
            item => item.id === card.dataset.fileId
        );

        if (!file) return;

        const mimeType = (file.mime_type || "")
            .split(";")[0]
            .trim()
            .toLowerCase();

        if (mimeType.startsWith("image/")) {
            openImageViewer({
                files: contents.files,
                initialFileId: file.id,
                canGoBack: Boolean(folderId),
                onRefresh,
            });

            return;
        }

        if (mimeType.startsWith("video/") ||
            (
                mimeType === "application/octet-stream" &&
                /\.(mp4|mov|webm|m4v|ogg|ogv|mkv)$/i.test(file.name)
            )
        ) {
            void import("./videoViewer.js")
                .then(({ openVideoViewer }) => {
                    if (
                        !galleryScreen.isConnected ||
                        currentVersion !== renderVersion
                    ) {
                        return;
                    }

                    openVideoViewer({
                        file,
                        canGoBack: Boolean(folderId),
                        onRefresh,
                    });
                })
                .catch((error) => {
                    console.error(
                        "video viewer failed:",
                        error
                    );

                    showToast(
                        "no se ha podido abrir el reproductor"
                    );
                });

            return;
        }

        if (
            mimeType === "application/pdf" ||
            (
                mimeType === "application/octet-stream" &&
                file.name.toLowerCase().endsWith(".pdf")
            )
        ) {
            openPdfViewer({
                file,
                canGoBack: Boolean(folderId),
                onRefresh,
            });

            return;
        }

        showToast(
            "ive not implemented that format yet"
        );
    });
}