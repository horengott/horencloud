import { getCachedPreviewUrl } from "../services/gallery.js";
import { downloadFile } from "../services/download.js";
import { TELEGRAM_WEBAPP } from "../config.js";
import { openDeleteConfirmation } from "./deleteConfirmation.js";


const PDFJS_PATH = "/static/vendor/pdfjs";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
const MAX_CANVAS_PIXELS = 4000000;


let pdfLibraryPromise = null;


async function loadPdfLibrary() {
    if (!pdfLibraryPromise) {
        pdfLibraryPromise = import(
            `${PDFJS_PATH}/build/pdf.mjs`
        ).then((library) => {
            library.GlobalWorkerOptions.workerSrc =
                `${PDFJS_PATH}/build/pdf.worker.mjs`;

            return library;

        }).catch((error) => {
            pdfLibraryPromise = null;
            throw error;
        });
    }

    return pdfLibraryPromise;
}


export function openPdfViewer({
    file,
    canGoBack = false,
    onRefresh = async () => {},
}) {
    if (document.querySelector(".pdf-viewer-overlay")) {
        return;
    }

    let pdfDocument = null;
    let loadingTask = null;
    let originalBlob = null;
    let controller = null;
    let observer = null;

    let zoom = 1;
    let currentPage = 1;
    let closed = false;
    let version = 0;
    let resizeTimer = null;
    let scrollFrame = null;

    const renderTasks = new Map();
    const pageElements = [];

    const previousFocus = document.activeElement;


    const overlay = document.createElement("section");

    overlay.className = "pdf-viewer-overlay";

    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Visor de PDF");


    overlay.innerHTML = `
        <header class="pdf-viewer-header">

            <button
                type="button"
                class="pdf-viewer-close"
                aria-label="Cerrar documento"
            >
                ×
            </button>

            <div class="pdf-viewer-heading">
                <strong class="pdf-viewer-name"></strong>
                <span class="pdf-viewer-counter"></span>
            </div>

            <span class="pdf-viewer-badge">
                PDF
            </span>

        </header>

        <div class="pdf-viewer-zoom">

            <button
                type="button"
                class="pdf-zoom-out"
                aria-label="Reducir zoom"
            >
                −
            </button>

            <button
                type="button"
                class="pdf-zoom-reset"
                aria-label="Restablecer zoom"
            >
                100%
            </button>

            <button
                type="button"
                class="pdf-zoom-in"
                aria-label="Ampliar zoom"
            >
                +
            </button>

        </div>

        <main class="pdf-viewer-viewport">

            <div class="pdf-viewer-pages"></div>

            <div class="pdf-viewer-loading">
                <span class="loading-indicator"></span>
                <p>Abriendo documento...</p>
            </div>

            <div class="pdf-viewer-error" hidden>
                <p>No se ha podido abrir el documento.</p>
                <button type="button" class="pdf-viewer-retry">
                    Reintentar
                </button>
            </div>

        </main>

        <div
            class="pdf-viewer-message"
            role="status"
            hidden
        ></div>

        <footer class="pdf-viewer-footer">

            <button
                type="button"
                class="pdf-viewer-download"
            >
                <span>↓</span>
                <span>Descargar</span>
            </button>

            <button
                type="button"
                class="pdf-viewer-share"
                aria-label="Compartir documento"
                disabled
            >
                ↗
            </button>

            <button
                type="button"
                class="pdf-viewer-delete"
                aria-label="Eliminar documento"
            >
                🗑
            </button>

        </footer>
    `;


    const viewport = overlay.querySelector(
        ".pdf-viewer-viewport"
    );

    const pages = overlay.querySelector(
        ".pdf-viewer-pages"
    );

    const filename = overlay.querySelector(
        ".pdf-viewer-name"
    );

    const counter = overlay.querySelector(
        ".pdf-viewer-counter"
    );

    const loading = overlay.querySelector(
        ".pdf-viewer-loading"
    );

    const errorElement = overlay.querySelector(
        ".pdf-viewer-error"
    );

    const message = overlay.querySelector(
        ".pdf-viewer-message"
    );

    const closeButton = overlay.querySelector(
        ".pdf-viewer-close"
    );

    const retryButton = overlay.querySelector(
        ".pdf-viewer-retry"
    );

    const zoomIn = overlay.querySelector(
        ".pdf-zoom-in"
    );

    const zoomOut = overlay.querySelector(
        ".pdf-zoom-out"
    );

    const zoomReset = overlay.querySelector(
        ".pdf-zoom-reset"
    );

    const downloadButton = overlay.querySelector(
        ".pdf-viewer-download"
    );

    const shareButton = overlay.querySelector(
        ".pdf-viewer-share"
    );

    const deleteButton = overlay.querySelector(
        ".pdf-viewer-delete"
    );

    let messageTimer = null;

    filename.textContent = file.name;

    document.body.appendChild(overlay);

    document.body.classList.add("pdf-viewer-open");


    function setBackButton(visible) {
        if (!canGoBack) return;

        try {
            if (visible) {
                TELEGRAM_WEBAPP?.BackButton?.show();

            } else {
                TELEGRAM_WEBAPP?.BackButton?.hide();
            }

        } catch (error) {
            console.warn("Telegram BackButton:", error);
        }
    }


    function showMessage(text) {
        if (closed) return;

        clearTimeout(messageTimer);

        message.textContent = text;
        message.hidden = false;

        messageTimer = setTimeout(() => {
            message.hidden = true;
        }, 3000);
    }


    function updateControls() {
        zoomReset.textContent = `${Math.round(zoom * 100)}%`;

        zoomOut.disabled = !pdfDocument || zoom <= MIN_ZOOM;
        zoomIn.disabled = !pdfDocument || zoom >= MAX_ZOOM;
        zoomReset.disabled = !pdfDocument;

        counter.textContent = pdfDocument
            ? `${currentPage} / ${pdfDocument.numPages}`
            : "Documento PDF";
    }


    function cancelRendering() {
        observer?.disconnect();

        for (const task of renderTasks.values()) {
            task?.cancel?.();
        }

        renderTasks.clear();

        for (const canvas of pages.querySelectorAll("canvas")) {
            canvas.width = 0;
            canvas.height = 0;
        }

        pageElements.length = 0;

        pages.replaceChildren();
    }


    async function renderPage(element, renderVersion) {
        if (
            closed ||
            !pdfDocument ||
            renderVersion !== version ||
            element.dataset.rendering === "true" ||
            element.querySelector("canvas")
        ) {
            return;
        }

        element.dataset.rendering = "true";

        const pageNumber = Number(element.dataset.page);

        try {
            const page = await pdfDocument.getPage(pageNumber);

            if (
                closed ||
                renderVersion !== version ||
                element.dataset.visible !== "true"
            ) {
                return;
            }

            const original = page.getViewport({
                scale: 1,
            });

            const width = element.clientWidth;

            const cssScale = width / original.width;

            const cssViewport = page.getViewport({
                scale: cssScale,
            });

            element.style.height =
                `${cssViewport.height}px`;

            const pixelRatio = Math.min(
                window.devicePixelRatio || 1,
                2,
                Math.sqrt(
                    MAX_CANVAS_PIXELS /
                    (cssViewport.width * cssViewport.height)
                )
            );

            const renderViewport = page.getViewport({
                scale: cssScale * pixelRatio,
            });

            const canvas = document.createElement("canvas");

            canvas.width = Math.max(
                1,
                Math.floor(renderViewport.width)
            );

            canvas.height = Math.max(
                1,
                Math.floor(renderViewport.height)
            );

            canvas.style.width = "100%";
            canvas.style.height = "100%";

            const context = canvas.getContext("2d", {
                alpha: false,
            });

            const task = page.render({
                canvasContext: context,
                viewport: renderViewport,
            });

            renderTasks.set(element, task);

            await task.promise;

            if (
                closed ||
                renderVersion !== version ||
                element.dataset.visible !== "true"
            ) {
                canvas.width = 0;
                canvas.height = 0;

                return;
            }

            element.replaceChildren(canvas);

        } catch (error) {
            if (
                closed ||
                renderVersion !== version ||
                error.name === "RenderingCancelledException"
            ) {
                return;
            }

            console.error("PDF page error:", error);

            element.textContent =
                `no se ha podido cargar la página ${pageNumber}`;

        } finally {
            renderTasks.delete(element);

            element.dataset.rendering = "false";
        }
    }


    function releasePage(element) {
        element.dataset.visible = "false";

        const canvas = element.querySelector("canvas");

        if (canvas) {
            canvas.width = 0;
            canvas.height = 0;

            canvas.remove();
        }
    }


    function updatePageCounter() {
        if (!pdfDocument || closed) return;

        const middle =
            viewport.getBoundingClientRect().top +
            viewport.clientHeight / 2;

        let left = 0;
        let right = pageElements.length - 1;

        while (left < right) {
            const middleIndex = Math.floor(
                (left + right) / 2
            );

            const rect =
                pageElements[middleIndex].getBoundingClientRect();

            if (rect.bottom < middle) {
                left = middleIndex + 1;

            } else {
                right = middleIndex;
            }
        }

        currentPage = left + 1;

        updateControls();
    }


    async function buildPages(pageToRestore = 1) {
        if (!pdfDocument || closed) return;

        const renderVersion = ++version;

        cancelRendering();

        const firstPage = await pdfDocument.getPage(1);

        if (closed || renderVersion !== version) return;

        const original = firstPage.getViewport({
            scale: 1,
        });

        const width = Math.max(
            1,
            (viewport.clientWidth - 24) * zoom
        );

        const height =
            width * original.height / original.width;

        pages.style.width = `${width}px`;

        const fragment = document.createDocumentFragment();

        observer = new IntersectionObserver(
            (entries) => {
                if (closed || renderVersion !== version) return;

                for (const entry of entries) {
                    const element = entry.target;

                    if (entry.isIntersecting) {
                        element.dataset.visible = "true";

                        void renderPage(
                            element,
                            renderVersion
                        );

                    } else {
                        releasePage(element);
                    }
                }
            },
            {
                root: viewport,
                rootMargin: "600px 0px",
            }
        );

        for (
            let pageNumber = 1;
            pageNumber <= pdfDocument.numPages;
            pageNumber++
        ) {
            const element = document.createElement("div");

            element.className = "pdf-viewer-page";

            element.dataset.page = String(pageNumber);

            element.style.height = `${height}px`;

            element.setAttribute(
                "aria-label",
                `Página ${pageNumber}`
            );

            pageElements.push(element);

            fragment.appendChild(element);
        }

        pages.appendChild(fragment);

        for (const element of pageElements) {
            observer.observe(element);
        }

        const target = pageElements[pageToRestore - 1];

        if (target) {
            viewport.scrollTop =
                target.offsetTop - pages.offsetTop;
        }

        currentPage = pageToRestore;

        updateControls();
    }


    async function loadDocument() {
        const loadVersion = ++version;

        controller?.abort();

        controller = new AbortController();

        const signal = controller.signal;

        cancelRendering();

        const previousTask = loadingTask;

        loadingTask = null;
        pdfDocument = null;
        originalBlob = null;

        if (previousTask) {
            void previousTask.destroy().catch(() => {});
        }

        loading.hidden = false;
        errorElement.hidden = true;

        shareButton.disabled = true;

        zoom = 1;
        currentPage = 1;

        updateControls();

        try {
            const [pdfjs, previewUrl] = await Promise.all([
                loadPdfLibrary(),
                getCachedPreviewUrl(file.id, {
                    force: true,
                }),
            ]);

            if (closed || loadVersion !== version) return;

            const response = await fetch(previewUrl, {
                signal,
            });

            if (!response.ok) {
                throw new Error(
                    `PDF request failed: ${response.status}`
                );
            }

            const blob = await response.blob();

            if (closed || loadVersion !== version) return;

            originalBlob = blob;

            const data = await blob.arrayBuffer();

            if (closed || loadVersion !== version) return;

            loadingTask = pdfjs.getDocument({
                data: new Uint8Array(data),
                cMapUrl: `${PDFJS_PATH}/web/cmaps/`,
                cMapPacked: true,
                standardFontDataUrl:
                    `${PDFJS_PATH}/web/standard_fonts/`,
                wasmUrl: `${PDFJS_PATH}/web/wasm/`,
                isEvalSupported: false,
            });

            const documentResult = await loadingTask.promise;

            if (closed || loadVersion !== version) {
                await documentResult.destroy();

                return;
            }

            pdfDocument = documentResult;

            shareButton.disabled = false;

            loading.hidden = true;

            await buildPages();

        } catch (error) {
            if (
                closed ||
                signal.aborted ||
                error.name === "AbortError"
            ) {
                return;
            }

            console.error("PDF loading failed:", error);

            loading.hidden = true;
            errorElement.hidden = false;

            errorElement.querySelector("p").textContent =
                error.name === "PasswordException"
                    ? "documento tiene contraseña"
                    : "no se ha podido abrir el documento";
        }
    }


    async function changeZoom(nextZoom) {
        if (!pdfDocument || closed) return;

        const newZoom = Math.max(
            MIN_ZOOM,
            Math.min(MAX_ZOOM, nextZoom)
        );

        if (newZoom === zoom) return;

        const page = currentPage;

        zoom = newZoom;

        updateControls();

        try {
            await buildPages(page);

        } catch (error) {
            console.error("PDF zoom failed:", error);

            showMessage("no se ha podido cambiar el zoom");
        }
    }


    viewport.addEventListener("scroll", () => {
        if (scrollFrame !== null) return;

        scrollFrame = requestAnimationFrame(() => {
            scrollFrame = null;

            updatePageCounter();
        });
    }, {
        passive: true,
    });


    zoomIn.addEventListener("click", () => {
        void changeZoom(zoom + ZOOM_STEP);
    });


    zoomOut.addEventListener("click", () => {
        void changeZoom(zoom - ZOOM_STEP);
    });


    zoomReset.addEventListener("click", () => {
        void changeZoom(1);
    });


    retryButton.addEventListener("click", () => {
        void loadDocument();
    });


    downloadButton.addEventListener("click", async () => {
        downloadButton.disabled = true;

        try {
            const result = await downloadFile(file.id);

            showMessage(
                result.accepted
                    ? "descarga solicitada a Telegram"
                    : "descarga cancelada"
            );

        } catch (error) {
            console.error("PDF download failed:", error);

            showMessage(
                "no se ha podido descargar el documento"
            );

        } finally {
            downloadButton.disabled = false;
        }
    });


    shareButton.addEventListener("click", async () => {
        if (!originalBlob) return;

        if (
            typeof navigator.share !== "function" ||
            typeof navigator.canShare !== "function"
        ) {
            showMessage(
                "compartir no está disponible en este dispositivo"
            );

            return;
        }

        const sharedFile = new File(
            [originalBlob],
            file.name,
            {
                type: "application/pdf",
            }
        );

        if (!navigator.canShare({ files: [sharedFile] })) {
            showMessage(
                "dispositivo no permite compartir pdf"
            );

            return;
        }

        shareButton.disabled = true;

        try {
            await navigator.share({
                files: [sharedFile],
                title: file.name,
            });

        } catch (error) {
            if (error.name === "AbortError") return;

            console.error("PDF share failed:", error);

            showMessage("no se ha podido compartir");

        } finally {
            shareButton.disabled = false;
        }
    });


    deleteButton.addEventListener("click", () => {
        openDeleteConfirmation({
            items: [
                {
                    ...file,
                    type: "file",
                },
            ],

            onDeleted: async () => {
                close();

                await onRefresh();
            },
        });
    });


    function handleResize() {
        clearTimeout(resizeTimer);

        resizeTimer = setTimeout(() => {
            if (!closed && pdfDocument) {
                void buildPages(currentPage).catch((error) => {
                    console.error("PDF resize failed:", error);
                });
            }
        }, 200);
    }


    function handleKeydown(event) {
        if (
            document.querySelector(
                ".delete-confirmation-backdrop:not([hidden])"
            )
        ) {
            return;
        }

        if (event.key === "Escape") {
            event.preventDefault();

            close();
        }
    }


    function close() {
        if (closed) return;

        closed = true;

        version++;

        document.body.classList.remove("pdf-viewer-open");

        document.removeEventListener(
            "keydown",
            handleKeydown
        );

        window.removeEventListener(
            "resize",
            handleResize
        );

        controller?.abort();

        clearTimeout(messageTimer);
        clearTimeout(resizeTimer);

        if (scrollFrame !== null) {
            cancelAnimationFrame(scrollFrame);
        }

        cancelRendering();

        if (loadingTask) {
            void loadingTask.destroy().catch(() => {});
        }

        pdfDocument = null;
        originalBlob = null;
        loadingTask = null;

        overlay.remove();

        setBackButton(true);

        if (previousFocus?.isConnected) {
            previousFocus.focus({
                preventScroll: true,
            });
        }
    }


    closeButton.addEventListener("click", close);

    document.addEventListener(
        "keydown",
        handleKeydown
    );

    window.addEventListener(
        "resize",
        handleResize
    );

    setBackButton(false);

    closeButton.focus({
        preventScroll: true,
    });

    void loadDocument();

    return {
        close,
    };
}