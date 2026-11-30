import {
    createUploadUrl,
    confirmUpload,
} from "../api/files.js";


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

    try {
        const response = await fetch(uploadData.upload_url, {
            method: "PUT",
            headers: {
                "Content-Type": contentType,
            },
            body: file,
        });

        if (!response.ok) {
            const details = await response.text().catch(() => "");

            throw new Error(
                `r2 upload failed: ${response.status} ${details}`
            );
        }

        return await confirmUpload(uploadData.upload_id);

    } catch (error) {
        error.uploadId = uploadData.upload_id;
        throw error;
    }
}
