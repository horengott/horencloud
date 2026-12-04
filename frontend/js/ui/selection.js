const CARD_SELECTOR = [
    ".folder-card[data-folder-id]",
    ".file-card[data-file-id]",
].join(", ");

const DRAG_THRESHOLD = 8;


export function initializeSelection(
    galleryScreen,
    {
        resolveItem,
        onMove = async () => {},
        onDelete = async () => {},
    },
) {
    const toolbar = galleryScreen.querySelector(".selection-toolbar");
    const countElement = galleryScreen.querySelector(".selection-count");

    const moveButton = galleryScreen.querySelector(
        '[data-selection-action="move"]'
    );

    const deleteButton = galleryScreen.querySelector(
        '[data-selection-action="delete"]'
    );

    const cancelButton = galleryScreen.querySelector(
        '[data-selection-action="cancel"]'
    );

    const selected = new Map();

    let active = false;
    let busy = false;

    let pointerState = null;
    let suppressNextClick = false;


    function getKey(item) {
        return `${item.type}:${item.id}`;
    }


    function getCards() {
        return galleryScreen.querySelectorAll(CARD_SELECTOR);
    }


    function getCard(target) {
        if (!(target instanceof Element)) return null;

        const card = target.closest(CARD_SELECTOR);

        if (!card || !galleryScreen.contains(card)) {
            return null;
        }

        return card;
    }


    function getCardAtPoint(x, y) {
        const target = document.elementFromPoint(x, y);

        return target ? getCard(target) : null;
    }


    function updateCard(card) {
        const item = resolveItem(card);

        if (!item) return;

        const isSelected = selected.has(getKey(item));

        card.classList.toggle("selection-mode", active);
        card.classList.toggle("is-selected", isSelected);

        card.style.touchAction = active ? "none" : "";

        card.setAttribute(
            "aria-pressed",
            String(isSelected)
        );
    }


    function updateUI() {
        const count = selected.size;

        galleryScreen.classList.toggle(
            "selection-active",
            active
        );

        toolbar.hidden = !active;

        countElement.textContent =
            `${count} seleccionado${count === 1 ? "" : "s"}`;

        moveButton.disabled = busy || count === 0;
        deleteButton.disabled = busy || count === 0;

        for (const card of getCards()) {
            updateCard(card);
        }
    }


    function enter(item) {
        if (busy) return;

        active = true;
        selected.clear();

        selected.set(getKey(item), item);

        updateUI();
    }


    function toggle(item) {
        if (!active || busy) return;

        const key = getKey(item);

        if (selected.has(key)) {
            selected.delete(key);
        } else {
            selected.set(key, item);
        }

        updateUI();
    }


    function addToSelection(card) {
        if (!active || busy) return;

        const item = resolveItem(card);

        if (!item) return;

        const key = getKey(item);

        if (selected.has(key)) return;

        selected.set(key, item);

        updateUI();
    }


    function exit() {
        if (busy) return;

        active = false;
        selected.clear();
        pointerState = null;

        updateUI();
    }


    function clear() {
        active = false;
        selected.clear();
        pointerState = null;

        updateUI();
    }


    function handlePointerDown(event) {
        if (!active || busy) return;

        if (event.pointerType === "mouse" && event.button !== 0) {
            return;
        }

        const card = getCard(event.target);

        if (!card) return;

        pointerState = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startCard: card,
            dragging: false,
        };
    }


    function handlePointerMove(event) {
        if (!pointerState || !active || busy) return;

        if (event.pointerId !== pointerState.pointerId) return;

        const deltaX = event.clientX - pointerState.startX;
        const deltaY = event.clientY - pointerState.startY;

        if (!pointerState.dragging) {
            const movedEnough =
                Math.abs(deltaX) > DRAG_THRESHOLD ||
                Math.abs(deltaY) > DRAG_THRESHOLD;

            if (!movedEnough) return;

            pointerState.dragging = true;

            addToSelection(pointerState.startCard);
        }

        const card = getCardAtPoint(
            event.clientX,
            event.clientY
        );

        if (card) {
            addToSelection(card);
        }
    }


    function handlePointerUp(event) {
        if (!pointerState) return;

        if (event.pointerId !== pointerState.pointerId) return;

        if (pointerState.dragging) {
            const card = getCardAtPoint(
                event.clientX,
                event.clientY
            );

            if (card) {
                addToSelection(card);
            }

            suppressNextClick = true;

            window.setTimeout(() => {
                suppressNextClick = false;
            }, 500);
        }

        pointerState = null;
    }


    function handlePointerCancel(event) {
        if (!pointerState) return;

        if (event.pointerId !== pointerState.pointerId) return;

        pointerState = null;
    }


    function handleCardClick(event) {
        if (!active) return;

        if (suppressNextClick) {
            event.preventDefault();
            event.stopImmediatePropagation();

            suppressNextClick = false;

            return;
        }

        const card = getCard(event.target);

        if (card) {
            event.preventDefault();
            event.stopImmediatePropagation();

            const item = resolveItem(card);

            if (item) {
                toggle(item);
            }

            return;
        }

        const interactiveTarget = event.target.closest(
            [
                ".selection-toolbar",
                ".context-menu-container",
                ".add-button",
                ".add-menu-sheet",
                ".add-menu-backdrop",
                ".gallery-breadcrumbs",
                "button",
                "a",
                "input",
                "select",
                "textarea",
            ].join(", ")
        );

        if (interactiveTarget) return;

        clear();
    }


    galleryScreen.addEventListener(
        "pointerdown",
        handlePointerDown,
        true
    );

    galleryScreen.addEventListener(
        "pointermove",
        handlePointerMove,
        true
    );

    galleryScreen.addEventListener(
        "pointerup",
        handlePointerUp,
        true
    );

    galleryScreen.addEventListener(
        "pointercancel",
        handlePointerCancel,
        true
    );

    galleryScreen.addEventListener(
        "click",
        handleCardClick,
        true
    );


    async function executeAction(callback) {
        if (busy || selected.size === 0) return;

        busy = true;
        updateUI();

        const items = [...selected.values()];

        try {
            await callback(items);

        } finally {
            busy = false;
            updateUI();
        }
    }


    moveButton.addEventListener("click", () => {
        void executeAction(onMove);
    });


    deleteButton.addEventListener("click", () => {
        void executeAction(onDelete);
    });


    cancelButton.addEventListener("click", exit);


    updateUI();


    return {
        enter,
        toggle,
        exit,
        clear,

        get active() {
            return active;
        },

        get items() {
            return [...selected.values()];
        },

        get size() {
            return selected.size;
        },

        refresh: updateUI,
    };
}