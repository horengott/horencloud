import {
    createUploadUrl,
    confirmUpload,
} from "../api/files.js";


const MAX_UPLOAD_RETRIES = 2;
const RETRY_DELAY = 1000;


function sleep(milliseconds) {
    return new Promise(resolve => {
        setTimeout(resolve, milliseconds);
    });
}


function uploadToR2(
    url,
    file,
    contentType,
    onProgress
) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();

        xhr.open("PUT", url, true);

        xhr.setRequestHeader(
            "Content-Type",
            contentType
        );


        xhr.upload.addEventListener("progress", (event) => {
            if (!event.lengthComputable) return;

            onProgress({
                loaded: event.loaded,
                total: file.size,

                percentage: Math.min(
                    100,
                    Math.round(
                        event.loaded / file.size * 100
                    )
                ),

                status: "uploading",
            });
        });


        xhr.addEventListener("load", () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                resolve();
                return;
            }

            const error = new Error(
                `r2 upload failed: ${xhr.status}`
            );

            error.status = xhr.status;

            error.retryable =
                xhr.status === 408 ||
                xhr.status === 429 ||
                xhr.status >= 500;

            reject(error);
        });


        xhr.addEventListener("error", () => {
            const error = new Error(
                "error de conexión durante la subida"
            );

            error.retryable = true;

            reject(error);
        });


        xhr.addEventListener("abort", () => {
            const error = new Error(
                "subida cancelada"
            );

            error.retryable = false;

            reject(error);
        });


        xhr.addEventListener("timeout", () => {
            const error = new Error(
                "tiempo de espera agotado"
            );

            error.retryable = true;

            reject(error);
        });


        xhr.send(file);
    });
}


export async function uploadFile(
    file,
    folderId = null,
    {
        onProgress = () => {},
    } = {}
) {
    if (!(file instanceof File)) {
        throw new TypeError("expected a File object");
    }

    if (file.size <= 0) {
        throw new Error("cant upload empty file");
    }

    const contentType =
        file.type || "application/octet-stream";


    onProgress({
        loaded: 0,
        total: file.size,
        percentage: 0,
        status: "preparing",
    });


    const uploadData = await createUploadUrl({
        filename: file.name,
        content_type: contentType,
        size: file.size,
        folder_id: folderId,
    });


    if (
        !uploadData?.upload_url ||
        !uploadData?.upload_id
    ) {
        throw new Error(
            "backend didnt return valid upload data"
        );
    }


    try {
        for (
            let attempt = 0;
            attempt <= MAX_UPLOAD_RETRIES;
            attempt++
        ) {
            try {
                onProgress({
                    loaded: 0,
                    total: file.size,
                    percentage: 0,
                    status: "uploading",
                });

                await uploadToR2(
                    uploadData.upload_url,
                    file,
                    contentType,
                    onProgress
                );

                break;

            } catch (error) {
                const canRetry =
                    error.retryable &&
                    attempt < MAX_UPLOAD_RETRIES;

                if (!canRetry) {
                    throw error;
                }

                onProgress({
                    loaded: 0,
                    total: file.size,
                    percentage: 0,
                    status: "retrying",
                });

                await sleep(
                    RETRY_DELAY * Math.pow(2, attempt)
                );
            }
        }


        onProgress({
            loaded: file.size,
            total: file.size,
            percentage: 100,
            status: "confirming",
        });


        const uploadedFile = await confirmUpload(
            uploadData.upload_id
        );


        onProgress({
            loaded: file.size,
            total: file.size,
            percentage: 100,
            status: "completed",
        });


        return uploadedFile;

    } catch (error) {
        error.uploadId = uploadData.upload_id;

        onProgress({
            total: file.size,
            status: "failed",
        });

        throw error;
    }
}