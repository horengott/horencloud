export function renderFolderCards(folders) {
    const fragment = document.createDocumentFragment();

    for (const folder of folders) {
        const card = document.createElement("button");

        card.type = "button";
        card.className = "folder-card";

        card.dataset.folderId = folder.id;
        card.dataset.folderName = folder.name;

        card.setAttribute(
            "aria-label",
            `abrir carpeta ${folder.name}`
        );

        const cover = document.createElement("div");
        cover.className = "folder-card-cover";

        if (folder.cover_url) {
            const image = document.createElement("img");

            image.src = folder.cover_url;
            image.alt = "";
            image.loading = "lazy";
            image.draggable = false;

            cover.appendChild(image);

        } else {
            const icon = document.createElement("span");

            icon.className = "folder-card-icon";
            icon.textContent = "▱";

            cover.appendChild(icon);
        }

        const name = document.createElement("span");
        name.className = "folder-card-name";
        name.textContent = folder.name;

        const type = document.createElement("span");
        type.className = "folder-card-type";
        type.textContent = "CARPETA";

        const information = document.createElement("div");
        information.className = "folder-card-information";

        information.append(name, type);
        card.append(cover, information);

        fragment.appendChild(card);
    }

    return fragment;
}