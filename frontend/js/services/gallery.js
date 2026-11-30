import {
    listFiles,
    getFilePreviewUrl,
} from "../api/files.js";

import { listFolders } from "../api/folders.js";


export async function loadGalleryContents(folderId = null) {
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
                const result = await getFilePreviewUrl(fileId);

                return [fileId, result.preview_url];

            } catch (error) {
                console.warn(
                    `cant generate preview for ${fileId}:`,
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