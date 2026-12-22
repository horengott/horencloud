import {
    getPdfThumbnail,
    isPdf,
} from "../services/pdf.js";


export function attachPdfThumbnails(grid, files) {
    if (!grid.isConnected) return;

    const screen = grid.closest(".gallery-screen");

    const pdfs = new Map(
        files
            .filter(isPdf)
            .map(file => [String(file.id), file])
    );

    if (!screen || !pdfs.size) return;

    const visible = new Set();

    let running = false;
    let timer = null;
    let waitSince = 0;


    function schedule(delay = 250) {
        clearTimeout(timer);

        if (
            !running &&
            visible.size > 0 &&
            grid.isConnected
        ) {
            timer = setTimeout(
                processNext,
                delay
            );
        }
    }


    function imagesPending() {
        const images = screen.querySelectorAll(
            ".folder-card-cover img[hidden], " +
            ".file-card-preview img[hidden]"
        );

        for (const image of images) {
            if (
                image.hasAttribute("src") &&
                image.complete
            ) {
                continue;
            }

            const rect =
                image.parentElement.getBoundingClientRect();

            if (
                rect.bottom >= -300 &&
                rect.top <= window.innerHeight + 300
            ) {
                return true;
            }
        }

        return false;
    }


    async function processNext() {
        if (
            running ||
            !grid.isConnected ||
            visible.size === 0
        ) {
            return;
        }

        if (
            document.hidden ||
            document.querySelector(
                ".viewer-overlay, .pdf-viewer-overlay"
            )
        ) {
            schedule(700);

            return;
        }

        if (imagesPending()) {
            if (!waitSince) {
                waitSince = Date.now();
            }

            if (Date.now() - waitSince < 8000) {
                schedule(300);

                return;
            }

        } else {
            waitSince = 0;
        }

        const card = visible.values().next().value;

        const file = pdfs.get(
            card.dataset.fileId
        );

        const preview = card.querySelector(
            ".file-card-preview"
        );

        visible.delete(card);

        observer.unobserve(card);

        running = true;

        try {
            if (!file || !preview) return;

            const url = await getPdfThumbnail(file);

            if (
                !grid.isConnected ||
                !grid.contains(card)
            ) {
                return;
            }

            const image = new Image();

            image.className = "file-card-pdf-image";

            image.alt = "";
            image.draggable = false;
            image.decoding = "async";
            image.fetchPriority = "low";

            image.src = url;

            await image.decode();

            if (
                !grid.isConnected ||
                !grid.contains(card)
            ) {
                return;
            }

            const badge = document.createElement("span");

            badge.className = "file-card-pdf-badge";
            badge.textContent = "PDF";

            preview.classList.add(
                "file-card-pdf-preview"
            );

            preview.replaceChildren(
                image,
                badge
            );

        } catch (error) {
            console.warn(
                "PDF thumbnail unavailable:",
                error
            );

        } finally {
            running = false;

            schedule();
        }
    }


    const observer = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                if (entry.isIntersecting) {
                    visible.add(entry.target);

                } else {
                    visible.delete(entry.target);
                }
            }

            schedule();
        },
        {
            root: null,
            rootMargin: "0px",
            threshold: 0.01,
        }
    );


    function onScroll() {
        waitSince = 0;

        schedule(400);
    }


    const cleanup = new MutationObserver(() => {
        if (grid.isConnected) return;

        observer.disconnect();

        cleanup.disconnect();

        clearTimeout(timer);

        visible.clear();

        window.removeEventListener(
            "scroll",
            onScroll
        );
    });


    cleanup.observe(screen.parentElement, {
        childList: true,
    });


    window.addEventListener(
        "scroll",
        onScroll,
        {
            passive: true,
        }
    );


    for (const card of grid.querySelectorAll("[data-file-id]")) {
        if (pdfs.has(card.dataset.fileId)) {
            observer.observe(card);
        }
    }
}