import { getCachedPreviewUrl } from "./gallery.js";


const PDFJS_PATH = "/static/vendor/pdfjs";

const MAX_THUMBNAILS = 60;
const MAX_CONCURRENT_TASKS = 2;

const thumbnailCache = new Map();
const pendingThumbnails = new Map();
const thumbnailQueue = [];

let pdfLibraryPromise = null;
let runningTasks = 0;


export async function loadPdfLibrary() {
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


export function isPdf(file) {
    const mimeType = (file.mime_type || "")
        .split(";")[0]
        .trim()
        .toLowerCase();

    return (
        mimeType === "application/pdf" ||
        (
            (
                mimeType === "application/octet-stream" ||
                mimeType === ""
            ) &&
            file.name?.toLowerCase().endsWith(".pdf")
        )
    );
}


export function getPdfOptions() {
    return {
        cMapUrl: `${PDFJS_PATH}/web/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl:
            `${PDFJS_PATH}/web/standard_fonts/`,
        wasmUrl: `${PDFJS_PATH}/web/wasm/`,
        isEvalSupported: false,
    };
}


function saveThumbnail(fileId, thumbnail) {
    thumbnailCache.delete(fileId);

    thumbnailCache.set(fileId, thumbnail);

    while (thumbnailCache.size > MAX_THUMBNAILS) {
        const oldestKey = thumbnailCache.keys().next().value;

        thumbnailCache.delete(oldestKey);
    }
}


async function generateThumbnail(file) {
    const [pdfjs, previewUrl] = await Promise.all([
        loadPdfLibrary(),
        getCachedPreviewUrl(file.id),
    ]);

    let loadingTask = null;
    let canvas = null;

    try {
        loadingTask = pdfjs.getDocument({
            url: previewUrl,
            ...getPdfOptions(),
            disableAutoFetch: true,
            disableStream: true,
            rangeChunkSize: 65536,
        });

        const pdf = await loadingTask.promise;

        const page = await pdf.getPage(1);

        const original = page.getViewport({
            scale: 1,
        });

        const scale = Math.min(
            360 / original.width,
            500 / original.height
        );

        const viewport = page.getViewport({
            scale,
        });

        canvas = document.createElement("canvas");

        canvas.width = Math.max(
            1,
            Math.ceil(viewport.width)
        );

        canvas.height = Math.max(
            1,
            Math.ceil(viewport.height)
        );

        const context = canvas.getContext("2d", {
            alpha: false,
        });

        await page.render({
            canvasContext: context,
            viewport,
            background: "#FFFFFF",
        }).promise;

        return canvas.toDataURL("image/webp", 0.85);

    } finally {
        if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
        }

        if (loadingTask) {
            await loadingTask.destroy().catch(() => {});
        }
    }
}


function processQueue() {
    while (
        runningTasks < MAX_CONCURRENT_TASKS &&
        thumbnailQueue.length > 0
    ) {
        const task = thumbnailQueue.shift();

        runningTasks++;

        generateThumbnail(task.file)
            .then((thumbnail) => {
                saveThumbnail(
                    task.file.id,
                    thumbnail
                );

                task.resolve(thumbnail);
            })
            .catch((error) => {
                task.reject(error);
            })
            .finally(() => {
                runningTasks--;

                pendingThumbnails.delete(task.file.id);

                processQueue();
            });
    }
}


export function getPdfThumbnail(file) {
    if (thumbnailCache.has(file.id)) {
        const thumbnail = thumbnailCache.get(file.id);

        thumbnailCache.delete(file.id);
        thumbnailCache.set(file.id, thumbnail);

        return Promise.resolve(thumbnail);
    }

    if (pendingThumbnails.has(file.id)) {
        return pendingThumbnails.get(file.id);
    }

    const request = new Promise((resolve, reject) => {
        thumbnailQueue.push({
            file,
            resolve,
            reject,
        });
    });

    pendingThumbnails.set(file.id, request);

    processQueue();

    return request;
}


export function invalidatePdfThumbnail(fileId) {
    if (fileId === undefined) {
        thumbnailCache.clear();

        return;
    }

    thumbnailCache.delete(fileId);
}