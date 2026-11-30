export function renderGallery(root, { backendUser, telegramUser }) {
    const firstName =
        backendUser?.first_name ||
        telegramUser?.first_name ||
        "huy";

    const photoUrl = telegramUser?.photo_url || null;

    root.innerHTML = `
        <section class="gallery-screen">

            <header class="gallery-header">

                <div class="gallery-greeting">
                    <p class="eyebrow">TU ESPACIO PERSONAL</p>

                    <h1>
                        Hola,
                        <span data-first-name></span>
                    </h1>

                    <p class="gallery-subtitle">
                        Tus recuerdos, siempre contigo.
                    </p>
                </div>

                <div class="profile-avatar">
                    <img
                        data-profile-photo
                        alt="Foto de perfil"
                        hidden
                    >

                    <span data-profile-initial></span>
                </div>

            </header>


            <main class="gallery-content">

                <section class="gallery-section">
                    <div class="section-heading">
                        <div>
                            <p class="eyebrow">TU BIBLIOTECA</p>
                            <h2>Todo en su sitio</h2>
                        </div>
                    </div>

                    <div class="gallery-empty-state">

                        <div class="empty-state-icon">
                            <span>✳</span>
                        </div>

                        <h3>Tu espacio está preparado</h3>

                        <p>
                            Crea tu primera carpeta o sube una fotografía
                            para empezar a construir tu galería.
                        </p>

                    </div>
                </section>

            </main>


            <!-- Floating add button -->
            <button
                type="button"
                class="add-button"
                aria-expanded="false"
                aria-controls="add-menu"
            >
                <span class="add-button-icon">+</span>
                <span>Añadir</span>
            </button>


            <!-- Add menu backdrop -->
            <button
                type="button"
                class="add-menu-backdrop"
                aria-label="Cerrar menú"
                tabindex="-1"
            ></button>


            <!-- Add menu -->
            <section
                class="add-menu-sheet"
                id="add-menu"
                role="dialog"
                aria-modal="true"
                aria-label="Añadir contenido"
                aria-hidden="true"
            >

                <div class="add-menu-handle"></div>

                <p class="eyebrow">NUEVO CONTENIDO</p>

                <h2>¿Qué quieres añadir?</h2>

                <button
                    type="button"
                    class="add-menu-option"
                    data-action="create-folder"
                >
                    <span class="add-option-icon">▱</span>

                    <span class="add-option-text">
                        <strong>Crear carpeta</strong>
                        <small>Organiza tus archivos</small>
                    </span>

                    <span class="add-option-arrow">›</span>
                </button>

                <button
                    type="button"
                    class="add-menu-option"
                    data-action="upload-file"
                >
                    <span class="add-option-icon">↑</span>

                    <span class="add-option-text">
                        <strong>Subir archivo</strong>
                        <small>Fotos, vídeos y documentos</small>
                    </span>

                    <span class="add-option-arrow">›</span>
                </button>

            </section>

        </section>
    `;


    const nameElement = root.querySelector("[data-first-name]");
    const photoElement = root.querySelector("[data-profile-photo]");
    const initialElement = root.querySelector("[data-profile-initial]");

    nameElement.textContent = firstName;

    initialElement.textContent = firstName
        .charAt(0)
        .toUpperCase();

    if (photoUrl) {
        photoElement.src = photoUrl;

        photoElement.addEventListener("load", () => {
            photoElement.hidden = false;
            initialElement.hidden = true;
        });

        photoElement.addEventListener("error", () => {
            photoElement.hidden = true;
            initialElement.hidden = false;
        });
    }


    const galleryScreen = root.querySelector(".gallery-screen");
    const addButton = root.querySelector(".add-button");
    const backdrop = root.querySelector(".add-menu-backdrop");
    const addMenu = root.querySelector(".add-menu-sheet");

    function openAddMenu() {
        galleryScreen.classList.add("add-menu-open");

        addButton.setAttribute("aria-expanded", "true");
        addMenu.setAttribute("aria-hidden", "false");

        root.querySelector(".add-menu-option")?.focus();
    }

    function closeAddMenu() {
        galleryScreen.classList.remove("add-menu-open");

        addButton.setAttribute("aria-expanded", "false");
        addMenu.setAttribute("aria-hidden", "true");
    }

    addButton.addEventListener("click", openAddMenu);

    backdrop.addEventListener("click", closeAddMenu);


    addMenu.querySelectorAll("[data-action]").forEach((button) => {
        button.addEventListener("click", () => {
            const action = button.dataset.action;

            const message = action === "create-folder"
                ? "La creación de carpetas será el siguiente paso."
                : "La subida de archivos se conectará a continuación.";

            closeAddMenu();

            showToast(message);
        });
    });


    function handleEscape(event) {
        if (event.key === "Escape") {
            closeAddMenu();
        }
    }

    document.addEventListener("keydown", handleEscape);
}


function showToast(message) {
    const toastRoot = document.querySelector("#toast-root");

    const toast = document.createElement("div");

    toast.className = "toast";
    toast.textContent = message;

    toastRoot.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.add("is-visible");
    });

    window.setTimeout(() => {
        toast.classList.remove("is-visible");

        window.setTimeout(() => toast.remove(), 250);
    }, 2500);
}
