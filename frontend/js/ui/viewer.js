import { getCachedPreviewUrl } from "../services/gallery.js";
import { downloadFile } from "../services/download.js";
import { getDownloadUrl } from "../api/files.js";
import { showToast } from "./notifications.js";
import { TELEGRAM_WEBAPP } from "../config.js";
import { openDeleteConfirmation } from "./deleteConfirmation.js";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const DOUBLE_TAP_INTERVAL = 320;
const SWIPE_THRESHOLD = 65;
const MAX_PRELOAD_SIZE = 8 * 1024 * 1024;

export function openImageViewer({
    files,
    initialFileId,
    canGoBack = false,
    onRefresh = async () => {},
}) {
    const imageFiles = files.filter(
        file => file.mime_type?.startsWith("image/")
    );

    const initialIndex = imageFiles.findIndex(
        file => file.id === initialFileId
    );

    if (initialIndex === -1) {
        showToast("no se ha encontrado foto");
        return;
    }

    let currentIndex = initialIndex;

    let scale = 1;
    let translateX = 0;
    let translateY = 0;

    const pointers = new Map();
    const preloadedImages = new Map();

    let gesture = null;
    let pinch = null;
    let lastTap = null;
    let tapTimer = null;
    let navigationVisible = true;

    let loadVersion = 0;
    let isClosed = false;
    let retryingImage = false;
    let activeImageUrl = null;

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
            aria-label="acerca foto y mueve"
        >
            <div class="viewer-loading">
                <span class="loading-indicator"></span>
            </div>

            <div class="viewer-error" hidden>
                <p>no se ha podido cargar foto</p>

                <button type="button" class="viewer-retry-button">
                    reintentar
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
                    <span>descargar</span>
                </button>

                <button
                    type="button"
                    class="viewer-share-button viewer-control"
                    aria-label="compartir foto"
                >
                    <span class="viewer-share-icon">↗</span>
                    <span>compartir</span>
                </button>

                <button
                    type="button"
                    class="viewer-delete-button viewer-control"
                    aria-label="eliminar foto"
                >
                    <span class="viewer-delete-icon">⌫</span>
                    <span>eliminar</span>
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

    const shareButton = overlay.querySelector(
        ".viewer-share-button"
    );

    const deleteButton = overlay.querySelector(
        ".viewer-delete-button"
    );

    function setNavigationVisible(visible) {
        navigationVisible = visible;

        overlay.classList.toggle(
            "viewer-navigation-hidden",
            !visible
        );
    }

    function clearTapTimer() {
        if (tapTimer !== null) {
            clearTimeout(tapTimer);
            tapTimer = null;
        }
    }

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

    async function preloadImage(index) {
        const file = imageFiles[index];

        if (
            !file ||
            preloadedImages.has(file.id) ||
            isClosed ||
            (Number(file.size) > MAX_PRELOAD_SIZE)
        ) {
            return;
        }

        const preloadedImage = new Image();

        preloadedImage.decoding = "async";
        preloadedImage.fetchPriority = "low";

        preloadedImages.set(file.id, preloadedImage);

        try {
            let previewUrl = file.preview_url;

            if (!previewUrl) {
                previewUrl = await getCachedPreviewUrl(file.id);
                file.preview_url = previewUrl;
            }

            if (
                isClosed ||
                preloadedImages.get(file.id) !== preloadedImage
            ) {
                return;
            }

            preloadedImage.src = previewUrl;
        } catch {
            preloadedImages.delete(file.id);
        }
    }

    function preloadAdjacentImages() {
        const indexes = [
            currentIndex - 1,
            currentIndex + 1,
        ];

        const allowedIds = new Set(
            indexes
                .map(index => imageFiles[index]?.id)
                .filter(Boolean)
        );

        for (const [fileId] of preloadedImages) {
            if (!allowedIds.has(fileId)) {
                preloadedImages.delete(fileId);
            }
        }

        indexes.forEach(index => {
            void preloadImage(index);
        });
    }

    async function showImage(index, { forceRefresh = false } = {}) {
        if (index < 0 || index >= imageFiles.length) {
            return;
        }

        currentIndex = index;

        clearTapTimer();
        setNavigationVisible(true);
        resetZoom();

        pointers.clear();
        gesture = null;
        pinch = null;
        lastTap = null;

        retryingImage = forceRefresh;

        const file = imageFiles[currentIndex];
        const requestVersion = ++loadVersion;

        filenameElement.textContent = file.name;

        updateNavigationControls();

        image.hidden = true;
        image.removeAttribute("src");

        activeImageUrl = null;

        loadingElement.hidden = false;
        errorElement.hidden = true;

        try {
            let previewUrl = file.preview_url;

            if (forceRefresh || !previewUrl) {
                previewUrl = await getCachedPreviewUrl(file.id, {
                    force: forceRefresh,
                });

                file.preview_url = previewUrl;
            }

            if (
                isClosed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            image.alt = file.name;
            image.src = previewUrl;
            activeImageUrl = image.src;
        } catch (error) {
            if (
                isClosed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            console.error("image preview failed", error);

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
        if (
            isClosed ||
            !activeImageUrl ||
            image.src !== activeImageUrl
        ) {
            return;
        }

        retryingImage = false;

        image.hidden = false;
        loadingElement.hidden = true;
        errorElement.hidden = true;

        resetZoom();
        preloadAdjacentImages();
    });

    image.addEventListener("error", () => {
        if (
            isClosed ||
            !activeImageUrl ||
            image.src !== activeImageUrl
        ) {
            return;
        }

        if (!retryingImage) {
            void showImage(currentIndex, { forceRefresh: true });
            return;
        }

        loadingElement.hidden = true;
        image.hidden = true;
        errorElement.hidden = false;
    });

    retryButton.addEventListener("click", () => {
        void showImage(currentIndex, { forceRefresh: true });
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
                target: event.target.closest?.(".viewer-nav-button")
                    ? "navigation"
                    : "content",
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
            Math.abs(deltaY) > 100 &&
            Math.abs(deltaY) > Math.abs(deltaX) * 1.3;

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
            if (gesture.target === "navigation") {
                lastTap = null;
                clearTapTimer();
            } else {
                const now = Date.now();

                if (
                    lastTap &&
                    now - lastTap.time < DOUBLE_TAP_INTERVAL &&
                    distanceBetween(lastTap.point, point) < 35
                ) {
                    clearTapTimer();
                    lastTap = null;
                    toggleZoom(point);
                } else {
                    clearTapTimer();

                    lastTap = {
                        time: now,
                        point,
                    };

                    tapTimer = setTimeout(() => {
                        if (isClosed || !lastTap) return;

                        setNavigationVisible(!navigationVisible);
                        lastTap = null;
                        tapTimer = null;
                    }, DOUBLE_TAP_INTERVAL);
                }
            }
        } else if (wasHorizontalSwipe && scale === MIN_ZOOM) {
            clearTapTimer();
            lastTap = null;
            setNavigationVisible(true);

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
            console.error("download failed", error);

            showToast(
                error.message || "no se ha podido descargar archivo"
            );
        } finally {
            downloadButton.disabled = false;
        }
    });

    shareButton.addEventListener("click", async () => {
        const file = imageFiles[currentIndex];

        if (
            typeof navigator.share !== "function" ||
            typeof navigator.canShare !== "function"
        ) {
            showToast("compartir no está disponible en este dispositivo");
            return;
        }

        shareButton.disabled = true;

        try {
            const downloadData = await getDownloadUrl(file.id);

            if (!downloadData?.download_url) {
                throw new Error("no se ha podido obtener archivo");
            }

            const response = await fetch(downloadData.download_url);

            if (!response.ok) {
                throw new Error("no se ha podido descargar archivo para compartir");
            }

            const blob = await response.blob();

            const sharedFile = new File(
                [blob],
                file.name,
                {
                    type: file.mime_type || blob.type || "application/octet-stream",
                }
            );

            if (!navigator.canShare({ files: [sharedFile] })) {
                throw new Error("este dispositivo no permite compartir archivos");
            }

            await navigator.share({
                files: [sharedFile],
                title: file.name,
            });
        } catch (error) {
            if (error.name === "AbortError") return;

            console.error("share failed", error);

            showToast(
                error.message || "no se ha podido compartir archivo"
            );
        } finally {
            shareButton.disabled = false;
        }
    });

    deleteButton.addEventListener("click", () => {
        const file = imageFiles[currentIndex];

        openDeleteConfirmation({
            items: [
                {
                    ...file,
                    type: "file",
                },
            ],
            onDeleted: async () => {
                closeViewer();
                await onRefresh();
            },
        });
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

        clearTapTimer();
        lastTap = null;

        loadVersion++;
        activeImageUrl = null;

        document.removeEventListener("keydown", handleKeydown);

        pointers.clear();
        preloadedImages.clear();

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