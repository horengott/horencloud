import {
    observeGalleryPreview,
} from "../services/gallery.js";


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


        // Show the default icon immediately.
        const icon = document.createElement("span");

        icon.className = "folder-card-icon";
        icon.textContent = "▱";

        cover.appendChild(icon);


        if (folder.cover_file_id) {
            const image = document.createElement("img");

            image.alt = "";
            image.decoding = "async";
            image.draggable = false;

            image.hidden = true;

            image.addEventListener("load", () => {
                if (!card.isConnected) return;

                image.hidden = false;
                icon.hidden = true;
            });


            image.addEventListener("error", () => {
                image.hidden = true;
                icon.hidden = false;
            });


            cover.appendChild(image);


            observeGalleryPreview(
                card,
                folder.cover_file_id,

                (previewUrl) => {
                    if (!card.isConnected) return;

                    folder.cover_url = previewUrl;

                    image.src = previewUrl;

                    if (
                        image.complete &&
                        image.naturalWidth > 0
                    ) {
                        image.hidden = false;
                        icon.hidden = true;
                    }
                },

                () => {
                    image.hidden = true;
                    icon.hidden = false;
                }
            );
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