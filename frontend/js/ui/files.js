import {
    observeGalleryPreview,
    getCachedPreviewUrl,
} from "../services/gallery.js";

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


function createLoadingIndicator() {
    const loading = document.createElement("span");

    loading.className = "loading-indicator";

    return loading;
}


function createImagePreview(file, preview, priority) {
    const image = document.createElement("img");

    image.alt = file.name;
    image.draggable = false;
    image.decoding = "async";
    image.loading = "eager";
    image.fetchPriority = priority;

    let retrying = false;


    preview.appendChild(
        createLoadingIndicator()
    );


    function showFallback() {
        if (!preview.isConnected) return;

        preview.replaceChildren(
            createFileIcon("IMG")
        );
    }


    function loadImage(url) {
        if (!url) {
            showFallback();

            return;
        }

        file.preview_url = url;

        image.src = url;
    }


    image.addEventListener("load", () => {
        if (!preview.isConnected) return;

        preview.replaceChildren(image);
    });


    image.addEventListener("error", async () => {
        if (!preview.isConnected) return;

        if (retrying) {
            showFallback();

            return;
        }

        retrying = true;

        try {
            const url = await getCachedPreviewUrl(
                file.id,
                {
                    force: true,
                }
            );

            if (!preview.isConnected) return;

            loadImage(url);

        } catch (error) {
            console.warn(
                `image retry failed for ${file.name}:`,
                error
            );

            showFallback();
        }
    });


    observeGalleryPreview(
        preview,
        file.id,
        loadImage,
        showFallback
    );
}


async function loadPdfPreview(file, preview) {
    if (!preview.isConnected) return;

    try {
        const thumbnail = await getPdfThumbnail(file);

        if (!preview.isConnected) return;

        const image = document.createElement("img");

        image.className = "file-card-pdf-image";
        image.alt = file.name;
        image.draggable = false;
        image.decoding = "async";
        image.fetchPriority = "low";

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
            if (!preview.isConnected) return;

            preview.replaceChildren(
                createFileIcon("PDF")
            );
        });


        image.src = thumbnail;

    } catch (error) {
        console.warn(
            `PDF thumbnail failed for ${file.name}:`,
            error
        );

        if (!preview.isConnected) return;

        preview.replaceChildren(
            createFileIcon("PDF")
        );
    }
}


function schedulePdfPreview(file, preview) {
    const start = () => {
        if (!preview.isConnected) return;

        void loadPdfPreview(file, preview);
    };

    if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(start, {
            timeout: 2000,
        });

    } else {
        window.setTimeout(start, 400);
    }
}


export function renderFileCards(files) {
    const fragment = document.createDocumentFragment();

    const pdfEntries = new WeakMap();

    let imageIndex = 0;


    const pdfObserver =
        typeof IntersectionObserver !== "undefined"
            ? new IntersectionObserver(
                (entries) => {
                    for (const entry of entries) {
                        const preview = entry.target;

                        if (!preview.isConnected) {
                            pdfObserver.unobserve(preview);

                            pdfEntries.delete(preview);

                            continue;
                        }

                        if (!entry.isIntersecting) continue;

                        pdfObserver.unobserve(preview);

                        const file = pdfEntries.get(preview);

                        if (!file) continue;

                        schedulePdfPreview(file, preview);

                        pdfEntries.delete(preview);
                    }
                },
                {
                    root: null,
                    rootMargin: "50px 0px",
                    threshold: 0,
                }
            )
            : null;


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


        if (file.mime_type?.startsWith("image/")) {
            const priority =
                imageIndex < 9 ? "high" : "auto";

            createImagePreview(
                file,
                preview,
                priority
            );

            imageIndex++;

        } else if (isPdf(file)) {
            preview.classList.add(
                "file-card-pdf-preview"
            );

            preview.appendChild(
                createLoadingIndicator()
            );

            if (pdfObserver) {
                pdfEntries.set(preview, file);

                pdfObserver.observe(preview);

            } else {
                schedulePdfPreview(file, preview);
            }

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