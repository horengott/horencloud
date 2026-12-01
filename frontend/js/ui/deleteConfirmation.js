import { deleteFile } from "../api/files.js";
import { deleteFolder } from "../api/folders.js";

import { showToast } from "./notifications.js";


export function openDeleteConfirmation({
    items,
    onDeleted = async () => {},
}) {
    if (!Array.isArray(items) || items.length === 0) {
        showToast("No hay elementos para eliminar.");
        return;
    }

    let busy = false;
    let closed = false;

    const overlay = document.createElement("div");

    overlay.className = "delete-confirmation-backdrop";

    overlay.innerHTML = `
        <section
            class="delete-confirmation-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            aria-describedby="delete-dialog-description"
        >

            <div class="delete-warning-icon">!</div>

            <p class="eyebrow">ELIMINACIÓN</p>

            <h2 id="delete-dialog-title">
                ¿Eliminar elementos?
            </h2>

            <p id="delete-dialog-description"></p>

            <div class="delete-confirmation-summary"></div>

            <p
                class="delete-confirmation-error"
                role="alert"
                hidden
            ></p>

            <div class="delete-confirmation-actions">

                <button
                    type="button"
                    class="delete-cancel-button"
                >
                    Cancelar
                </button>

                <button
                    type="button"
                    class="delete-confirm-button"
                >
                    Eliminar
                </button>

            </div>

        </section>
    `;

    document.body.appendChild(overlay);


    const description = overlay.querySelector(
        "#delete-dialog-description"
    );

    const summary = overlay.querySelector(
        ".delete-confirmation-summary"
    );

    const errorElement = overlay.querySelector(
        ".delete-confirmation-error"
    );

    const confirmButton = overlay.querySelector(
        ".delete-confirm-button"
    );

    const cancelButton = overlay.querySelector(
        ".delete-cancel-button"
    );


    const folderCount = items.filter(
        item => item.type === "folder"
    ).length;

    const fileCount = items.filter(
        item => item.type === "file"
    ).length;

    const total = items.length;

    description.textContent =
        total === 1
            ? `Vas a eliminar "${items[0].name}".`
            : `Vas a eliminar ${total} elementos.`;

    const summaryParts = [];

    if (folderCount > 0) {
        summaryParts.push(
            `${folderCount} ${folderCount === 1 ? "carpeta" : "carpetas"}`
        );
    }

    if (fileCount > 0) {
        summaryParts.push(
            `${fileCount} ${fileCount === 1 ? "archivo" : "archivos"}`
        );
    }

    summary.textContent = summaryParts.join(" · ");

    const containsFolders = folderCount > 0;

    const warning = document.createElement("p");

    warning.className = "delete-recursive-warning";

    warning.textContent = containsFolders
        ? "Las carpetas seleccionadas se eliminarán junto con todas sus subcarpetas y los archivos que contienen."
        : "Los archivos seleccionados se eliminarán permanentemente.";

    summary.appendChild(warning);


    function close() {
        if (busy || closed) return;

        closed = true;

        document.removeEventListener("keydown", handleEscape);

        overlay.remove();
    }


    function handleEscape(event) {
        if (event.key === "Escape") {
            close();
        }
    }


    cancelButton.addEventListener("click", close);

    overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {
            close();
        }
    });

    document.addEventListener("keydown", handleEscape);


    async function executeDeletion() {
        if (busy || closed) return;

        busy = true;

        confirmButton.disabled = true;
        cancelButton.disabled = true;

        confirmButton.textContent = "Eliminando...";

        const failures = [];
        let deletedCount = 0;

        for (const item of items) {
            try {
                if (item.type === "folder") {
                    await deleteFolder(item.id);

                } else if (item.type === "file") {
                    await deleteFile(item.id);

                } else {
                    throw new Error("tipo de elemento desconocido");
                }

                deletedCount++;

            } catch (error) {
                console.error(
                    `Could not delete ${item.name}:`,
                    error
                );

                failures.push({
                    name: item.name,
                    message: error.message,
                });
            }
        }


        if (deletedCount > 0) {
            closed = true;

            document.removeEventListener("keydown", handleEscape);

            overlay.remove();

            try {
                await onDeleted();

            } catch (error) {
                console.error("Gallery refresh failed:", error);
            }

            if (failures.length === 0) {
                showToast(
                    deletedCount === 1
                        ? "elemento eliminado correctamente"
                        : `${deletedCount} elementos eliminados correctamente`
                );

            } else {
                showToast(
                    `${deletedCount} eliminados; ${failures.length} no se han podido eliminar`,
                    4500
                );

                console.warn("Deletion failures:", failures);
            }

            return;
        }


        busy = false;

        confirmButton.disabled = false;
        cancelButton.disabled = false;

        confirmButton.textContent = "Reintentar";

        errorElement.textContent =
            failures[0]?.message ||
            "no se han podido eliminar los elementos";

        errorElement.hidden = false;
    }


    confirmButton.addEventListener(
        "click",
        () => {
            void executeDeletion();
        }
    );


    requestAnimationFrame(() => {
        cancelButton.focus();
    });


    return { close };
}