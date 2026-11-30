import { apiRequest } from "./client.js";

const JSON_HEADERS = {
    "Content-Type": "application/json",
};


export async function listFolders(parentId = null) {
    const params = new URLSearchParams();

    if (parentId !== null) {
        params.set("parent_id", parentId);
    }

    const query = params.toString();
    const endpoint = query ? `/folders?${query}` : "/folders";

    return await apiRequest(endpoint);
}


export async function getFolder(folderId) {
    return await apiRequest(`/folders/${encodeURIComponent(folderId)}`);
}


export async function createFolder(name, parentId = null) {
    return await apiRequest("/folders", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
            name: name,
            parent_id: parentId,
        }),
    });
}


export async function updateFolder(folderId, changes) {
    return await apiRequest(
        `/folders/${encodeURIComponent(folderId)}`,
        {
            method: "PATCH",
            headers: JSON_HEADERS,
            body: JSON.stringify(changes),
        }
    );
}


export async function deleteFolder(folderId) {
    return await apiRequest(
        `/folders/${encodeURIComponent(folderId)}`,
        {
            method: "DELETE",
        }
    );
}


export async function listFolders(parentId = null) {
    const params = new URLSearchParams();

    if (parentId !== null) {
        params.set("parent_id", parentId);
    }

    const query = params.toString();
    const endpoint = query ? `/folders?${query}` : "/folders";

    return await apiRequest(endpoint);
}