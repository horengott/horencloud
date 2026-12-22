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
const DISMISS_THRESHOLD = 100;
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

    if (document.querySelector(".viewer-overlay")) {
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

    let loadVersion = 0;
    let isClosed = false;
    let retryingImage = false;
    let activeImageUrl = null;

    const previousFocus = document.activeElement;


    const overlay = document.createElement("section");

    overlay.className = "viewer-overlay";

    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Visor de fotografías");


    overlay.innerHTML = `
        <header class="viewer-header">

            <button
                type="button"
                class="viewer-close-button viewer-control"
                aria-label="Cerrar fotografía"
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
                aria-label="Restablecer zoom"
            >
                100%
            </button>

        </header>


        <main
            class="viewer-viewport"
            tabindex="0"
            aria-label="Ampliar y desplazar fotografía"
        >

            <div class="viewer-loading">
                <span class="loading-indicator"></span>
            </div>

            <div class="viewer-error" hidden>

                <p>No se ha podido cargar la fotografía</p>

                <button
                    type="button"
                    class="viewer-retry-button"
                >
                    Reintentar
                </button>

            </div>

            <img
                class="viewer-image"
                alt=""
                draggable="false"
                hidden
            >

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

                <button
                    type="button"
                    class="viewer-share-button viewer-control"
                    aria-label="Compartir fotografía"
                >
                    <span class="viewer-share-icon">↗</span>
                    <span>Compartir</span>
                </button>

                <button
                    type="button"
                    class="viewer-delete-button viewer-control"
                    aria-label="Eliminar fotografía"
                >
                    <span class="viewer-delete-icon">🗑</span>
                    <span>Eliminar</span>
                </button>

            </div>

        </footer>
    `;


    const viewport = overlay.querySelector(
        ".viewer-viewport"
    );

    const image = overlay.querySelector(
        ".viewer-image"
    );

    const filenameElement = overlay.querySelector(
        ".viewer-filename"
    );

    const counterElement = overlay.querySelector(
        ".viewer-counter"
    );

    const loadingElement = overlay.querySelector(
        ".viewer-loading"
    );

    const errorElement = overlay.querySelector(
        ".viewer-error"
    );

    const retryButton = overlay.querySelector(
        ".viewer-retry-button"
    );

    const closeButton = overlay.querySelector(
        ".viewer-close-button"
    );

    const zoomButton = overlay.querySelector(
        ".viewer-zoom-button"
    );

    const zoomLabel = overlay.querySelector(
        ".viewer-zoom-label"
    );

    const downloadButton = overlay.querySelector(
        ".viewer-download-button"
    );

    const shareButton = overlay.querySelector(
        ".viewer-share-button"
    );

    const deleteButton = overlay.querySelector(
        ".viewer-delete-button"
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

        const imageRatio =
            image.naturalWidth / image.naturalHeight;

        const viewportRatio =
            viewportWidth / viewportHeight;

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

        translateX = Math.max(
            -maxX,
            Math.min(maxX, translateX)
        );

        translateY = Math.max(
            -maxY,
            Math.min(maxY, translateY)
        );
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

        const factor = nextScale / oldScale;

        translateX =
            (point.x - centerX) -
            (point.x - centerX - translateX) * factor;

        translateY =
            (point.y - centerY) -
            (point.y - centerY - translateY) * factor;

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


    function updateCounter() {
        counterElement.textContent =
            `${currentIndex + 1} / ${imageFiles.length}`;
    }


    function nextImage() {
        if (isClosed || scale > MIN_ZOOM) return;

        if (currentIndex >= imageFiles.length - 1) {
            return;
        }

        void showImage(currentIndex + 1);
    }


    function previousImage() {
        if (isClosed || scale > MIN_ZOOM) return;

        if (currentIndex <= 0) {
            return;
        }

        void showImage(currentIndex - 1);
    }


    async function preloadImage(index) {
        const file = imageFiles[index];

        if (
            !file ||
            preloadedImages.has(file.id) ||
            isClosed ||
            Number(file.size) > MAX_PRELOAD_SIZE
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
                previewUrl = await getCachedPreviewUrl(
                    file.id
                );

                file.preview_url = previewUrl;
            }

            if (
                isClosed ||
                preloadedImages.get(file.id) !== preloadedImage
            ) {
                return;
            }

            preloadedImage.onerror = () => {
                if (
                    preloadedImages.get(file.id) ===
                    preloadedImage
                ) {
                    preloadedImages.delete(file.id);
                }
            };

            preloadedImage.src = previewUrl;

        } catch (error) {
            if (
                preloadedImages.get(file.id) ===
                preloadedImage
            ) {
                preloadedImages.delete(file.id);
            }

            console.warn("image preload failed:", error);
        }
    }


    function preloadAdjacentImages() {
        if (isClosed) return;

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


    async function showImage(
        index,
        { forceRefresh = false } = {}
    ) {
        if (
            isClosed ||
            index < 0 ||
            index >= imageFiles.length
        ) {
            return;
        }

        currentIndex = index;

        resetZoom();

        pointers.clear();

        gesture = null;
        pinch = null;
        lastTap = null;

        retryingImage = forceRefresh;

        const file = imageFiles[currentIndex];

        const requestVersion = ++loadVersion;

        filenameElement.textContent = file.name;

        updateCounter();

        image.hidden = true;

        activeImageUrl = null;

        image.removeAttribute("src");

        loadingElement.hidden = false;
        errorElement.hidden = true;

        try {
            let previewUrl = file.preview_url;

            if (forceRefresh || !previewUrl) {
                previewUrl = await getCachedPreviewUrl(
                    file.id,
                    {
                        force: forceRefresh,
                    }
                );

                file.preview_url = previewUrl;
            }

            if (
                isClosed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            if (!previewUrl) {
                throw new Error(
                    "preview URL is empty"
                );
            }

            image.alt = file.name;
            image.decoding = "async";
            image.src = previewUrl;

            activeImageUrl = image.src;

        } catch (error) {
            if (
                isClosed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            console.error(
                "image preview failed:",
                error
            );

            loadingElement.hidden = true;
            errorElement.hidden = false;
        }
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
            void showImage(currentIndex, {
                forceRefresh: true,
            });

            return;
        }

        loadingElement.hidden = true;
        image.hidden = true;
        errorElement.hidden = false;
    });


    retryButton.addEventListener("click", () => {
        void showImage(currentIndex, {
            forceRefresh: true,
        });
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


    function resetGestures() {
        pointers.clear();

        gesture = null;
        pinch = null;
        lastTap = null;
    }


    viewport.addEventListener("pointerdown", (event) => {
        if (isClosed) return;

        if (event.target.closest("button")) return;

        if (pointers.size >= 2) return;

        if (
            event.pointerType === "mouse" &&
            event.button !== 0
        ) {
            return;
        }

        event.preventDefault();

        try {
            viewport.setPointerCapture(event.pointerId);

        } catch {}

        const point = getZoomPoint(event);

        pointers.set(event.pointerId, point);

        if (pointers.size === 1) {
            gesture = {
                start: point,

                startClientX: event.clientX,
                startClientY: event.clientY,

                startX: translateX,
                startY: translateY,

                time: Date.now(),

                hadMultiplePointers: false,
            };

            return;
        }

        if (pointers.size === 2) {
            lastTap = null;

            if (gesture) {
                gesture.hadMultiplePointers = true;
            }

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
        if (isClosed) return;

        if (!pointers.has(event.pointerId)) return;

        event.preventDefault();

        pointers.set(
            event.pointerId,
            getZoomPoint(event)
        );

        if (pointers.size === 2 && pinch) {
            const [a, b] = [...pointers.values()];

            const currentDistance = distanceBetween(a, b);

            const currentMidpoint = midpointBetween(a, b);

            const factor =
                currentDistance /
                Math.max(1, pinch.initialDistance);

            scale = Math.max(
                MIN_ZOOM,
                Math.min(
                    MAX_ZOOM,
                    pinch.initialScale * factor
                )
            );

            const ratio = scale / pinch.initialScale;

            const centerX = viewport.clientWidth / 2;
            const centerY = viewport.clientHeight / 2;

            translateX =
                currentMidpoint.x -
                centerX -
                (
                    pinch.initialMidpoint.x -
                    centerX -
                    pinch.initialX
                ) * ratio;

            translateY =
                currentMidpoint.y -
                centerY -
                (
                    pinch.initialMidpoint.y -
                    centerY -
                    pinch.initialY
                ) * ratio;

            updateTransform();

            return;
        }

        if (
            pointers.size === 1 &&
            scale > MIN_ZOOM &&
            gesture
        ) {
            const point = pointers.get(event.pointerId);

            translateX =
                gesture.startX +
                point.x -
                gesture.start.x;

            translateY =
                gesture.startY +
                point.y -
                gesture.start.y;

            updateTransform();
        }
    });


    viewport.addEventListener("pointerup", (event) => {
        if (isClosed) return;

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

        const currentGesture = gesture;

        gesture = null;

        if (currentGesture.hadMultiplePointers) {
            lastTap = null;
            return;
        }

        const deltaX =
            event.clientX -
            currentGesture.startClientX;

        const deltaY =
            event.clientY -
            currentGesture.startClientY;

        const now = Date.now();

        const elapsed = now - currentGesture.time;

        const wasTap =
            Math.hypot(deltaX, deltaY) < 12 &&
            elapsed < 400;

        if (wasTap) {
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

            return;
        }

        lastTap = null;

        if (scale > MIN_ZOOM) {
            return;
        }

        const wasDismissSwipe =
            Math.abs(deltaY) > DISMISS_THRESHOLD &&
            Math.abs(deltaY) > Math.abs(deltaX) * 1.3;

        if (wasDismissSwipe) {
            closeViewer();
            return;
        }

        const wasHorizontalSwipe =
            Math.abs(deltaX) > SWIPE_THRESHOLD &&
            Math.abs(deltaX) > Math.abs(deltaY) * 1.3;

        if (wasHorizontalSwipe) {
            if (deltaX < 0) {
                nextImage();

            } else {
                previousImage();
            }
        }
    });


    function cancelGesture(event) {
        if (!pointers.has(event.pointerId)) return;

        resetGestures();
    }


    viewport.addEventListener(
        "pointercancel",
        cancelGesture
    );

    viewport.addEventListener(
        "lostpointercapture",
        cancelGesture
    );


    viewport.addEventListener("contextmenu", (event) => {
        event.preventDefault();
    });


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
            console.error(
                "download failed:",
                error
            );

            showToast(
                error.message ||
                "no se ha podido descargar el archivo"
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
            showToast(
                "compartir no está disponible en este dispositivo"
            );

            return;
        }

        shareButton.disabled = true;

        try {
            const downloadData = await getDownloadUrl(
                file.id
            );

            if (!downloadData?.download_url) {
                throw new Error(
                    "no se ha podido obtener el archivo"
                );
            }

            const response = await fetch(
                downloadData.download_url
            );

            if (!response.ok) {
                throw new Error(
                    "no se ha podido obtener el archivo para compartir"
                );
            }

            const blob = await response.blob();

            const sharedFile = new File(
                [blob],
                file.name,
                {
                    type:
                        file.mime_type ||
                        blob.type ||
                        "application/octet-stream",
                }
            );

            if (
                !navigator.canShare({
                    files: [sharedFile],
                })
            ) {
                throw new Error(
                    "este dispositivo no permite compartir archivos"
                );
            }

            await navigator.share({
                files: [sharedFile],
                title: file.name,
            });

        } catch (error) {
            if (error.name === "AbortError") return;

            console.error(
                "share failed:",
                error
            );

            showToast(
                error.message ||
                "no se ha podido compartir"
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
        if (isClosed) return;

        if (
            document.querySelector(
                ".delete-confirmation-backdrop:not([hidden])"
            )
        ) {
            return;
        }

        if (event.key === "Escape") {
            event.preventDefault();

            closeViewer();

            return;
        }

        if (event.key === "ArrowRight") {
            nextImage();

            return;
        }

        if (event.key === "ArrowLeft") {
            previousImage();

            return;
        }

        if (
            event.key === "+" ||
            event.key === "="
        ) {
            zoomAt(
                scale + 0.5,
                {
                    x: viewport.clientWidth / 2,
                    y: viewport.clientHeight / 2,
                }
            );

            return;
        }

        if (event.key === "-") {
            zoomAt(
                scale - 0.5,
                {
                    x: viewport.clientWidth / 2,
                    y: viewport.clientHeight / 2,
                }
            );
        }
    }


    function setBackButton(visible) {
        if (!canGoBack) return;

        try {
            if (visible) {
                TELEGRAM_WEBAPP?.BackButton?.show();

            } else {
                TELEGRAM_WEBAPP?.BackButton?.hide();
            }

        } catch (error) {
            console.warn(
                "tg backbtn unavailable:",
                error
            );
        }
    }


    const observer = new MutationObserver(() => {
        if (!overlay.isConnected) {
            closeViewer();
        }
    });


    function closeViewer() {
        if (isClosed) return;

        isClosed = true;

        observer.disconnect();

        document.body.classList.remove("viewer-open");

        document.removeEventListener(
            "keydown",
            handleKeydown
        );

        window.removeEventListener(
            "resize",
            updateTransform
        );

        loadVersion++;

        activeImageUrl = null;

        resetGestures();

        preloadedImages.clear();

        overlay.remove();

        setBackButton(true);

        if (previousFocus?.isConnected) {
            previousFocus.focus({
                preventScroll: true,
            });
        }
    }


    try {
        document.body.appendChild(overlay);

        document.body.classList.add("viewer-open");

        observer.observe(document.body, {
            childList: true,
        });

        document.addEventListener(
            "keydown",
            handleKeydown
        );

        window.addEventListener(
            "resize",
            updateTransform
        );

        setBackButton(false);

        void showImage(initialIndex).catch((error) => {
            console.error(
                "viewer init failed:",
                error
            );

            closeViewer();

            showToast(
                "no se ha podido abrir la foto"
            );
        });

        closeButton.focus({
            preventScroll: true,
        });

    } catch (error) {
        closeViewer();

        throw error;
    }


    return {
        close: closeViewer,
    };
}