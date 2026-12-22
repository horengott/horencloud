import {
    observeGalleryPreview,
} from "../services/gallery.js";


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

    return "FILE";
}


export function renderFileCards(files) {
    const fragment = document.createDocumentFragment();

    for (const file of files) {
        const mimeType = file.mime_type || "";

        const isImage = mimeType.startsWith("image/");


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


        // Render a placeholder immediately.
        const icon = document.createElement("span");

        icon.className = "file-card-icon";

        icon.textContent = getFileLabel(mimeType);

        preview.appendChild(icon);


        if (isImage) {
            const image = document.createElement("img");

            image.alt = file.name;
            image.decoding = "async";
            image.draggable = false;

            image.hidden = true;


            image.addEventListener("load", () => {
                if (!card.isConnected) return;

                image.hidden = false;
                icon.hidden = true;
            });


            image.addEventListener("error", () => {
                image.hidden = true;
                icon.hidden = false;
            });


            preview.appendChild(image);


            observeGalleryPreview(
                card,
                file.id,

                (previewUrl) => {
                    if (!card.isConnected) return;

                    file.preview_url = previewUrl;

                    image.src = previewUrl;

                    if (
                        image.complete &&
                        image.naturalWidth > 0
                    ) {
                        image.hidden = false;
                        icon.hidden = true;
                    }
                },

                () => {
                    image.hidden = true;
                    icon.hidden = false;
                }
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