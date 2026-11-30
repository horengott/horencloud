import {
    getFile,
    getDownloadUrl,
} from "../api/files.js";

import { TELEGRAM_WEBAPP } from "../config.js";


export async function downloadFile(fileId) {
    if (typeof TELEGRAM_WEBAPP?.downloadFile !== "function") {
        throw new Error(
            "tg native download api isnt available"
        );
    }

    const file = await getFile(fileId);

    const downloadData = await getDownloadUrl(fileId);

    if (!downloadData?.download_url) {
        throw new Error("backend didnt return  download url");
    }

    return new Promise((resolve, reject) => {
        try {
            TELEGRAM_WEBAPP.downloadFile(
                {
                    url: downloadData.download_url,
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
