import { apiRequest } from "./client.js";

const JSON_HEADERS = {
    "Content-Type": "application/json",
};


export async function listFiles(folderId = null) {
    const params = new URLSearchParams();

    if (folderId !== null) {
        params.set("folder_id", folderId);
    }

    const query = params.toString();
    const endpoint = query ? `/files?${query}` : "/files";

    return await apiRequest(endpoint);
}


export async function getFile(fileId) {
    return await apiRequest(
        `/files/${encodeURIComponent(fileId)}`
    );
}


export async function updateFile(fileId, changes) {
    return await apiRequest(
        `/files/${encodeURIComponent(fileId)}`,
        {
            method: "PATCH",
            headers: JSON_HEADERS,
            body: JSON.stringify(changes),
        }
    );
}


export async function deleteFile(fileId) {
    return await apiRequest(
        `/files/${encodeURIComponent(fileId)}`,
        {
            method: "DELETE",
        }
    );
}


export async function createUploadUrl(payload) {
    return await apiRequest("/files/upload-url", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(payload),
    });
}


export async function confirmUpload(uploadId) {
    return await apiRequest("/files/confirm-upload", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
            upload_id: uploadId,
        }),
    });
}


export async function getDownloadUrl(fileId) {
    return await apiRequest(
        `/files/${encodeURIComponent(fileId)}/download-url`
    );
}


export async function getFilePreviewUrl(fileId) {
    return await apiRequest(
        `/files/${encodeURIComponent(fileId)}/preview-url`
    );
}