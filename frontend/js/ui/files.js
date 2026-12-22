import {
    isPdf,
    getPdfThumbnail,
} from "../services/pdf.js";


function formatFileSize(bytes) {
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


function getFileLabel(mimeType = "") {
    if (mimeType.startsWith("image/")) return "IMG";
    if (mimeType.startsWith("video/")) return "VID";
    if (mimeType.startsWith("audio/")) return "AUD";
    if (mimeType === "application/pdf") return "PDF";
    if (mimeType.startsWith("text/")) return "TXT";

    return "FILE";
}


function createFileIcon(label) {
    const icon = document.createElement("span");

    icon.className = "file-card-icon";
    icon.textContent = label;

    return icon;
}


function createPdfPreview(file, preview) {
    preview.classList.add("file-card-pdf-preview");

    const loading = document.createElement("span");

    loading.className = "loading-indicator";

    preview.appendChild(loading);

    const observer = new IntersectionObserver(
        async (entries) => {
            const entry = entries[0];

            if (!preview.isConnected) {
                observer.disconnect();

                return;
            }

            if (!entry.isIntersecting) return;

            observer.disconnect();

            try {
                const thumbnail = await getPdfThumbnail(file);

                if (!preview.isConnected) return;

                const image = document.createElement("img");

                image.className = "file-card-pdf-image";
                image.alt = file.name;
                image.draggable = false;
                image.decoding = "async";

                const badge = document.createElement("span");

                badge.className = "file-card-pdf-badge";
                badge.textContent = "PDF";

                image.addEventListener("load", () => {
                    if (!preview.isConnected) return;

                    preview.replaceChildren(
                        image,
                        badge
                    );
                });

                image.addEventListener("error", () => {
                    preview.replaceChildren(
                        createFileIcon("PDF")
                    );
                });

                image.src = thumbnail;

            } catch (error) {
                console.warn(
                    "PDF thumbnail failed:",
                    error
                );

                if (!preview.isConnected) return;

                preview.replaceChildren(
                    createFileIcon("PDF")
                );
            }
        },
        {
            rootMargin: "250px 0px",
            threshold: 0.01,
        }
    );

    observer.observe(preview);
}


export function renderFileCards(files) {
    const fragment = document.createDocumentFragment();

    for (const file of files) {
        const card = document.createElement("button");

        card.type = "button";
        card.className = "file-card";

        card.dataset.fileId = file.id;

        card.setAttribute(
            "aria-label",
            `abrir ${file.name}`
        );

        const preview = document.createElement("div");

        preview.className = "file-card-preview";

        if (isPdf(file)) {
            createPdfPreview(file, preview);

        } else if (
            file.mime_type?.startsWith("image/") &&
            file.preview_url
        ) {
            const image = document.createElement("img");

            image.alt = file.name;
            image.loading = "lazy";
            image.decoding = "async";
            image.draggable = false;

            image.addEventListener("error", () => {
                preview.replaceChildren(
                    createFileIcon("IMG")
                );
            });

            image.src = file.preview_url;

            preview.appendChild(image);

        } else {
            preview.appendChild(
                createFileIcon(
                    getFileLabel(file.mime_type || "")
                )
            );
        }

        const information = document.createElement("div");

        information.className = "file-card-information";

        const name = document.createElement("span");

        name.className = "file-card-name";
        name.textContent = file.name;

        const size = document.createElement("span");

        size.className = "file-card-size";
        size.textContent = formatFileSize(file.size);

        information.append(name, size);

        card.append(preview, information);

        fragment.appendChild(card);
    }

    return fragment;
}