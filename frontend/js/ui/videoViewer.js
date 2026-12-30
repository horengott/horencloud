import { getCachedPreviewUrl } from "../services/gallery.js";
import { downloadFile } from "../services/download.js";
import { TELEGRAM_WEBAPP } from "../config.js";
import { openDeleteConfirmation } from "./deleteConfirmation.js";


const SEEK_SECONDS = 10;
const DOUBLE_TAP_INTERVAL = 320;
const CONTROLS_TIMEOUT = 3000;
const CENTER_ZONE = 40;


export function openVideoViewer({
    file,
    canGoBack = false,
    onRefresh = async () => {},
}) {
    if (document.querySelector(".video-viewer-overlay")) {
        return;
    }

    let closed = false;
    let controlsVisible = true;
    let seeking = false;
    let retrying = false;
    let ready = false;

    let controlsTimer = null;
    let tapTimer = null;
    let feedbackTimer = null;
    let messageTimer = null;

    let lastSide = 0;
    let loadVersion = 0;

    const previousFocus = document.activeElement;


    const overlay = document.createElement("section");

    overlay.className = "viewer-overlay video-viewer-overlay";

    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Reproductor de vídeo");


    overlay.innerHTML = `
        <div class="video-stage">

            <video
                class="video-player"
                playsinline
                webkit-playsinline
                preload="metadata"
                disablepictureinpicture
            ></video>

            <div class="video-gesture-surface"></div>

            <div class="video-loading">
                <span class="loading-indicator"></span>
            </div>

            <div class="video-error" hidden>

                <p>No se ha podido reproducir el vídeo</p>

                <button
                    type="button"
                    class="video-retry"
                >
                    Reintentar
                </button>

            </div>

            <div class="video-feedback video-feedback-left">

                <svg
                    viewBox="0 0 24 24"
                    width="32"
                    height="32"
                    fill="currentColor"
                >
                    <path d="M11 5v14l-9-7zM22 5v14l-9-7z"/>
                </svg>

                <span>−10 s</span>

            </div>

            <div class="video-feedback video-feedback-right">

                <svg
                    viewBox="0 0 24 24"
                    width="32"
                    height="32"
                    fill="currentColor"
                >
                    <path d="M2 5v14l9-7zM13 5v14l9-7z"/>
                </svg>

                <span>+10 s</span>

            </div>

            <header class="video-header video-controls">

                <button
                    type="button"
                    class="video-close"
                    aria-label="Cerrar vídeo"
                >
                    ×
                </button>

                <div class="video-heading">
                    <strong class="video-filename"></strong>
                    <span class="video-duration-label"></span>
                </div>

                <button
                    type="button"
                    class="video-mute"
                    aria-label="Silenciar"
                ></button>

            </header>

            <button
                type="button"
                class="video-play-button video-controls"
                aria-label="Reproducir"
                disabled
            >

                <svg
                    class="video-play-icon"
                    viewBox="0 0 24 24"
                    width="36"
                    height="36"
                    fill="currentColor"
                >
                    <path d="M8 5v14l11-7z"/>
                </svg>

                <svg
                    class="video-pause-icon"
                    viewBox="0 0 24 24"
                    width="36"
                    height="36"
                    fill="currentColor"
                    hidden
                >
                    <rect
                        x="6"
                        y="5"
                        width="4"
                        height="14"
                        rx="1"
                    />
                    <rect
                        x="14"
                        y="5"
                        width="4"
                        height="14"
                        rx="1"
                    />
                </svg>

            </button>

            <footer class="video-footer video-controls">

                <div class="video-progress-container">

                    <input
                        class="video-progress"
                        type="range"
                        min="0"
                        max="100"
                        step="0.1"
                        value="0"
                        aria-label="Posición del vídeo"
                        disabled
                    >

                    <div class="video-time">

                        <span class="video-current-time">
                            0:00
                        </span>

                        <span class="video-total-time">
                            0:00
                        </span>

                    </div>

                </div>

                <div class="video-toolbar">

                    <button
                        type="button"
                        class="video-download"
                    >
                        <span>↓</span>
                        <span>Descargar</span>
                    </button>

                    <button
                        type="button"
                        class="video-delete"
                        aria-label="Eliminar vídeo"
                    >
                        <svg
                            width="21"
                            height="21"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.7"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                        >
                            <path d="M3 6h18"/>
                            <path d="M9 6V3h6v3"/>
                            <path d="M5 6l1 15h12l1-15"/>
                            <path d="M10 10v7M14 10v7"/>
                        </svg>
                    </button>

                </div>

            </footer>

            <div
                class="video-message"
                role="status"
                hidden
            ></div>

        </div>
    `;


    const video = overlay.querySelector(".video-player");

    const surface = overlay.querySelector(
        ".video-gesture-surface"
    );

    const filename = overlay.querySelector(
        ".video-filename"
    );

    const durationLabel = overlay.querySelector(
        ".video-duration-label"
    );

    const playButton = overlay.querySelector(
        ".video-play-button"
    );

    const playIcon = overlay.querySelector(
        ".video-play-icon"
    );

    const pauseIcon = overlay.querySelector(
        ".video-pause-icon"
    );

    const closeButton = overlay.querySelector(
        ".video-close"
    );

    const muteButton = overlay.querySelector(
        ".video-mute"
    );

    const progress = overlay.querySelector(
        ".video-progress"
    );

    const currentTime = overlay.querySelector(
        ".video-current-time"
    );

    const totalTime = overlay.querySelector(
        ".video-total-time"
    );

    const loading = overlay.querySelector(
        ".video-loading"
    );

    const errorElement = overlay.querySelector(
        ".video-error"
    );

    const retryButton = overlay.querySelector(
        ".video-retry"
    );

    const feedbackLeft = overlay.querySelector(
        ".video-feedback-left"
    );

    const feedbackRight = overlay.querySelector(
        ".video-feedback-right"
    );

    const downloadButton = overlay.querySelector(
        ".video-download"
    );

    const deleteButton = overlay.querySelector(
        ".video-delete"
    );

    const message = overlay.querySelector(
        ".video-message"
    );


    filename.textContent = file.name;

    document.body.appendChild(overlay);

    document.body.classList.add("viewer-open");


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


    function formatTime(seconds) {
        if (!Number.isFinite(seconds)) {
            return "0:00";
        }

        const value = Math.max(
            0,
            Math.floor(seconds)
        );

        const hours = Math.floor(value / 3600);

        const minutes = Math.floor(
            (value % 3600) / 60
        );

        const remainingSeconds = String(
            value % 60
        ).padStart(2, "0");

        if (hours > 0) {
            return `${hours}:${String(minutes).padStart(2, "0")}:${remainingSeconds}`;
        }

        return `${minutes}:${remainingSeconds}`;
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


    function clearControlsTimer() {
        clearTimeout(controlsTimer);

        controlsTimer = null;
    }


    function scheduleHideControls() {
        clearControlsTimer();

        if (
            closed ||
            video.paused ||
            video.ended ||
            seeking ||
            !controlsVisible
        ) {
            return;
        }

        controlsTimer = setTimeout(() => {
            if (
                !video.paused &&
                !video.ended &&
                !seeking &&
                !closed
            ) {
                setControlsVisible(false);
            }
        }, CONTROLS_TIMEOUT);
    }


    function setControlsVisible(visible) {
        controlsVisible = visible;

        overlay.classList.toggle(
            "video-controls-hidden",
            !visible
        );

        for (const control of overlay.querySelectorAll(
            ".video-controls"
        )) {
            control.inert = !visible;
        }

        if (visible) {
            scheduleHideControls();

        } else {
            clearControlsTimer();
        }
    }


    function toggleControls() {
        if (!errorElement.hidden) return;

        setControlsVisible(!controlsVisible);
    }


    function updatePlayButton() {
        const paused = video.paused || video.ended;

        playIcon.toggleAttribute("hidden", !paused);
        pauseIcon.toggleAttribute("hidden", paused);

        playButton.setAttribute(
            "aria-label",
            paused ? "Reproducir" : "Pausar"
        );
    }


    function updateMuteButton() {
        muteButton.innerHTML = video.muted
            ? `
                <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path d="M11 5L6 9H3v6h3l5 4z"/>
                    <path d="M16 9l6 6M22 9l-6 6"/>
                </svg>
            `
            : `
                <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                >
                    <path d="M11 5L6 9H3v6h3l5 4z"/>
                    <path d="M15 9a4 4 0 0 1 0 6"/>
                    <path d="M18 5a9 9 0 0 1 0 14"/>
                </svg>
            `;

        muteButton.setAttribute(
            "aria-label",
            video.muted
                ? "Activar sonido"
                : "Silenciar"
        );
    }


    function updateProgress() {
        if (seeking) return;

        const duration = video.duration;

        if (
            !Number.isFinite(duration) ||
            duration <= 0
        ) {
            return;
        }

        const percentage =
            video.currentTime / duration * 100;

        progress.value = String(percentage);

        progress.style.setProperty(
            "--video-progress",
            `${percentage}%`
        );

        currentTime.textContent = formatTime(
            video.currentTime
        );

        totalTime.textContent = formatTime(duration);
    }


    async function playVideo() {
        if (closed) return;

        try {
            if (video.ended) {
                video.currentTime = 0;
            }

            await video.play();

            if (closed) return;

            scheduleHideControls();

        } catch (error) {
            if (closed) return;

            if (error.name === "AbortError") return;

            loading.hidden = true;

            setControlsVisible(true);

            updatePlayButton();

            if (error.name !== "NotAllowedError") {
                console.warn(
                    "video playback failed:",
                    error
                );
            }
        }
    }


    function togglePlayback() {
        if (!ready || closed) return;

        if (video.paused || video.ended) {
            void playVideo();

        } else {
            video.pause();
        }

        setControlsVisible(true);
    }


    function showSeekFeedback(side) {
        clearTimeout(feedbackTimer);

        feedbackLeft.classList.remove("is-visible");
        feedbackRight.classList.remove("is-visible");

        const feedback =
            side < 0
                ? feedbackLeft
                : feedbackRight;

        feedback.classList.add("is-visible");

        feedbackTimer = setTimeout(() => {
            feedback.classList.remove("is-visible");
        }, 600);
    }


    function seekVideo(side) {
        if (
            closed ||
            !ready ||
            !Number.isFinite(video.duration)
        ) {
            return;
        }

        const target = Math.max(
            0,
            Math.min(
                video.duration,
                video.currentTime + side * SEEK_SECONDS
            )
        );

        video.currentTime = target;

        updateProgress();

        showSeekFeedback(side);

        scheduleHideControls();
    }


    function clearTap() {
        clearTimeout(tapTimer);

        tapTimer = null;
        lastSide = 0;
    }


    function handleTap(event) {
        if (closed || !errorElement.hidden) return;

        const rect = surface.getBoundingClientRect();

        const x = event.clientX - rect.left;

        const offset = x - rect.width / 2;

        const side =
            Math.abs(offset) < CENTER_ZONE
                ? 0
                : Math.sign(offset);

        if (
            tapTimer !== null &&
            side !== 0 &&
            side === lastSide
        ) {
            clearTap();

            seekVideo(side);

            return;
        }

        clearTap();

        if (side === 0) {
            toggleControls();

            return;
        }

        lastSide = side;

        tapTimer = setTimeout(() => {
            clearTap();

            toggleControls();
        }, DOUBLE_TAP_INTERVAL);
    }


    async function loadVideo(force = false) {
        const requestVersion = ++loadVersion;

        ready = false;

        playButton.disabled = true;
        progress.disabled = true;

        loading.hidden = false;
        errorElement.hidden = true;

        setControlsVisible(true);

        try {
            const url = await getCachedPreviewUrl(
                file.id,
                {
                    force,
                }
            );

            if (
                closed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            if (!url) {
                throw new Error("empty video URL");
            }

            video.src = url;

            video.load();

            void playVideo();

        } catch (error) {
            if (
                closed ||
                requestVersion !== loadVersion
            ) {
                return;
            }

            console.error(
                "video loading failed:",
                error
            );

            loading.hidden = true;
            errorElement.hidden = false;

            setControlsVisible(true);
        }
    }


    video.addEventListener("loadedmetadata", () => {
        if (closed) return;

        ready = true;

        playButton.disabled = false;
        progress.disabled = false;

        durationLabel.textContent = formatTime(
            video.duration
        );

        totalTime.textContent = formatTime(
            video.duration
        );

        updateProgress();

        updatePlayButton();

        if (video.paused) {
            loading.hidden = true;
        }
    });


    video.addEventListener("loadeddata", () => {
        if (closed) return;

        loading.hidden = true;
    });


    video.addEventListener("canplay", () => {
        if (closed) return;

        loading.hidden = true;
        errorElement.hidden = true;

        updatePlayButton();
    });


    video.addEventListener("playing", () => {
        if (closed) return;

        loading.hidden = true;

        updatePlayButton();

        scheduleHideControls();
    });


    video.addEventListener("pause", () => {
        if (closed) return;

        loading.hidden = true;

        updatePlayButton();

        setControlsVisible(true);
    });


    video.addEventListener("waiting", () => {
        if (closed || video.paused) return;

        loading.hidden = false;
    });


    video.addEventListener("seeked", () => {
        if (closed) return;

        loading.hidden = true;

        updateProgress();
    });


    video.addEventListener("timeupdate", updateProgress);


    video.addEventListener("durationchange", () => {
        if (closed) return;

        durationLabel.textContent = formatTime(
            video.duration
        );

        updateProgress();
    });


    video.addEventListener("volumechange", updateMuteButton);


    video.addEventListener("ended", () => {
        if (closed) return;

        updatePlayButton();

        updateProgress();

        setControlsVisible(true);
    });


    video.addEventListener("error", () => {
        if (closed || !video.getAttribute("src")) return;

        const code = video.error?.code;

        if (
            !retrying &&
            (code === 2 || code === 4)
        ) {
            retrying = true;

            void loadVideo(true);

            return;
        }

        ready = false;

        loading.hidden = true;
        errorElement.hidden = false;

        playButton.disabled = true;

        errorElement.querySelector("p").textContent =
            code === 3 || code === 4
                ? "No se puede reproducir este formato en tu dispositivo."
                : "No se ha podido cargar el vídeo.";

        setControlsVisible(true);
    });


    surface.addEventListener("click", handleTap);


    surface.addEventListener("dblclick", (event) => {
        event.preventDefault();
    });


    surface.addEventListener("contextmenu", (event) => {
        event.preventDefault();
    });


    playButton.addEventListener("click", () => {
        clearTap();

        togglePlayback();
    });


    muteButton.addEventListener("click", () => {
        clearTap();

        video.muted = !video.muted;

        updateMuteButton();

        scheduleHideControls();
    });


    progress.addEventListener("pointerdown", () => {
        seeking = true;

        clearControlsTimer();

        clearTap();
    });


    progress.addEventListener("input", () => {
        if (
            !ready ||
            !Number.isFinite(video.duration)
        ) {
            return;
        }

        const percentage = Number(progress.value);

        const target =
            percentage / 100 * video.duration;

        currentTime.textContent = formatTime(target);

        progress.style.setProperty(
            "--video-progress",
            `${percentage}%`
        );

        if (!seeking) {
            video.currentTime = target;
        }
    });


    function finishSeeking() {
        if (!seeking) return;

        seeking = false;

        if (
            ready &&
            Number.isFinite(video.duration)
        ) {
            video.currentTime =
                Number(progress.value) / 100 *
                video.duration;
        }

        scheduleHideControls();
    }


    progress.addEventListener(
        "change",
        finishSeeking
    );

    progress.addEventListener(
        "pointerup",
        finishSeeking
    );

    progress.addEventListener(
        "pointercancel",
        finishSeeking
    );

    progress.addEventListener(
        "lostpointercapture",
        finishSeeking
    );


    retryButton.addEventListener("click", () => {
        retrying = false;

        void loadVideo(true);
    });


    closeButton.addEventListener("click", close);


    downloadButton.addEventListener("click", async () => {
        downloadButton.disabled = true;

        clearControlsTimer();

        try {
            const result = await downloadFile(file.id);

            showMessage(
                result.accepted
                    ? "Descarga solicitada a Telegram"
                    : "Descarga cancelada"
            );

        } catch (error) {
            console.error(
                "video download failed:",
                error
            );

            showMessage(
                "No se ha podido descargar el vídeo"
            );

        } finally {
            downloadButton.disabled = false;

            scheduleHideControls();
        }
    });


    deleteButton.addEventListener("click", () => {
        video.pause();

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


    function handleKeydown(event) {
        if (closed) return;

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

            return;
        }

        if (event.target === progress) return;

        if (event.code === "Space") {
            event.preventDefault();

            togglePlayback();

        } else if (event.key === "ArrowRight") {
            event.preventDefault();

            seekVideo(1);

        } else if (event.key === "ArrowLeft") {
            event.preventDefault();

            seekVideo(-1);

        } else if (event.key.toLowerCase() === "m") {
            video.muted = !video.muted;
        }
    }


    function handleVisibilityChange() {
        if (document.hidden && !closed) {
            video.pause();
        }
    }


    const observer = new MutationObserver(() => {
        if (!overlay.isConnected) {
            close();
        }
    });


    function close() {
        if (closed) return;

        closed = true;

        loadVersion++;

        observer.disconnect();

        clearTap();

        clearControlsTimer();

        clearTimeout(feedbackTimer);
        clearTimeout(messageTimer);

        document.removeEventListener(
            "keydown",
            handleKeydown
        );

        document.removeEventListener(
            "visibilitychange",
            handleVisibilityChange
        );

        video.pause();

        video.removeAttribute("src");

        video.load();

        overlay.remove();

        document.body.classList.remove("viewer-open");

        setBackButton(true);

        if (previousFocus?.isConnected) {
            previousFocus.focus({
                preventScroll: true,
            });
        }
    }


    observer.observe(document.body, {
        childList: true,
    });


    document.addEventListener(
        "keydown",
        handleKeydown
    );


    document.addEventListener(
        "visibilitychange",
        handleVisibilityChange
    );


    setBackButton(false);

    updateMuteButton();

    updatePlayButton();

    void loadVideo();

    closeButton.focus({
        preventScroll: true,
    });


    return {
        close,
    };
}