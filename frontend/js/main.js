import { authenticateTelegram } from "./api/auth.js";
import { getCurrentUser } from "./api/users.js";

import { listFiles } from "./api/files.js";
import { uploadFile } from "./services/upload.js";
import { downloadFile } from "./services/download.js";

async function initializeApp() {
    try {
        console.log("app iniciando");

        await authenticateTelegram();

        console.log("autenticacion correcta");

        const user = await getCurrentUser();

        console.log("backend conectado");
        console.log("nash user:", user);

        initializeFileTest();

    } catch (error) {
        console.error("error", error);
    }
}


function initializeFileTest() {
    const fileInput = document.querySelector("#upload-file-input");
    const uploadButton = document.querySelector("#upload-file-button");
    const downloadButton = document.querySelector("#download-file-button");
    const status = document.querySelector("#upload-status");

    let selectedFile = null;
    let lastUploadedFileId = null;

    fileInput.addEventListener("change", () => {
        selectedFile = fileInput.files[0] ?? null;

        uploadButton.disabled = !selectedFile;

        if (selectedFile) {
            status.textContent = `selected: ${selectedFile.name}`;
        }
    });

    uploadButton.addEventListener("click", async () => {
        if (!selectedFile) return;

        uploadButton.disabled = true;
        status.textContent = "uploading...";

        try {
            const savedFile = await uploadFile(selectedFile);

            lastUploadedFileId = savedFile.id;

            console.log("uploaded file:", savedFile);

            status.textContent = `upload successful: ${savedFile.name}`;

            downloadButton.disabled = false;

            const files = await listFiles(savedFile.folder_id);

            console.log("files in this folder:", files);

        } catch (error) {
            console.error("upload error:", error);

            status.textContent = `upload failed: ${error.message}`;

            if (error.uploadId) {
                console.error("pending upload ID:", error.uploadId);
            }

        } finally {
            uploadButton.disabled = !selectedFile;
        }
    });

    downloadButton.addEventListener("click", async () => {
        if (!lastUploadedFileId) return;

        try {
            status.textContent = "downloading...";

            const result = await downloadFile(lastUploadedFileId);

            if (result.accepted) {
                status.textContent = "Telegram accepted the download request.";
            } else {
                status.textContent = "Download cancelled.";
            }

        } catch (error) {
            console.error("download error:", error);
            status.textContent = `download failed: ${error.message}`;
        }
    });
}


initializeApp();
