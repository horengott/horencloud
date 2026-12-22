import {
    listFiles,
    getFilePreviewUrl,
} from "../api/files.js";

import { listFolders } from "../api/folders.js";


const GALLERY_CACHE_TTL = 2 * 60 * 1000;
const PREVIEW_CACHE_TTL = 4 * 60 * 1000;

const ROOT_CACHE_KEY = "__root__";

const MAX_PREVIEW_REQUESTS = 6;
const PREVIEW_ROOT_MARGIN = "300px";


const galleryCache = new Map();
const previewCache = new Map();

const previewQueue = [];
const observedPreviews = new Map();

let activePreviewRequests = 0;
let previewObserver = null;


async function fetchPreviewUrl(fileId, force = false) {
    const cached = previewCache.get(fileId);

    if (
        !force &&
        cached?.url &&
        cached.expiresAt > Date.now()
    ) {
        return cached.url;
    }

    if (!force && cached?.promise) {
        return cached.promise;
    }

    let request;

    request = getFilePreviewUrl(fileId)
        .then((result) => {
            const expiresIn = Number(result.expires_in);

            const ttl =
                Number.isFinite(expiresIn) &&
                expiresIn > 0
                    ? Math.max(
                        0,
                        Math.min(
                            expiresIn * 1000 - 60 * 1000,
                            PREVIEW_CACHE_TTL
                        )
                    )
                    : PREVIEW_CACHE_TTL;

            if (
                previewCache.get(fileId)?.promise === request
            ) {
                previewCache.set(fileId, {
                    url: result.preview_url,
                    expiresAt: Date.now() + ttl,
                });
            }

            return result.preview_url;
        })
        .catch((error) => {
            if (
                previewCache.get(fileId)?.promise === request
            ) {
                previewCache.delete(fileId);
            }

            throw error;
        });

    previewCache.set(fileId, {
        promise: request,
    });

    return request;
}


export async function getCachedPreviewUrl(
    fileId,
    { force = false } = {}
) {
    return fetchPreviewUrl(fileId, force);
}


export function getAvailablePreviewUrl(fileId) {
    const cached = previewCache.get(fileId);

    if (
        cached?.url &&
        cached.expiresAt > Date.now()
    ) {
        return cached.url;
    }

    return null;
}


function processPreviewQueue() {
    while (
        activePreviewRequests < MAX_PREVIEW_REQUESTS &&
        previewQueue.length > 0
    ) {
        const task = previewQueue.shift();

        if (!task.element.isConnected) {
            continue;
        }

        activePreviewRequests++;

        void Promise.resolve()
            .then(() => {
                return getCachedPreviewUrl(task.fileId);
            })
            .then((url) => {
                if (!task.element.isConnected || !url) {
                    return;
                }

                task.onLoaded(url);
            })
            .catch((error) => {
                if (!task.element.isConnected) return;

                console.warn(
                    `cant generate preview for ${task.fileId}`,
                    error
                );

                task.onError?.(error);
            })
            .finally(() => {
                activePreviewRequests--;

                processPreviewQueue();
            });
    }
}


function enqueuePreview(task) {
    if (!task.element.isConnected) return;

    previewQueue.push(task);

    processPreviewQueue();
}


function cleanupDetachedPreviews() {
    for (const [element] of observedPreviews) {
        if (element.isConnected) continue;

        previewObserver?.unobserve(element);

        observedPreviews.delete(element);
    }

    for (
        let index = previewQueue.length - 1;
        index >= 0;
        index--
    ) {
        if (!previewQueue[index].element.isConnected) {
            previewQueue.splice(index, 1);
        }
    }
}


function getPreviewObserver() {
    if (previewObserver) {
        return previewObserver;
    }

    if (typeof IntersectionObserver === "undefined") {
        return null;
    }

    previewObserver = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                const element = entry.target;

                const task = observedPreviews.get(element);

                if (!task) continue;

                if (!element.isConnected) {
                    previewObserver.unobserve(element);
                    observedPreviews.delete(element);
                    continue;
                }

                if (!entry.isIntersecting) continue;

                previewObserver.unobserve(element);

                observedPreviews.delete(element);

                enqueuePreview(task);
            }
        },
        {
            root: null,
            rootMargin: PREVIEW_ROOT_MARGIN,
            threshold: 0,
        }
    );

    return previewObserver;
}


export function observeGalleryPreview(
    element,
    fileId,
    onLoaded,
    onError,
    { immediate = false } = {}
) {
    if (!element || !fileId) return;

    const cachedUrl = getAvailablePreviewUrl(fileId);

    if (cachedUrl) {
        onLoaded(cachedUrl);

        return;
    }

    const task = {
        element,
        fileId,
        onLoaded,
        onError,
    };

    queueMicrotask(() => {
        if (!element.isConnected) return;

        if (immediate) {
            enqueuePreview(task);

            return;
        }

        const observer = getPreviewObserver();

        if (!observer) {
            enqueuePreview(task);

            return;
        }

        observedPreviews.set(element, task);

        observer.observe(element);
    });
}


async function fetchGalleryContents(folderId) {
    const [folders, files] = await Promise.all([
        listFolders(folderId),
        listFiles(folderId),
    ]);

    return {
        folders: folders.map(folder => ({
            ...folder,
            cover_url: null,
        })),

        files: files.map(file => ({
            ...file,
            preview_url: null,
        })),
    };
}


async function hydrateGalleryPreviews(data) {
    const previewIds = new Set();

    for (const file of data.files) {
        if (file.mime_type?.startsWith("image/")) {
            previewIds.add(file.id);
        }
    }

    for (const folder of data.folders) {
        if (folder.cover_file_id) {
            previewIds.add(folder.cover_file_id);
        }
    }

    const ids = [...previewIds];
    const previewMap = new Map();

    let nextIndex = 0;

    async function worker() {
        while (nextIndex < ids.length) {
            const fileId = ids[nextIndex++];

            try {
                const url = await getCachedPreviewUrl(fileId);

                previewMap.set(fileId, url);

            } catch (error) {
                console.warn(
                    `cant generate preview for ${fileId}`,
                    error
                );

                previewMap.set(fileId, null);
            }
        }
    }

    await Promise.all(
        Array.from(
            {
                length: Math.min(
                    MAX_PREVIEW_REQUESTS,
                    ids.length
                ),
            },
            () => worker()
        )
    );

    return {
        folders: data.folders.map(folder => ({
            ...folder,

            cover_url: folder.cover_file_id
                ? previewMap.get(folder.cover_file_id) ?? null
                : null,
        })),

        files: data.files.map(file => ({
            ...file,

            preview_url: previewMap.get(file.id) ?? null,
        })),
    };
}


// gallery cache


async function loadGalleryMetadata(
    folderId,
    force
) {
    const cacheKey = folderId ?? ROOT_CACHE_KEY;

    const cached = galleryCache.get(cacheKey);

    if (
        !force &&
        cached?.data &&
        cached.expiresAt > Date.now()
    ) {
        console.log("gallery cache hit");

        return cached.data;
    }

    if (!force && cached?.promise) {
        console.log("gallery cache pending");

        return cached.promise;
    }

    console.log("gallery cache miss");

    let request;

    request = fetchGalleryContents(folderId)
        .then((data) => {
            if (
                galleryCache.get(cacheKey)?.promise === request
            ) {
                galleryCache.set(cacheKey, {
                    data,
                    expiresAt: Date.now() + GALLERY_CACHE_TTL,
                });
            }

            return data;
        })
        .catch((error) => {
            if (
                galleryCache.get(cacheKey)?.promise === request
            ) {
                galleryCache.delete(cacheKey);
            }

            throw error;
        });

    galleryCache.set(cacheKey, {
        promise: request,
    });

    return request;
}


export async function loadGalleryContents(
    folderId = null,
    {
        force = false,
        progressive = false,
    } = {}
) {
    cleanupDetachedPreviews();

    const data = await loadGalleryMetadata(
        folderId,
        force
    );

    if (progressive) {
        return data;
    }

    return hydrateGalleryPreviews(data);
}


export function invalidateGalleryCache(folderId) {
    if (arguments.length === 0) {
        galleryCache.clear();
        previewCache.clear();

        return;
    }

    galleryCache.delete(
        folderId ?? ROOT_CACHE_KEY
    );
}