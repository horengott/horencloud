import {
    listFiles,
    getFilePreviewUrl,
} from "../api/files.js";

import { listFolders } from "../api/folders.js";

const GALLERY_CACHE_TTL = 2 * 60 * 1000;
const PREVIEW_CACHE_TTL = 4 * 60 * 1000;
const ROOT_CACHE_KEY = "__root__";

const galleryCache = new Map();
const previewCache = new Map();

async function fetchPreviewUrl(fileId, force = false) {
    const cached = previewCache.get(fileId);

    if (!force && cached?.url && cached.expiresAt > Date.now()) {
        return cached.url;
    }

    if (!force && cached?.promise) {
        return cached.promise;
    }

    let request;

    request = getFilePreviewUrl(fileId)
        .then((result) => {
            const expiresIn = Number(result.expires_in);

            const ttl = Number.isFinite(expiresIn) && expiresIn > 0
                ? Math.max(
                    0,
                    Math.min(
                        expiresIn * 1000 - 60 * 1000,
                        PREVIEW_CACHE_TTL
                    )
                )
                : PREVIEW_CACHE_TTL;

            if (previewCache.get(fileId)?.promise === request) {
                previewCache.set(fileId, {
                    url: result.preview_url,
                    expiresAt: Date.now() + ttl,
                });
            }

            return result.preview_url;
        })
        .catch((error) => {
            if (previewCache.get(fileId)?.promise === request) {
                previewCache.delete(fileId);
            }

            throw error;
        });

    previewCache.set(fileId, { promise: request });

    return request;
}

export async function getCachedPreviewUrl(fileId, { force = false } = {}) {
    return fetchPreviewUrl(fileId, force);
}

async function fetchGalleryContents(folderId) {
    const [folders, files] = await Promise.all([
        listFolders(folderId),
        listFiles(folderId),
    ]);

    const previewIds = new Set();

    for (const file of files) {
        if (file.mime_type?.startsWith("image/")) {
            previewIds.add(file.id);
        }
    }

    for (const folder of folders) {
        if (folder.cover_file_id) {
            previewIds.add(folder.cover_file_id);
        }
    }

    const previewResults = await Promise.all(
        [...previewIds].map(async (fileId) => {
            try {
                const previewUrl = await fetchPreviewUrl(fileId);

                return [fileId, previewUrl];
            } catch (error) {
                console.warn(
                    `cant generate preview for ${fileId}`,
                    error
                );

                return [fileId, null];
            }
        })
    );

    const previewMap = new Map(previewResults);

    const foldersWithPreviews = folders.map((folder) => ({
        ...folder,
        cover_url: folder.cover_file_id
            ? previewMap.get(folder.cover_file_id) ?? null
            : null,
    }));

    const filesWithPreviews = files.map((file) => ({
        ...file,
        preview_url: previewMap.get(file.id) ?? null,
    }));

    return {
        folders: foldersWithPreviews,
        files: filesWithPreviews,
    };
}

export async function loadGalleryContents(folderId = null, { force = false } = {}) {
    const cacheKey = folderId ?? ROOT_CACHE_KEY;
    const cached = galleryCache.get(cacheKey);

    if (!force && cached?.data && cached.expiresAt > Date.now()) {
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
            if (galleryCache.get(cacheKey)?.promise === request) {
                galleryCache.set(cacheKey, {
                    data,
                    expiresAt: Date.now() + GALLERY_CACHE_TTL,
                });
            }

            return data;
        })
        .catch((error) => {
            if (galleryCache.get(cacheKey)?.promise === request) {
                galleryCache.delete(cacheKey);
            }

            throw error;
        });

    galleryCache.set(cacheKey, { promise: request });

    return request;
}

export function invalidateGalleryCache(folderId) {
    if (arguments.length === 0) {
        galleryCache.clear();
        previewCache.clear();
        return;
    }

    galleryCache.delete(folderId ?? ROOT_CACHE_KEY);
    previewCache.clear();
}