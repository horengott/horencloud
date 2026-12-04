import { createFolder } from "../api/folders.js";
import { uploadFile } from "../services/upload.js";
import { invalidateGalleryCache } from "../services/gallery.js";
import { showToast } from "./notifications.js";


const MAX_CONCURRENT_UPLOADS = 3;

let uploadBatchActive = false;
let latestGallery = null;


function formatBytes(bytes) {
    if (bytes < 1024) {
        return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    if (bytes < 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}


function getStatusLabel(status) {
    switch (status) {
        case "preparing":
            return "preparando...";

        case "retrying":
            return "reintentando...";

        case "confirming":
            return "confirmando...";

        default:
            return "";
    }
}


function createUploadProgress(files) {
    const states = files.map(file => ({
        file,
        loaded: 0,
        total: file.size,
        percentage: 0,
        status: "queued",
    }));

    const totalBytes = files.reduce(
        (total, file) => total + file.size,
        0
    );


    const panel = document.createElement("section");

    panel.className = "upload-progress-panel";

    panel.setAttribute(
        "aria-label",
        "Progreso de subida"
    );


    panel.innerHTML = `
        <div class="upload-progress-header">

            <div class="upload-progress-icon">
                <svg
                    width="25"
                    height="25"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.7"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                >
                    <path d="M12 16V4"/>
                    <path d="m7 9 5-5 5 5"/>
                    <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
                </svg>
            </div>

            <div class="upload-progress-heading">
                <strong>Subiendo archivos</strong>

                <small data-upload-count>
                    0 completados
                </small>
            </div>

            <strong
                class="upload-progress-percentage"
                data-upload-percentage
            >
                0%
            </strong>

        </div>

        <div
            class="upload-progress-track"
            role="progressbar"
            aria-label="Bytes transferidos"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow="0"
        >
            <div class="upload-progress-fill"></div>
        </div>

        <div class="upload-progress-details">

            <span data-upload-bytes></span>

            <span data-upload-active></span>

        </div>

        <div class="upload-progress-files"></div>
    `;


    document.body.appendChild(panel);


    const countElement = panel.querySelector(
        "[data-upload-count]"
    );

    const percentageElement = panel.querySelector(
        "[data-upload-percentage]"
    );

    const bytesElement = panel.querySelector(
        "[data-upload-bytes]"
    );

    const activeElement = panel.querySelector(
        "[data-upload-active]"
    );

    const progressTrack = panel.querySelector(
        ".upload-progress-track"
    );

    const progressFill = panel.querySelector(
        ".upload-progress-fill"
    );

    const filesElement = panel.querySelector(
        ".upload-progress-files"
    );


    let frameId = null;
    let closed = false;


    function render() {
        frameId = null;

        if (closed) return;

        let completed = 0;
        let failed = 0;
        let transferredBytes = 0;

        const activeFiles = [];


        for (const state of states) {
            transferredBytes += Math.min(
                state.loaded,
                state.total
            );

            if (state.status === "completed") {
                completed++;
            }

            if (state.status === "failed") {
                failed++;
            }

            if (
                state.status !== "queued" &&
                state.status !== "completed" &&
                state.status !== "failed"
            ) {
                activeFiles.push(state);
            }
        }


        const percentage = totalBytes > 0
            ? Math.min(
                100,
                Math.floor(
                    transferredBytes / totalBytes * 100
                )
            )
            : 0;


        countElement.textContent =
            `${completed} de ${files.length} completados` +
            (failed > 0 ? ` · ${failed} fallidos` : "");

        percentageElement.textContent =
            `${percentage}%`;

        bytesElement.textContent =
            `${formatBytes(transferredBytes)} / ${formatBytes(totalBytes)}`;

        activeElement.textContent =
            `${activeFiles.length} en curso`;

        progressFill.style.width =
            `${percentage}%`;

        progressTrack.setAttribute(
            "aria-valuenow",
            String(percentage)
        );


        const fragment = document.createDocumentFragment();


        for (const state of activeFiles) {
            const row = document.createElement("div");

            row.className = "upload-progress-file";


            const information = document.createElement("div");

            information.className =
                "upload-progress-file-information";


            const name = document.createElement("span");

            name.className = "upload-progress-file-name";
            name.textContent = state.file.name;


            const track = document.createElement("div");

            track.className = "upload-progress-file-track";


            const fill = document.createElement("div");

            fill.className = "upload-progress-file-fill";

            fill.style.width =
                `${state.percentage}%`;

            track.appendChild(fill);


            information.append(name, track);


            const status = document.createElement("span");

            status.className =
                "upload-progress-file-percentage";

            status.textContent =
                getStatusLabel(state.status) ||
                `${state.percentage}%`;


            row.append(information, status);

            fragment.appendChild(row);
        }


        filesElement.replaceChildren(fragment);

        filesElement.hidden =
            activeFiles.length === 0;
    }


    function scheduleRender() {
        if (closed || frameId !== null) return;

        frameId = requestAnimationFrame(render);
    }


    function update(index, progress) {
        if (closed || !states[index]) return;

        Object.assign(
            states[index],
            progress
        );

        scheduleRender();
    }


    function close() {
        if (closed) return;

        closed = true;

        if (frameId !== null) {
            cancelAnimationFrame(frameId);
        }

        panel.remove();
    }


    render();


    return {
        update,
        close,
    };
}


async function uploadFiles(
    files,
    folderId
) {
    if (uploadBatchActive) {
        showToast("ya hay archivos subiendo");
        return;
    }

    if (files.length === 0) return;


    uploadBatchActive = true;

    let nextIndex = 0;
    let uploadedCount = 0;

    const failedFiles = [];

    let progressPanel = null;


    async function worker() {
        while (nextIndex < files.length) {
            const index = nextIndex++;
            const file = files[index];

            try {
                await uploadFile(
                    file,
                    folderId,
                    {
                        onProgress: (progress) => {
                            progressPanel.update(
                                index,
                                progress
                            );
                        },
                    }
                );

                uploadedCount++;

                console.log(
                    "file uploaded:",
                    file.name
                );

            } catch (error) {
                console.error(
                    `upload failed for ${file.name}:`,
                    error
                );

                failedFiles.push(file.name);

                progressPanel.update(index, {
                    status: "failed",
                });

                if (error.uploadId) {
                    console.warn(
                        "pending upload ID:",
                        error.uploadId
                    );
                }
            }
        }
    }


    try {
        progressPanel = createUploadProgress(files);

        const workerCount = Math.min(
            MAX_CONCURRENT_UPLOADS,
            files.length
        );


        await Promise.all(
            Array.from(
                { length: workerCount },
                () => worker()
            )
        );


        if (uploadedCount > 0) {
            invalidateGalleryCache();

            const currentGallery = latestGallery;

            if (
                currentGallery?.screen.isConnected &&
                currentGallery.folderId === folderId
            ) {
                try {
                    await currentGallery.onChanged();

                } catch (error) {
                    console.error(
                        "gallery refresh failed:",
                        error
                    );
                }
            }
        }


        if (failedFiles.length === 0) {
            showToast(
                uploadedCount === 1
                    ? "archivo se ha subido"
                    : `${uploadedCount} archivos subidos correctamente`
            );

        } else {
            showToast(
                `${uploadedCount} subidos; ${failedFiles.length} fallidos`,
                4500
            );
        }

    } finally {
        progressPanel?.close();

        uploadBatchActive = false;
    }
}


export function initializeAddMenu(
    root,
    {
        parentFolderId = null,
        onChanged = async () => {},
    } = {}
) {
    const galleryScreen = root.querySelector(
        ".gallery-screen"
    );

    const addButton = root.querySelector(
        ".add-button"
    );

    const backdrop = root.querySelector(
        ".add-menu-backdrop"
    );

    const addMenu = root.querySelector(
        ".add-menu-sheet"
    );


    if (
        !galleryScreen ||
        !addButton ||
        !backdrop ||
        !addMenu
    ) {
        throw new Error(
            "add menu elements werent found"
        );
    }


    latestGallery = {
        screen: galleryScreen,
        folderId: parentFolderId,
        onChanged,
    };


    const fileInput = document.createElement("input");

    fileInput.type = "file";
    fileInput.multiple = true;
    fileInput.accept = "";
    fileInput.className = "visually-hidden-file-input";
    fileInput.tabIndex = -1;

    galleryScreen.appendChild(fileInput);


    const folderDialog = document.createElement("div");

    folderDialog.className = "folder-dialog-backdrop";
    folderDialog.hidden = true;

    folderDialog.innerHTML = `
        <form class="folder-dialog">

            <p class="eyebrow">NUEVA CARPETA</p>

            <h2>Crear carpeta</h2>

            <label for="new-folder-name">
                Nombre de la carpeta
            </label>

            <input
                id="new-folder-name"
                name="folder_name"
                type="text"
                maxlength="255"
                minlength="1"
                autocomplete="off"
                placeholder="Ej. University"
                required
            >

            <p
                class="folder-dialog-error"
                role="alert"
                hidden
            ></p>

            <div class="folder-dialog-actions">

                <button
                    type="button"
                    class="folder-dialog-cancel"
                >
                    Cancelar
                </button>

                <button
                    type="submit"
                    class="folder-dialog-submit"
                >
                    Crear
                </button>

            </div>

        </form>
    `;


    galleryScreen.appendChild(folderDialog);


    const folderForm = folderDialog.querySelector("form");

    const folderNameInput = folderDialog.querySelector("input");

    const folderError = folderDialog.querySelector(
        ".folder-dialog-error"
    );

    const createButton = folderDialog.querySelector(
        ".folder-dialog-submit"
    );


    function openMenu() {
        galleryScreen.classList.add("add-menu-open");

        addButton.setAttribute(
            "aria-expanded",
            "true"
        );

        addMenu.setAttribute(
            "aria-hidden",
            "false"
        );
    }


    function closeMenu() {
        galleryScreen.classList.remove("add-menu-open");

        addButton.setAttribute(
            "aria-expanded",
            "false"
        );

        addMenu.setAttribute(
            "aria-hidden",
            "true"
        );
    }


    addButton.addEventListener(
        "click",
        openMenu
    );

    backdrop.addEventListener(
        "click",
        closeMenu
    );


    function openFolderDialog() {
        folderNameInput.value = "";
        folderError.hidden = true;

        folderDialog.hidden = false;

        requestAnimationFrame(() => {
            folderNameInput.focus();
        });
    }


    function closeFolderDialog() {
        folderDialog.hidden = true;
    }


    folderDialog.addEventListener("click", (event) => {
        if (event.target === folderDialog) {
            closeFolderDialog();
        }
    });


    folderDialog.querySelector(
        ".folder-dialog-cancel"
    ).addEventListener(
        "click",
        closeFolderDialog
    );


    folderForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (createButton.disabled) return;

        const name = folderNameInput.value.trim();


        if (!name) {
            folderError.textContent =
                "escribe un nombre de la carpeta";

            folderError.hidden = false;

            folderNameInput.focus();

            return;
        }


        createButton.disabled = true;
        createButton.textContent = "creando...";


        try {
            const folder = await createFolder(
                name,
                parentFolderId
            );

            closeFolderDialog();

            invalidateGalleryCache();

            showToast(
                `carpeta "${folder.name}" creada`
            );

            if (galleryScreen.isConnected) {
                await onChanged();
            }

        } catch (error) {
            console.error(
                "folder creation failed:",
                error
            );

            folderError.textContent =
                error.message ||
                "no se ha podido crear la carpeta";

            folderError.hidden = false;

        } finally {
            createButton.disabled = false;
            createButton.textContent = "Crear";
        }
    });


    async function handleFileSelection() {
        const selectedFiles = Array.from(
            fileInput.files ?? []
        );

        fileInput.value = "";

        if (selectedFiles.length === 0) return;


        try {
            await uploadFiles(
                selectedFiles,
                parentFolderId
            );

        } catch (error) {
            console.error(
                "upload batch failed:",
                error
            );

            showToast(
                error.message ||
                "no se ha podido completar la subida"
            );
        }
    }


    fileInput.addEventListener("change", () => {
        void handleFileSelection();
    });


    addMenu.querySelectorAll(
        "[data-action]"
    ).forEach((button) => {
        button.addEventListener("click", () => {
            const action = button.dataset.action;

            closeMenu();


            if (action === "create-folder") {
                openFolderDialog();
            }


            if (action === "upload-file") {
                if (uploadBatchActive) {
                    showToast(
                        "ya hay archivos subiendo"
                    );

                    return;
                }

                fileInput.click();
            }
        });
    });
}