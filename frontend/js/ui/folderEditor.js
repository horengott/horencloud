import { updateFolder, listFolders } from "../api/folders.js";

import {
    listFiles,
    getFile,
    getFilePreviewUrl,
} from "../api/files.js";

import { showToast } from "./notifications.js";


export function openFolderEditor({
    folder,
    onSaved = async () => {},
}) {
    let selectedCoverId = folder.cover_file_id ?? null;
    let selectedCoverName = null;
    let selectedCoverUrl = null;

    let pickerPath = [];
    let pickerVersion = 0;
    let saving = false;
    let closed = false;

    const overlay = document.createElement("div");

    overlay.className = "folder-editor-backdrop";

    overlay.innerHTML = `
        <section
            class="folder-editor-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Editar carpeta"
        >

            <div class="folder-editor-handle"></div>

            <div class="folder-editor-form-view">

                <header class="folder-editor-header">
                    <div>
                        <p class="eyebrow">PERSONALIZACIÓN</p>
                        <h2>Editar carpeta</h2>
                    </div>

                    <button
                        type="button"
                        class="folder-editor-close"
                        aria-label="Cerrar"
                    >
                        ×
                    </button>
                </header>


                <form class="folder-editor-form">

                    <label for="folder-editor-name">
                        Nombre de la carpeta
                    </label>

                    <input
                        id="folder-editor-name"
                        name="name"
                        type="text"
                        maxlength="255"
                        minlength="1"
                        required
                    >


                    <div class="folder-cover-heading">
                        <div>
                            <p class="eyebrow">PORTADA</p>
                            <h3>Imagen de la carpeta</h3>
                        </div>
                    </div>


                    <div class="folder-cover-preview">
                        <img
                            class="folder-cover-image"
                            alt="Portada de la carpeta"
                            hidden
                        >

                        <div class="folder-cover-placeholder">
                            <span>▱</span>
                            <small>Sin portada</small>
                        </div>
                    </div>


                    <p
                        class="folder-cover-selected-name"
                    ></p>


                    <div class="folder-cover-actions">

                        <button
                            type="button"
                            class="folder-cover-select"
                        >
                            Elegir fotografía
                        </button>

                        <button
                            type="button"
                            class="folder-cover-clear"
                        >
                            Quitar
                        </button>

                    </div>


                    <p
                        class="folder-editor-error"
                        role="alert"
                        hidden
                    ></p>


                    <div class="folder-editor-actions">

                        <button
                            type="button"
                            class="folder-editor-cancel"
                        >
                            Cancelar
                        </button>

                        <button
                            type="submit"
                            class="folder-editor-save"
                        >
                            Guardar
                        </button>

                    </div>

                </form>

            </div>


            <div class="folder-cover-picker-view" hidden>

                <header class="folder-cover-picker-header">

                    <button
                        type="button"
                        class="folder-cover-picker-back"
                    >
                        ‹
                    </button>

                    <div>
                        <p class="eyebrow">GALERÍA</p>
                        <h2>Elegir portada</h2>
                    </div>

                </header>


                <nav
                    class="folder-cover-picker-breadcrumbs"
                    aria-label="Ruta de carpetas"
                ></nav>


                <div class="folder-cover-picker-content"></div>

            </div>

        </section>
    `;

    document.body.appendChild(overlay);


    const formView = overlay.querySelector(
        ".folder-editor-form-view"
    );

    const pickerView = overlay.querySelector(
        ".folder-cover-picker-view"
    );

    const form = overlay.querySelector(
        ".folder-editor-form"
    );

    const nameInput = overlay.querySelector(
        "#folder-editor-name"
    );

    const previewImage = overlay.querySelector(
        ".folder-cover-image"
    );

    const previewPlaceholder = overlay.querySelector(
        ".folder-cover-placeholder"
    );

    const selectedName = overlay.querySelector(
        ".folder-cover-selected-name"
    );

    const errorElement = overlay.querySelector(
        ".folder-editor-error"
    );

    const saveButton = overlay.querySelector(
        ".folder-editor-save"
    );

    const coverPickerContent = overlay.querySelector(
        ".folder-cover-picker-content"
    );

    const pickerBreadcrumbs = overlay.querySelector(
        ".folder-cover-picker-breadcrumbs"
    );

    nameInput.value = folder.name;


    function renderSelectedCover() {
        if (selectedCoverUrl) {
            previewImage.src = selectedCoverUrl;
            previewImage.hidden = false;
            previewPlaceholder.hidden = true;

        } else {
            previewImage.removeAttribute("src");
            previewImage.hidden = true;
            previewPlaceholder.hidden = false;
        }

        selectedName.textContent =
            selectedCoverName || (
                selectedCoverId
                    ? "Portada actual"
                    : "No se ha seleccionado una portada"
            );
    }


    async function loadCurrentCover() {
        if (!selectedCoverId) {
            renderSelectedCover();
            return;
        }

        try {
            const file = await getFile(selectedCoverId);

            const result = await getFilePreviewUrl(file.id);

            if (closed) return;

            selectedCoverName = file.name;
            selectedCoverUrl = result.preview_url;

        } catch (error) {
            console.warn("cant load folder cover:", error);
        }

        renderSelectedCover();
    }


    function close() {
        if (closed || saving) return;

        closed = true;
        pickerVersion++;

        document.removeEventListener("keydown", handleEscape);

        overlay.remove();
    }


    overlay.querySelector(
        ".folder-editor-close"
    ).addEventListener("click", close);

    overlay.querySelector(
        ".folder-editor-cancel"
    ).addEventListener("click", close);

    overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {
            close();
        }
    });


    function handleEscape(event) {
        if (event.key !== "Escape") return;

        if (!pickerView.hidden) {
            closeCoverPicker();
            return;
        }

        close();
    }

    document.addEventListener("keydown", handleEscape);


    function openCoverPicker() {
        pickerPath = [];

        formView.hidden = true;
        pickerView.hidden = false;

        void renderCoverPicker();
    }


    function closeCoverPicker() {
        pickerVersion++;

        pickerView.hidden = true;
        formView.hidden = false;
    }


    overlay.querySelector(
        ".folder-cover-select"
    ).addEventListener("click", openCoverPicker);


    overlay.querySelector(
        ".folder-cover-picker-back"
    ).addEventListener("click", closeCoverPicker);


    function renderPickerBreadcrumbs() {
        pickerBreadcrumbs.replaceChildren();

        const rootButton = document.createElement("button");

        rootButton.type = "button";
        rootButton.className = "folder-cover-crumb";
        rootButton.textContent = "Galería";

        rootButton.addEventListener("click", () => {
            pickerPath = [];
            void renderCoverPicker();
        });

        pickerBreadcrumbs.appendChild(rootButton);

        pickerPath.forEach((folder, index) => {
            const separator = document.createElement("span");

            separator.textContent = "/";
            separator.className = "folder-cover-separator";

            const button = document.createElement("button");

            button.type = "button";
            button.className = "folder-cover-crumb";
            button.textContent = folder.name;

            if (index === pickerPath.length - 1) {
                button.classList.add("is-current");
                button.disabled = true;

            } else {
                button.addEventListener("click", () => {
                    pickerPath.splice(index + 1);
                    void renderCoverPicker();
                });
            }

            pickerBreadcrumbs.append(separator, button);
        });
    }


    async function selectCover(file) {
        selectedCoverId = file.id;
        selectedCoverName = file.name;

        try {
            const result = await getFilePreviewUrl(file.id);
            selectedCoverUrl = result.preview_url;

        } catch (error) {
            console.error("cant load selected cover:", error);

            selectedCoverUrl = null;
            showToast("no se ha podido cargar la foto");
            return;
        }

        closeCoverPicker();

        renderSelectedCover();
    }


    function createImageRow(file, previewUrl) {
        const button = document.createElement("button");

        button.type = "button";
        button.className = "folder-cover-image-option";

        const image = document.createElement("img");

        image.alt = "";
        image.loading = "lazy";
        image.src = previewUrl;

        const information = document.createElement("span");

        information.textContent = file.name;

        const arrow = document.createElement("span");

        arrow.textContent = "›";

        button.append(image, information, arrow);

        button.addEventListener("click", () => {
            void selectCover(file);
        });

        return button;
    }


    async function renderCoverPicker() {
        const version = ++pickerVersion;

        coverPickerContent.replaceChildren();

        renderPickerBreadcrumbs();

        const loading = document.createElement("p");

        loading.className = "folder-cover-picker-loading";
        loading.textContent = "Cargando fotografías...";

        coverPickerContent.appendChild(loading);

        try {
            const currentFolderId = pickerPath.at(-1)?.id ?? null;

            const [folders, files] = await Promise.all([
                listFolders(currentFolderId),
                listFiles(currentFolderId),
            ]);

            if (closed || version !== pickerVersion) return;

            coverPickerContent.replaceChildren();

            const images = files.filter(
                file => file.mime_type?.startsWith("image/")
            );

            // Show subfolders first.
            for (const folder of folders) {
                const button = document.createElement("button");

                button.type = "button";
                button.className = "folder-cover-folder-option";

                const icon = document.createElement("span");
                icon.textContent = "▱";

                const name = document.createElement("strong");
                name.textContent = folder.name;

                const arrow = document.createElement("span");
                arrow.textContent = "›";

                button.append(icon, name, arrow);

                button.addEventListener("click", () => {
                    pickerPath.push({
                        id: folder.id,
                        name: folder.name,
                    });

                    void renderCoverPicker();
                });

                coverPickerContent.appendChild(button);
            }


            const previews = await Promise.all(
                images.map(async (file) => {
                    try {
                        const result = await getFilePreviewUrl(file.id);

                        return {
                            file,
                            url: result.preview_url,
                        };

                    } catch (error) {
                        console.warn(
                            `cover preview unavailable for ${file.name}:`,
                            error
                        );

                        return null;
                    }
                })
            );

            if (closed || version !== pickerVersion) return;

            for (const preview of previews) {
                if (!preview) continue;

                coverPickerContent.appendChild(
                    createImageRow(
                        preview.file,
                        preview.url
                    )
                );
            }


            if (folders.length === 0 && images.length === 0) {
                const empty = document.createElement("p");

                empty.className = "folder-cover-picker-empty";
                empty.textContent =
                    "no hay fotos en esta ubicación";

                coverPickerContent.appendChild(empty);
            }

        } catch (error) {
            if (closed || version !== pickerVersion) return;

            console.error("Cover picker failed:", error);

            coverPickerContent.replaceChildren();

            const errorMessage = document.createElement("p");

            errorMessage.className = "folder-cover-picker-empty";
            errorMessage.textContent =
                "no se ha podido cargar el contenido de esta carpeta";

            coverPickerContent.appendChild(errorMessage);
        }
    }


    overlay.querySelector(
        ".folder-cover-clear"
    ).addEventListener("click", () => {
        selectedCoverId = null;
        selectedCoverName = null;
        selectedCoverUrl = null;

        renderSelectedCover();
    });


    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = nameInput.value.trim();

        if (!name) {
            errorElement.textContent =
                "nombre de la carpeta no puede estar vacío";

            errorElement.hidden = false;
            nameInput.focus();

            return;
        }

        saving = true;

        errorElement.hidden = true;

        saveButton.disabled = true;
        saveButton.textContent = "Guardando...";

        try {
            await updateFolder(folder.id, {
                name,
                cover_file_id: selectedCoverId,
            });

            closeAfterSave();

            showToast("carpeta actualizada correctamente");

            try {
                await onSaved();

            } catch (error) {
                console.error("gallery refresh failed:", error);
            }

        } catch (error) {
            console.error("folder update failed:", error);

            errorElement.textContent =
                error.message || "no se ha podido actualizar la carpeta";

            errorElement.hidden = false;

            saving = false;

            saveButton.disabled = false;
            saveButton.textContent = "Guardar";
        }
    });


    function closeAfterSave() {
        closed = true;

        document.removeEventListener("keydown", handleEscape);

        overlay.remove();
    }


    renderSelectedCover();

    void loadCurrentCover();

    requestAnimationFrame(() => nameInput.focus());


    return { close };
}