import { getCachedPreviewUrl } from "../services/gallery.js";

import {
    loadPdfLibrary,
    getPdfOptions,
    invalidatePdfThumbnail,
} from "../services/pdf.js";

import { downloadFile } from "../services/download.js";
import { TELEGRAM_WEBAPP } from "../config.js";
import { openDeleteConfirmation } from "./deleteConfirmation.js";


const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;
const DOUBLE_TAP_INTERVAL = 320;
const MAX_CANVAS_PIXELS = 5000000;
const SWIPE_THRESHOLD = 90;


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
    let loadVersion = 0;

    let resizeTimer = null;
    let messageTimer = null;
    let scrollFrame = null;

    let gesture = null;
    let pinch = null;
    let lastTap = null;

    const renderTasks = new Map();
    const pageElements = [];
    const pageRatios = new Map();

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

                <button
                    type="button"
                    class="pdf-viewer-retry"
                >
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


    function clamp(value, min, max) {
        return Math.max(
            min,
            Math.min(max, value)
        );
    }


    function updateControls() {
        zoomReset.textContent = `${Math.round(zoom * 100)}%`;

        zoomOut.disabled = !pdfDocument || zoom <= MIN_ZOOM;
        zoomIn.disabled = !pdfDocument || zoom >= MAX_ZOOM;
        zoomReset.disabled = !pdfDocument;

        counter.textContent = pdfDocument
            ? `${currentPage} / ${pdfDocument.numPages}`
            : "Documento PDF";

        viewport.classList.toggle(
            "is-zoomed",
            zoom > MIN_ZOOM
        );
    }


    function cancelRendering() {
        observer?.disconnect();

        for (const task of renderTasks.values()) {
            task.cancel();
        }

        renderTasks.clear();

        for (const canvas of pages.querySelectorAll("canvas")) {
            canvas.width = 0;
            canvas.height = 0;
        }

        pageElements.length = 0;

        pages.replaceChildren();
    }


    function getPageWidth() {
        return Math.max(
            1,
            (viewport.clientWidth - 24) * zoom
        );
    }


    function updatePageSizes() {
        const width = getPageWidth();

        pages.style.width = `${width}px`;

        for (const element of pageElements) {
            const pageNumber = Number(element.dataset.page);

            const ratio =
                pageRatios.get(pageNumber) ||
                pageRatios.get(1) ||
                1.414;

            element.style.height = `${width * ratio}px`;
        }
    }


    async function renderPage(element, renderVersion) {
        if (
            closed ||
            !pdfDocument ||
            renderVersion !== version ||
            element.dataset.rendering === "true"
        ) {
            return;
        }

        const pageNumber = Number(element.dataset.page);

        const expectedWidth = getPageWidth();

        const existingCanvas = element.querySelector("canvas");

        if (
            existingCanvas &&
            Number(element.dataset.renderedWidth) === expectedWidth
        ) {
            return;
        }

        element.dataset.rendering = "true";

        let canvas = null;
        let task = null;

        try {
            const page = await pdfDocument.getPage(
                pageNumber
            );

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

            const ratio = original.height / original.width;

            pageRatios.set(pageNumber, ratio);

            element.style.height =
                `${expectedWidth * ratio}px`;

            const cssScale =
                expectedWidth / original.width;

            const cssViewport = page.getViewport({
                scale: cssScale,
            });

            const pixelRatio = Math.min(
                window.devicePixelRatio || 1,
                2.5,
                Math.sqrt(
                    MAX_CANVAS_PIXELS /
                    (cssViewport.width * cssViewport.height)
                )
            );

            const renderViewport = page.getViewport({
                scale: cssScale * pixelRatio,
            });

            canvas = document.createElement("canvas");

            canvas.width = Math.max(
                1,
                Math.ceil(renderViewport.width)
            );

            canvas.height = Math.max(
                1,
                Math.ceil(renderViewport.height)
            );

            canvas.style.width = "100%";
            canvas.style.height = "100%";

            const context = canvas.getContext("2d", {
                alpha: false,
            });

            task = page.render({
                canvasContext: context,
                viewport: renderViewport,
                background: "#FFFFFF",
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

            const previousCanvas =
                element.querySelector("canvas");

            element.replaceChildren(canvas);

            if (previousCanvas) {
                previousCanvas.width = 0;
                previousCanvas.height = 0;
            }

            element.dataset.renderedWidth =
                String(expectedWidth);

        } catch (error) {
            if (
                closed ||
                renderVersion !== version ||
                error.name === "RenderingCancelledException"
            ) {
                return;
            }

            console.error("PDF page error:", error);

            if (!element.querySelector("canvas")) {
                element.textContent =
                    `No se ha podido cargar la página ${pageNumber}`;
            }

        } finally {
            if (renderTasks.get(element) === task) {
                renderTasks.delete(element);
            }

            if (renderVersion === version) {
                element.dataset.rendering = "false";
            }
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

        delete element.dataset.renderedWidth;
    }


    function observePages() {
        observer?.disconnect();

        const renderVersion = version;

        observer = new IntersectionObserver(
            (entries) => {
                if (
                    closed ||
                    renderVersion !== version
                ) {
                    return;
                }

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
                rootMargin: "500px 0px",
            }
        );

        for (const element of pageElements) {
            observer.observe(element);
        }
    }


    function updatePageCounter() {
        if (
            !pdfDocument ||
            closed ||
            pageElements.length === 0
        ) {
            return;
        }

        const middle =
            viewport.getBoundingClientRect().top +
            viewport.clientHeight / 2;

        let left = 0;
        let right = pageElements.length - 1;

        while (left < right) {
            const index = Math.floor(
                (left + right) / 2
            );

            const rect =
                pageElements[index].getBoundingClientRect();

            if (rect.bottom < middle) {
                left = index + 1;

            } else {
                right = index;
            }
        }

        currentPage = left + 1;

        updateControls();
    }


    async function buildPages() {
        if (!pdfDocument || closed) return;

        const renderVersion = ++version;

        cancelRendering();

        const firstPage = await pdfDocument.getPage(1);

        if (closed || renderVersion !== version) return;

        const original = firstPage.getViewport({
            scale: 1,
        });

        pageRatios.set(
            1,
            original.height / original.width
        );

        const fragment = document.createDocumentFragment();

        for (
            let pageNumber = 1;
            pageNumber <= pdfDocument.numPages;
            pageNumber++
        ) {
            const element = document.createElement("div");

            element.className = "pdf-viewer-page";

            element.dataset.page = String(pageNumber);

            element.setAttribute(
                "aria-label",
                `Página ${pageNumber}`
            );

            pageElements.push(element);

            fragment.appendChild(element);
        }

        pages.appendChild(fragment);

        updatePageSizes();

        viewport.scrollTop = 0;
        viewport.scrollLeft = 0;

        observePages();

        updateControls();
    }


    async function loadDocument() {
        const requestVersion = ++loadVersion;

        version++;

        controller?.abort();

        controller = new AbortController();

        const signal = controller.signal;

        cancelRendering();

        if (loadingTask) {
            void loadingTask.destroy().catch(() => {});
        }

        loadingTask = null;
        pdfDocument = null;
        originalBlob = null;

        pageRatios.clear();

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

            if (
                closed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            const response = await fetch(previewUrl, {
                signal,
            });

            if (!response.ok) {
                throw new Error(
                    `PDF request failed: ${response.status}`
                );
            }

            const blob = await response.blob();

            if (
                closed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            originalBlob = blob;

            const data = await blob.arrayBuffer();

            if (
                closed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            loadingTask = pdfjs.getDocument({
                data: new Uint8Array(data),
                ...getPdfOptions(),
            });

            const result = await loadingTask.promise;

            if (
                closed ||
                requestVersion !== loadVersion
            ) {
                await result.destroy();

                return;
            }

            pdfDocument = result;

            shareButton.disabled = false;

            await buildPages();

            if (
                closed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            loading.hidden = true;

        } catch (error) {
            if (
                closed ||
                signal.aborted ||
                requestVersion !== loadVersion ||
                error.name === "AbortError"
            ) {
                return;
            }

            console.error("PDF loading failed:", error);

            loading.hidden = true;
            errorElement.hidden = false;

            errorElement.querySelector("p").textContent =
                error.name === "PasswordException"
                    ? "El documento está protegido por contraseña."
                    : "No se ha podido abrir el documento.";
        }
    }


    function getCenter() {
        return {
            x: viewport.clientWidth / 2,
            y: viewport.clientHeight / 2,
        };
    }


    function getLocalPoint(clientX, clientY) {
        const rect = viewport.getBoundingClientRect();

        return {
            x: clientX - rect.left,
            y: clientY - rect.top,
        };
    }


    function getAnchor(point) {
        const rect = pages.getBoundingClientRect();

        const viewportRect = viewport.getBoundingClientRect();

        const x =
            point.x + viewportRect.left - rect.left;

        const y =
            point.y + viewportRect.top - rect.top;

        let left = 0;
        let right = pageElements.length - 1;

        while (left < right) {
            const index = Math.floor(
                (left + right) / 2
            );

            const element = pageElements[index];

            if (element.offsetTop + element.offsetHeight < y) {
                left = index + 1;

            } else {
                right = index;
            }
        }

        const page = pageElements[left];

        return {
            xRatio: x / Math.max(1, rect.width),
            pageIndex: left,
            pageRatio: page
                ? (y - page.offsetTop) /
                    Math.max(1, page.offsetHeight)
                : 0,
        };
    }


    function applyZoom(nextZoom, point, anchor) {
        if (!pdfDocument || closed) return;

        zoom = clamp(
            nextZoom,
            MIN_ZOOM,
            MAX_ZOOM
        );

        updatePageSizes();

        const page = pageElements[anchor.pageIndex];

        if (page) {
            viewport.scrollTop =
                pages.offsetTop +
                page.offsetTop +
                page.offsetHeight * anchor.pageRatio -
                point.y;
        }

        viewport.scrollLeft =
            zoom === 1
                ? 0
                : pages.offsetLeft +
                  pages.offsetWidth * anchor.xRatio -
                  point.x;

        updateControls();
    }


    function refreshVisiblePages() {
        if (!pdfDocument || closed) return;

        version++;

        observer?.disconnect();

        for (const task of renderTasks.values()) {
            task.cancel();
        }

        renderTasks.clear();

        for (const element of pageElements) {
            element.dataset.rendering = "false";
        }

        observePages();

        updatePageCounter();
    }


    function changeZoom(nextZoom, point = getCenter()) {
        if (!pdfDocument || closed) return;

        const target = clamp(
            nextZoom,
            MIN_ZOOM,
            MAX_ZOOM
        );

        if (target === zoom) return;

        const anchor = getAnchor(point);

        applyZoom(target, point, anchor);

        refreshVisiblePages();
    }


    function toggleZoom(point) {
        changeZoom(
            zoom > MIN_ZOOM ? MIN_ZOOM : 2,
            point
        );
    }


    function getDistance(a, b) {
        return Math.hypot(
            b.clientX - a.clientX,
            b.clientY - a.clientY
        );
    }


    function getMidpoint(a, b) {
        return getLocalPoint(
            (a.clientX + b.clientX) / 2,
            (a.clientY + b.clientY) / 2
        );
    }


    function resetSwipe() {
        overlay.style.transform = "";
        overlay.style.opacity = "";
    }


    viewport.addEventListener(
        "touchstart",
        (event) => {
            if (closed) return;

            if (event.target.closest("button")) return;

            overlay.style.transition = "none";

            if (event.touches.length === 2 && pdfDocument) {
                if (event.cancelable) {
                    event.preventDefault();
                }

                const [a, b] = event.touches;

                const midpoint = getMidpoint(a, b);

                pinch = {
                    distance: getDistance(a, b),
                    initialZoom: zoom,
                    anchor: getAnchor(midpoint),
                };

                gesture = null;
                lastTap = null;

                observer?.disconnect();

                resetSwipe();

                return;
            }

            if (event.touches.length !== 1 || pinch) return;

            const touch = event.touches[0];

            gesture = {
                x: touch.clientX,
                y: touch.clientY,
                time: Date.now(),
                direction: null,
                distance: 0,
                canClose: zoom === MIN_ZOOM,
            };
        },
        {
            passive: false,
        }
    );


    viewport.addEventListener(
        "touchmove",
        (event) => {
            if (closed) return;

            if (pinch && event.touches.length === 2) {
                if (event.cancelable) {
                    event.preventDefault();
                }

                const [a, b] = event.touches;

                const distance = getDistance(a, b);

                const midpoint = getMidpoint(a, b);

                const nextZoom =
                    pinch.initialZoom *
                    distance /
                    Math.max(1, pinch.distance);

                applyZoom(
                    nextZoom,
                    midpoint,
                    pinch.anchor
                );

                return;
            }

            if (
                !gesture ||
                event.touches.length !== 1
            ) {
                return;
            }

            const touch = event.touches[0];

            const deltaX = touch.clientX - gesture.x;
            const deltaY = touch.clientY - gesture.y;

            if (!gesture.direction) {
                if (
                    Math.abs(deltaX) < 10 &&
                    Math.abs(deltaY) < 10
                ) {
                    return;
                }

                if (
                    gesture.canClose &&
                    deltaX > 0 &&
                    Math.abs(deltaX) > Math.abs(deltaY) * 1.4
                ) {
                    gesture.direction = "close";

                } else {
                    gesture.direction = "scroll";
                }
            }

            if (gesture.direction !== "close") return;

            if (event.cancelable) {
                event.preventDefault();
            }

            gesture.distance = Math.max(0, deltaX);

            const progress = Math.min(
                1,
                gesture.distance / viewport.clientWidth
            );

            overlay.style.transform =
                `translate3d(${gesture.distance}px, 0, 0)`;

            overlay.style.opacity =
                String(1 - progress * 0.35);
        },
        {
            passive: false,
        }
    );


    viewport.addEventListener(
        "touchend",
        (event) => {
            if (closed) return;

            if (pinch) {
                if (event.touches.length < 2) {
                    pinch = null;
                    gesture = null;
                    lastTap = null;

                    refreshVisiblePages();
                }

                return;
            }

            if (!gesture || event.touches.length !== 0) {
                return;
            }

            const currentGesture = gesture;

            gesture = null;

            const touch = event.changedTouches[0];

            const deltaX =
                touch.clientX - currentGesture.x;

            const deltaY =
                touch.clientY - currentGesture.y;

            const now = Date.now();

            const elapsed =
                now - currentGesture.time;

            if (currentGesture.direction === "close") {
                lastTap = null;

                if (
                    deltaX > SWIPE_THRESHOLD &&
                    deltaX > Math.abs(deltaY) * 1.3
                ) {
                    close();

                    return;
                }

                overlay.style.transition =
                    "transform 180ms ease, opacity 180ms ease";

                resetSwipe();

                return;
            }

            if (
                Math.hypot(deltaX, deltaY) > 12 ||
                elapsed > 350 ||
                currentGesture.direction === "scroll" ||
                !pdfDocument
            ) {
                lastTap = null;

                return;
            }

            const point = getLocalPoint(
                touch.clientX,
                touch.clientY
            );

            if (
                lastTap &&
                now - lastTap.time < DOUBLE_TAP_INTERVAL &&
                Math.hypot(
                    point.x - lastTap.point.x,
                    point.y - lastTap.point.y
                ) < 35
            ) {
                if (event.cancelable) {
                    event.preventDefault();
                }

                lastTap = null;

                toggleZoom(point);

                return;
            }

            lastTap = {
                time: now,
                point,
            };
        },
        {
            passive: false,
        }
    );


    viewport.addEventListener("touchcancel", () => {
        const wasPinching = Boolean(pinch);

        pinch = null;
        gesture = null;
        lastTap = null;

        overlay.style.transition =
            "transform 180ms ease, opacity 180ms ease";

        resetSwipe();

        if (wasPinching) {
            refreshVisiblePages();
        }
    });


    viewport.addEventListener("dblclick", (event) => {
        if (
            closed ||
            !pdfDocument ||
            event.target.closest("button") ||
            event.sourceCapabilities?.firesTouchEvents
        ) {
            return;
        }

        event.preventDefault();

        const point = getLocalPoint(
            event.clientX,
            event.clientY
        );

        toggleZoom(point);
    });


    viewport.addEventListener(
        "scroll",
        () => {
            if (scrollFrame !== null || pinch) return;

            scrollFrame = requestAnimationFrame(() => {
                scrollFrame = null;

                updatePageCounter();
            });
        },
        {
            passive: true,
        }
    );


    zoomIn.addEventListener("click", () => {
        changeZoom(zoom + ZOOM_STEP);
    });


    zoomOut.addEventListener("click", () => {
        changeZoom(zoom - ZOOM_STEP);
    });


    zoomReset.addEventListener("click", () => {
        changeZoom(1);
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
                    ? "descarga solicitada a tg"
                    : "descarga cancelada"
            );

        } catch (error) {
            console.error("PDF download failed:", error);

            showMessage(
                "no se ha podido descargar documento"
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
                "dispositivo no permite compartir PDF"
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

            showMessage(
                "no se ha podido compartir documento"
            );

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
                invalidatePdfThumbnail(file.id);

                close();

                await onRefresh();
            },
        });
    });


    function handleResize() {
        clearTimeout(resizeTimer);

        resizeTimer = setTimeout(() => {
            if (closed || !pdfDocument || pinch) return;

            const target = pageElements[currentPage - 1];

            updatePageSizes();

            if (target) {
                viewport.scrollTop = target.offsetTop;
            }

            refreshVisiblePages();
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

        } else if (
            event.key === "+" ||
            event.key === "="
        ) {
            event.preventDefault();

            changeZoom(zoom + ZOOM_STEP);

        } else if (event.key === "-") {
            event.preventDefault();

            changeZoom(zoom - ZOOM_STEP);

        } else if (event.key === "0") {
            event.preventDefault();

            changeZoom(1);
        }
    }


    const removalObserver = new MutationObserver(() => {
        if (!overlay.isConnected) {
            close();
        }
    });


    function close() {
        if (closed) return;

        closed = true;

        version++;
        loadVersion++;

        removalObserver.disconnect();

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

        pageRatios.clear();

        pdfDocument = null;
        originalBlob = null;
        loadingTask = null;

        gesture = null;
        pinch = null;
        lastTap = null;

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

    removalObserver.observe(document.body, {
        childList: true,
    });

    setBackButton(false);

    closeButton.focus({
        preventScroll: true,
    });

    void loadDocument();

    return {
        close,
    };
}