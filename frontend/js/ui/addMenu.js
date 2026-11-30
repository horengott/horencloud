import { createFolder } from "../api/folders.js";
import { uploadFile } from "../services/upload.js";
import { showToast } from "./notifications.js";


export function initializeAddMenu(
    root,
    {
        parentFolderId = null,
        onChanged = async () => {},
    } = {}
) {
    const galleryScreen = root.querySelector(".gallery-screen");

    const addButton = root.querySelector(".add-button");
    const backdrop = root.querySelector(".add-menu-backdrop");
    const addMenu = root.querySelector(".add-menu-sheet");

    if (!galleryScreen || !addButton || !backdrop || !addMenu) {
        throw new Error("add menu elements werent found");
    }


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

        addButton.setAttribute("aria-expanded", "true");
        addMenu.setAttribute("aria-hidden", "false");
    }

    function closeMenu() {
        galleryScreen.classList.remove("add-menu-open");

        addButton.setAttribute("aria-expanded", "false");
        addMenu.setAttribute("aria-hidden", "true");
    }


    addButton.addEventListener("click", openMenu);

    backdrop.addEventListener("click", closeMenu);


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
    ).addEventListener("click", closeFolderDialog);


    folderForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = folderNameInput.value.trim();

        if (!name) {
            folderError.textContent = "escribe un nombre de la carpeta";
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

            showToast(`carpeta "${folder.name}" creada`);

            await onChanged();

        } catch (error) {
            console.error("folder creation failed:", error);

            folderError.textContent =
                error.message || "no se ha podido crear la carpeta";

            folderError.hidden = false;

        } finally {
            createButton.disabled = false;
            createButton.textContent = "Crear";
        }
    });


    async function handleFileSelection() {
        const selectedFiles = Array.from(fileInput.files ?? []);

        if (selectedFiles.length === 0) return;

        let uploadedCount = 0;
        const failedFiles = [];

        for (let index = 0; index < selectedFiles.length; index++) {
            const file = selectedFiles[index];

            showToast(
                `Subiendo ${index + 1} de ${selectedFiles.length}: ${file.name}`,
                10000
            );

            try {
                await uploadFile(file, parentFolderId);

                uploadedCount++;

                console.log("file uploaded:", file.name);

            } catch (error) {
                console.error(
                    `upload failed for ${file.name}:`,
                    error
                );

                failedFiles.push(file.name);

                if (error.uploadId) {
                    console.warn(
                        "pending upload ID:",
                        error.uploadId
                    );
                }
            }
        }

        fileInput.value = "";

        if (uploadedCount > 0) {
            await onChanged();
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
    }


    fileInput.addEventListener("change", () => {
        void handleFileSelection();
    });


    addMenu.querySelectorAll("[data-action]").forEach((button) => {
        button.addEventListener("click", () => {
            const action = button.dataset.action;

            closeMenu();

            if (action === "create-folder") {
                openFolderDialog();
            }

            if (action === "upload-file") {
                fileInput.click();
            }
        });
    });
}