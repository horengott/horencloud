import { apiRequest } from "./client.js";
import { TELEGRAM_WEBAPP } from "../config.js";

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
    return await apiRequest(`/files/${encodeURIComponent(fileId)}`);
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


export async function uploadFile(file, folderId = null) {
    if (!(file instanceof File)) {
        throw new TypeError("expected a File object");
    }

    if (file.size <= 0) {
        throw new Error("cant upload empty file");
    }

    const contentType = file.type || "application/octet-stream";

    const uploadData = await createUploadUrl({
        filename: file.name,
        content_type: contentType,
        size: file.size,
        folder_id: folderId,
    });

    const uploadResponse = await fetch(uploadData.upload_url, {
        method: "PUT",
        headers: {
            "Content-Type": contentType,
        },
        body: file,
    });

    if (!uploadResponse.ok) {
        const errorDetails = await uploadResponse.text().catch(() => "");

        throw new Error(
            `R2 upload failed: ${uploadResponse.status} ${errorDetails}`
        );
    }

    try {
        return await confirmUpload(uploadData.upload_id);
    } catch (error) {
        const confirmationError = new Error(
            "file was uploaded to r2, but the backend doesnt confirm it"
        );

        confirmationError.uploadId = uploadData.upload_id;

        throw confirmationError;
    }
}


export async function downloadFile(fileId) {
    const file = await getFile(fileId);

    const { download_url: downloadUrl } = await getDownloadUrl(fileId);

    if (!downloadUrl) {
        throw new Error("backend didnt return a download url");
    }

    if (typeof TELEGRAM_WEBAPP.downloadFile !== "function") {
        throw new Error(
            "telegram native download api isnt available"
        );
    }

    return new Promise((resolve, reject) => {
        try {
            TELEGRAM_WEBAPP.downloadFile(
                {
                    url: downloadUrl,
                    file_name: file.name,
                },
                (accepted) => {
                    resolve({
                        accepted,
                        file,
                    });
                }
            );
        } catch (error) {
            reject(error);
        }
    });
}

