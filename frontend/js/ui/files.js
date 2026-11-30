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


function getFileLabel(mimeType) {
    if (mimeType.startsWith("image/")) return "IMG";
    if (mimeType.startsWith("video/")) return "VID";
    if (mimeType.startsWith("audio/")) return "AUD";
    if (mimeType === "application/pdf") return "PDF";

    return "FILE";
}


export function renderFileCards(files) {
    const fragment = document.createDocumentFragment();

    for (const file of files) {
        const card = document.createElement("button");

        card.type = "button";
        card.className = "file-card";

        card.dataset.fileId = file.id;
        card.setAttribute("aria-label", `abrir ${file.name}`);

        const preview = document.createElement("div");
        preview.className = "file-card-preview";

        if (
            file.mime_type.startsWith("image/") &&
            file.preview_url
        ) {
            const image = document.createElement("img");

            image.src = file.preview_url;
            image.alt = file.name;
            image.loading = "lazy";
            image.draggable = false;

            preview.appendChild(image);

        } else {
            const icon = document.createElement("span");

            icon.className = "file-card-icon";
            icon.textContent = getFileLabel(file.mime_type);

            preview.appendChild(icon);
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