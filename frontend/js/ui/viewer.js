import { getFilePreviewUrl } from "../api/files.js";
import { downloadFile } from "../services/download.js";
import { showToast } from "./notifications.js";
import { TELEGRAM_WEBAPP } from "../config.js";


const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const DOUBLE_TAP_INTERVAL = 320;
const SWIPE_THRESHOLD = 65;


export function openImageViewer({
    files,
    initialFileId,
    canGoBack = false,
}) {
    const imageFiles = files.filter(
        file => file.mime_type?.startsWith("image/")
    );

    const initialIndex = imageFiles.findIndex(
        file => file.id === initialFileId
    );

    if (initialIndex === -1) {
        showToast("no se ha encontrado la foto");
        return;
    }

    
    let currentIndex = initialIndex;

    let scale = 1;
    let translateX = 0;
    let translateY = 0;

    const pointers = new Map();

    let gesture = null;
    let pinch = null;
    let lastTap = null;

    let loadVersion = 0;
    let isClosed = false;

    const previousBodyOverflow = document.body.style.overflow;


    const overlay = document.createElement("section");

    overlay.className = "viewer-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "viewer");

    overlay.innerHTML = `
        <header class="viewer-header">

            <button
                type="button"
                class="viewer-close-button viewer-control"
                aria-label="cerrar foto"
            >
                ×
            </button>

            <div class="viewer-heading">
                <span class="viewer-filename"></span>
                <span class="viewer-counter"></span>
            </div>

            <button
                type="button"
                class="viewer-zoom-button viewer-control"
                aria-label="restablecer zoom"
            >
                1×
            </button>

        </header>


        <main
            class="viewer-viewport"
            tabindex="0"
            aria-label="acerca la foto y mueve"
        >

            <div class="viewer-loading">
                <span class="loading-indicator"></span>
            </div>

            <div class="viewer-error" hidden>
                <p>no se ha podido cargar la foto</p>

                <button type="button" class="viewer-retry-button">
                    Reintentar
                </button>
            </div>

            <img
                class="viewer-image"
                alt=""
                draggable="false"
            >

            <button
                type="button"
                class="viewer-nav-button viewer-previous viewer-control"
                aria-label="foto anterior"
            >
                ‹
            </button>

            <button
                type="button"
                class="viewer-nav-button viewer-next viewer-control"
                aria-label="foto siguiente"
            >
                ›
            </button>

        </main>


        <footer class="viewer-footer">

            <span class="viewer-zoom-label">100%</span>

            <div class="viewer-toolbar">

                <button
                    type="button"
                    class="viewer-download-button viewer-control"
                >
                    <span class="viewer-download-icon">↓</span>
                    <span>Descargar</span>
                </button>

            </div>

        </footer>
    `;

    document.body.appendChild(overlay);

    document.body.classList.add("viewer-open");
    document.body.style.overflow = "hidden";


    if (canGoBack) {
        TELEGRAM_WEBAPP?.BackButton?.hide();
    }


    const viewport = overlay.querySelector(".viewer-viewport");
    const image = overlay.querySelector(".viewer-image");

    const filenameElement = overlay.querySelector(".viewer-filename");
    const counterElement = overlay.querySelector(".viewer-counter");

    const loadingElement = overlay.querySelector(".viewer-loading");
    const errorElement = overlay.querySelector(".viewer-error");

    const retryButton = overlay.querySelector(".viewer-retry-button");

    const previousButton = overlay.querySelector(".viewer-previous");
    const nextButton = overlay.querySelector(".viewer-next");

    const closeButton = overlay.querySelector(".viewer-close-button");
    const zoomButton = overlay.querySelector(".viewer-zoom-button");
    const zoomLabel = overlay.querySelector(".viewer-zoom-label");

    const downloadButton = overlay.querySelector(
        ".viewer-download-button"
    );


    function getContainedDimensions() {
        const viewportWidth = viewport.clientWidth;
        const viewportHeight = viewport.clientHeight;

        if (!image.naturalWidth || !image.naturalHeight) {
            return {
                width: viewportWidth,
                height: viewportHeight,
            };
        }

        const imageRatio = image.naturalWidth / image.naturalHeight;
        const viewportRatio = viewportWidth / viewportHeight;

        if (imageRatio > viewportRatio) {
            return {
                width: viewportWidth,
                height: viewportWidth / imageRatio,
            };
        }

        return {
            width: viewportHeight * imageRatio,
            height: viewportHeight,
        };
    }


    function constrainTranslation() {
        if (scale <= MIN_ZOOM) {
            translateX = 0;
            translateY = 0;
            return;
        }

        const viewportWidth = viewport.clientWidth;
        const viewportHeight = viewport.clientHeight;

        const dimensions = getContainedDimensions();

        const maxX = Math.max(
            0,
            (dimensions.width * scale - viewportWidth) / 2
        );

        const maxY = Math.max(
            0,
            (dimensions.height * scale - viewportHeight) / 2
        );

        translateX = Math.max(-maxX, Math.min(maxX, translateX));
        translateY = Math.max(-maxY, Math.min(maxY, translateY));
    }


    function updateTransform() {
        constrainTranslation();

        image.style.transform = `
            translate3d(${translateX}px, ${translateY}px, 0)
            scale(${scale})
        `;

        const percentage = Math.round(scale * 100);

        zoomButton.textContent = `${percentage}%`;
        zoomLabel.textContent = `${percentage}%`;

        image.classList.toggle(
            "is-zoomed",
            scale > MIN_ZOOM
        );
    }


    function resetZoom() {
        scale = MIN_ZOOM;
        translateX = 0;
        translateY = 0;

        updateTransform();
    }


    function getZoomPoint(event) {
        const rect = viewport.getBoundingClientRect();

        return {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
        };
    }


    function zoomAt(nextScale, point) {
        const oldScale = scale;

        nextScale = Math.max(
            MIN_ZOOM,
            Math.min(MAX_ZOOM, nextScale)
        );

        const centerX = viewport.clientWidth / 2;
        const centerY = viewport.clientHeight / 2;

        translateX += (point.x - centerX) * (oldScale - nextScale);
        translateY += (point.y - centerY) * (oldScale - nextScale);

        scale = nextScale;

        updateTransform();
    }


    function toggleZoom(point) {
        if (scale > MIN_ZOOM) {
            resetZoom();
        } else {
            zoomAt(2, point);
        }
    }


    function updateNavigationControls() {
        previousButton.disabled = currentIndex === 0;
        nextButton.disabled = currentIndex === imageFiles.length - 1;

        counterElement.textContent =
            `${currentIndex + 1} / ${imageFiles.length}`;

        const hasMultipleImages = imageFiles.length > 1;

        previousButton.hidden = !hasMultipleImages;
        nextButton.hidden = !hasMultipleImages;
    }


    async function showImage(index) {
        if (index < 0 || index >= imageFiles.length) {
            return;
        }

        currentIndex = index;

        resetZoom();

        pointers.clear();
        gesture = null;
        pinch = null;
        lastTap = null;

        const file = imageFiles[currentIndex];
        const requestVersion = ++loadVersion;

        filenameElement.textContent = file.name;

        updateNavigationControls();

        image.hidden = true;
        loadingElement.hidden = false;
        errorElement.hidden = true;

        try {
            const result = await getFilePreviewUrl(file.id);

            if (
                isClosed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            image.alt = file.name;
            image.src = result.preview_url;

        } catch (error) {
            if (requestVersion !== loadVersion) return;

            console.error("Image preview failed:", error);

            loadingElement.hidden = true;
            errorElement.hidden = false;
        }
    }


    function nextImage() {
        if (scale > MIN_ZOOM) return;
        void showImage(currentIndex + 1);
    }


    function previousImage() {
        if (scale > MIN_ZOOM) return;
        void showImage(currentIndex - 1);
    }


    image.addEventListener("load", () => {
        if (isClosed) return;

        image.hidden = false;
        loadingElement.hidden = true;
        errorElement.hidden = true;

        resetZoom();
    });


    image.addEventListener("error", () => {
        if (isClosed || !image.src) return;

        loadingElement.hidden = true;
        image.hidden = true;
        errorElement.hidden = false;
    });


    retryButton.addEventListener("click", () => {
        void showImage(currentIndex);
    });


    function distanceBetween(a, b) {
        return Math.hypot(
            b.x - a.x,
            b.y - a.y
        );
    }


    function midpointBetween(a, b) {
        return {
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
        };
    }


    viewport.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) {
            return;
        }

        event.preventDefault();

        viewport.setPointerCapture(event.pointerId);

        const point = getZoomPoint(event);

        pointers.set(event.pointerId, point);

        if (pointers.size === 1) {
            gesture = {
                start: point,
                time: Date.now(),
                hadMultiplePointers: false,

                startX: translateX,
                startY: translateY,
            };

            return;
        }

        if (pointers.size === 2) {
            gesture.hadMultiplePointers = true;

            const [a, b] = [...pointers.values()];

            pinch = {
                initialDistance: distanceBetween(a, b),
                initialScale: scale,
                initialMidpoint: midpointBetween(a, b),

                initialX: translateX,
                initialY: translateY,
            };
        }
    });


    viewport.addEventListener("pointermove", (event) => {
        if (!pointers.has(event.pointerId)) return;

        event.preventDefault();

        pointers.set(event.pointerId, getZoomPoint(event));

        if (pointers.size === 2 && pinch) {
            const [a, b] = [...pointers.values()];

            const currentDistance = distanceBetween(a, b);
            const currentMidpoint = midpointBetween(a, b);

            const factor =
                currentDistance / Math.max(1, pinch.initialDistance);

            scale = Math.max(
                MIN_ZOOM,
                Math.min(MAX_ZOOM, pinch.initialScale * factor)
            );

            translateX =
                pinch.initialX +
                currentMidpoint.x -
                pinch.initialMidpoint.x;

            translateY =
                pinch.initialY +
                currentMidpoint.y -
                pinch.initialMidpoint.y;

            updateTransform();

            return;
        }

        if (
            pointers.size === 1 &&
            scale > MIN_ZOOM &&
            gesture
        ) {
            const point = pointers.get(event.pointerId);

            translateX = gesture.startX + point.x - gesture.start.x;
            translateY = gesture.startY + point.y - gesture.start.y;

            updateTransform();
        }
    });


    viewport.addEventListener("pointerup", (event) => {
        if (!pointers.has(event.pointerId)) return;

        const point = getZoomPoint(event);

        pointers.delete(event.pointerId);

        if (pointers.size === 1) {
            const remainingPoint = [...pointers.values()][0];

            gesture = {
                start: remainingPoint,
                time: Date.now(),
                hadMultiplePointers: true,
                startX: translateX,
                startY: translateY,
            };

            pinch = null;
            return;
        }

        if (pointers.size !== 0) return;

        pinch = null;

        if (!gesture) return;

        const deltaX = point.x - gesture.start.x;
        const deltaY = point.y - gesture.start.y;

        const elapsed = Date.now() - gesture.time;

        const wasTap =
            Math.abs(deltaX) < 12 &&
            Math.abs(deltaY) < 12 &&
            elapsed < 400 &&
            !gesture.hadMultiplePointers;

        const wasDismissSwipe =
            scale === MIN_ZOOM &&
            !gesture.hadMultiplePointers &&
            deltaY > 100 &&
            deltaY > Math.abs(deltaX) * 1.3;

        const wasHorizontalSwipe =
            Math.abs(deltaX) > SWIPE_THRESHOLD &&
            Math.abs(deltaX) > Math.abs(deltaY) * 1.3 &&
            !gesture.hadMultiplePointers;

        if (wasDismissSwipe) {
            closeViewer();
            gesture = null;
            lastTap = null;
            return;
        }

        if (wasTap) {
            const now = Date.now();

            if (
                lastTap &&
                now - lastTap.time < DOUBLE_TAP_INTERVAL &&
                distanceBetween(lastTap.point, point) < 35
            ) {
                lastTap = null;
                toggleZoom(point);

            } else {
                lastTap = {
                    time: now,
                    point,
                };
            }

        } else if (wasHorizontalSwipe && scale === MIN_ZOOM) {
            lastTap = null;

            if (deltaX < 0) {
                nextImage();
            } else {
                previousImage();
            }
        }

        gesture = null;
    });


    viewport.addEventListener("pointercancel", () => {
        pointers.clear();
        gesture = null;
        pinch = null;
    });


    previousButton.addEventListener("click", previousImage);
    nextButton.addEventListener("click", nextImage);

    zoomButton.addEventListener("click", () => {
        const center = {
            x: viewport.clientWidth / 2,
            y: viewport.clientHeight / 2,
        };

        toggleZoom(center);
    });


    closeButton.addEventListener("click", closeViewer);


    downloadButton.addEventListener("click", async () => {
        const file = imageFiles[currentIndex];

        downloadButton.disabled = true;

        try {
            const result = await downloadFile(file.id);

            showToast(
                result.accepted
                    ? "descarga solicitada a tg"
                    : "descarga cancelada"
            );

        } catch (error) {
            console.error("download failed:", error);

            showToast(
                error.message || "no se ha podido descargar el archivo"
            );

        } finally {
            downloadButton.disabled = false;
        }
    });


    function handleKeydown(event) {
        if (event.key === "Escape") {
            event.preventDefault();
            closeViewer();

        } else if (event.key === "ArrowRight" && scale === MIN_ZOOM) {
            nextImage();

        } else if (event.key === "ArrowLeft" && scale === MIN_ZOOM) {
            previousImage();

        } else if (event.key === "+" || event.key === "=") {
            zoomAt(
                scale + 0.5,
                {
                    x: viewport.clientWidth / 2,
                    y: viewport.clientHeight / 2,
                }
            );

        } else if (event.key === "-") {
            zoomAt(
                scale - 0.5,
                {
                    x: viewport.clientWidth / 2,
                    y: viewport.clientHeight / 2,
                }
            );
        }
    }


    document.addEventListener("keydown", handleKeydown);


    function closeViewer() {
        if (isClosed) return;

        isClosed = true;

        loadVersion++;

        document.removeEventListener("keydown", handleKeydown);

        pointers.clear();

        overlay.remove();

        document.body.classList.remove("viewer-open");
        document.body.style.overflow = previousBodyOverflow;

        if (canGoBack) {
            TELEGRAM_WEBAPP?.BackButton?.show();
        }
    }


    updateNavigationControls();

    void showImage(initialIndex);

    closeButton.focus();

    return {
        close: closeViewer,
    };
}