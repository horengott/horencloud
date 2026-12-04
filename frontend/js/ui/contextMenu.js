const CARD_SELECTOR = [
    ".folder-card[data-folder-id]",
    ".file-card[data-file-id]",
].join(", ");

const LONG_PRESS_DELAY = 500;
const MOVE_TOLERANCE = 12;


export function initializeContextMenu(
    galleryScreen,
    {
        resolveItem,
        onSelect,
        onAction,
        isSelectionActive = () => false,
    },
) {
    let pressTimer = null;
    let pressStart = null;

    let currentItem = null;
    let longPressTriggered = false;
    let suppressNextClick = false;


    const menuContainer = document.createElement("div");

    menuContainer.className = "context-menu-container";

    menuContainer.innerHTML = `
        <button
            type="button"
            class="context-menu-backdrop"
            aria-label="Cerrar menú contextual"
            tabindex="-1"
        ></button>

        <section
            class="context-menu-sheet"
            role="dialog"
            aria-modal="true"
            aria-hidden="true"
            aria-label="Acciones del elemento"
        >
            <div class="context-menu-handle"></div>

            <div class="context-menu-heading">
                <p class="eyebrow">ACCIONES</p>
                <h2 class="context-menu-title"></h2>
                <p class="context-menu-type"></p>
            </div>

            <div class="context-menu-actions"></div>
        </section>
    `;

    galleryScreen.appendChild(menuContainer);

    const backdrop = menuContainer.querySelector(
        ".context-menu-backdrop"
    );

    const sheet = menuContainer.querySelector(
        ".context-menu-sheet"
    );

    const title = menuContainer.querySelector(
        ".context-menu-title"
    );

    const typeLabel = menuContainer.querySelector(
        ".context-menu-type"
    );

    const actionsContainer = menuContainer.querySelector(
        ".context-menu-actions"
    );


    const actions = [
        {
            id: "move",
            label: "Mover",
            description: "Cambiar de carpeta",
            icon: "↗",
        },
        {
            id: "select",
            label: "Seleccionar",
            description: "Añadir a la selección",
            icon: "○",
        },
        {
            id: "edit",
            label: "Editar",
            description: "Cambiar nombre o portada",
            icon: "✎",
            foldersOnly: true,
        },
        {
            id: "delete",
            label: "Eliminar",
            description: "Eliminar este elemento",
            icon: "⌫",
            destructive: true,
        },
    ];


    function open(item) {
        currentItem = item;

        title.textContent = item.name;

        typeLabel.textContent =
            item.type === "folder" ? "CARPETA" : "ARCHIVO";

        const availableActions = actions.filter((action) => {
            return !action.foldersOnly || item.type === "folder";
        });

        actionsContainer.innerHTML = availableActions
            .map((action) => `
                <button
                    type="button"
                    class="context-menu-action ${
                        action.destructive ? "is-destructive" : ""
                    }"
                    data-context-action="${action.id}"
                >
                    <span class="context-action-icon">
                        ${action.icon}
                    </span>

                    <span class="context-action-text">
                        <strong>${action.label}</strong>
                        <small>${action.description}</small>
                    </span>

                    <span class="context-action-arrow">›</span>
                </button>
            `)
            .join("");

        galleryScreen.classList.add("context-menu-open");

        sheet.setAttribute("aria-hidden", "false");

        sheet.querySelector("button")?.focus();
    }


    function close() {
        galleryScreen.classList.remove("context-menu-open");

        sheet.setAttribute("aria-hidden", "true");

        currentItem = null;
    }


    backdrop.addEventListener("click", close);


    actionsContainer.addEventListener("click", async (event) => {
        const button = event.target.closest("[data-context-action]");

        if (!button || !currentItem) return;

        const action = button.dataset.contextAction;
        const item = currentItem;

        close();

        if (action === "select") {
            onSelect(item);
            return;
        }

        await onAction(action, item);
    });


    function getCard(target) {
        const card = target.closest(CARD_SELECTOR);

        if (!card || !galleryScreen.contains(card)) {
            return null;
        }

        if (target.closest("[data-no-context-menu]")) {
            return null;
        }

        return card;
    }


    function openFromCard(card) {
        const item = resolveItem(card);

        if (!item) return;

        open(item);
    }


    galleryScreen.addEventListener("pointerdown", (event) => {
        if (isSelectionActive()) {
            clearTimeout(pressTimer);
            pressStart = null;
            return;
        }

        const card = getCard(event.target);

        if (!card) return;

        if (event.pointerType === "mouse" && event.button !== 0) {
            return;
        }

        clearTimeout(pressTimer);

        longPressTriggered = false;

        pressStart = {
            x: event.clientX,
            y: event.clientY,
            pointerId: event.pointerId,
            card,
        };

        pressTimer = window.setTimeout(() => {
            if (!pressStart || isSelectionActive()) return;

            longPressTriggered = true;
            suppressNextClick = true;

            openFromCard(pressStart.card);

            window.setTimeout(() => {
                suppressNextClick = false;
            }, 1200);

        }, LONG_PRESS_DELAY);
    });


    galleryScreen.addEventListener("pointermove", (event) => {
        if (!pressStart) return;

        if (event.pointerId !== pressStart.pointerId) return;

        const deltaX = event.clientX - pressStart.x;
        const deltaY = event.clientY - pressStart.y;

        const movedTooFar =
            Math.abs(deltaX) > MOVE_TOLERANCE ||
            Math.abs(deltaY) > MOVE_TOLERANCE;

        if (movedTooFar) {
            clearTimeout(pressTimer);
            pressStart = null;
        }
    });


    function finishPress(event) {
        if (
            pressStart &&
            event.pointerId !== pressStart.pointerId
        ) {
            return;
        }

        clearTimeout(pressTimer);

        pressStart = null;
    }


    galleryScreen.addEventListener("pointerup", finishPress);
    galleryScreen.addEventListener("pointercancel", finishPress);


    galleryScreen.addEventListener(
        "click",
        (event) => {
            if (!suppressNextClick) return;

            const card = getCard(event.target);

            if (!card) return;

            event.preventDefault();
            event.stopImmediatePropagation();

            suppressNextClick = false;
        },
        true
    );


    galleryScreen.addEventListener("contextmenu", (event) => {
        const card = getCard(event.target);

        if (!card) return;

        if (isSelectionActive()) {
            event.preventDefault();
            return;
        }

        event.preventDefault();

        openFromCard(card);
    });


    function handleEscape(event) {
        if (event.key === "Escape") {
            close();
        }
    }

    document.addEventListener("keydown", handleEscape);


    return {
        close,

        destroy() {
            clearTimeout(pressTimer);
            document.removeEventListener("keydown", handleEscape);
            menuContainer.remove();
        },
    };
}