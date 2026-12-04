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
    let suppressClickTimer = null;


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

        card.style.touchAction = active ? "pan-y" : "";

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


    function applyDragSelection(card) {
        if (!active || busy || !pointerState) return;

        const item = resolveItem(card);

        if (!item) return;

        const key = getKey(item);

        if (pointerState.visited.has(key)) return;

        pointerState.visited.add(key);

        if (pointerState.mode === "select") {
            if (selected.has(key)) return;

            selected.set(key, item);

        } else {
            if (!selected.has(key)) return;

            selected.delete(key);
        }

        updateUI();
    }


    function resetPointerState() {
        pointerState = null;
    }


    function resetClickSuppression() {
        clearTimeout(suppressClickTimer);

        suppressClickTimer = null;
        suppressNextClick = false;
    }


    function suppressDragClick() {
        resetClickSuppression();

        suppressNextClick = true;

        suppressClickTimer = window.setTimeout(() => {
            suppressNextClick = false;
            suppressClickTimer = null;
        }, 500);
    }


    function exit() {
        if (busy) return;

        clear();
    }


    function clear() {
        active = false;

        selected.clear();

        resetPointerState();
        resetClickSuppression();

        updateUI();
    }


    function handlePointerDown(event) {
        if (!active || busy) return;

        if (!event.isPrimary) return;

        if (event.pointerType === "mouse" && event.button !== 0) {
            return;
        }

        resetClickSuppression();

        const card = getCard(event.target);

        if (!card) return;

        const item = resolveItem(card);

        if (!item) return;

        pointerState = {
            pointerId: event.pointerId,

            startX: event.clientX,
            startY: event.clientY,

            lastX: event.clientX,
            lastY: event.clientY,

            startCard: card,

            dragging: false,

            mode: selected.has(getKey(item))
                ? "deselect"
                : "select",

            visited: new Set(),
        };
    }


    function applySelectionBetweenPoints(
        startX,
        startY,
        endX,
        endY
    ) {
        const distance = Math.hypot(
            endX - startX,
            endY - startY
        );

        const steps = Math.max(
            1,
            Math.ceil(distance / 12)
        );

        for (let step = 1; step <= steps; step++) {
            const progress = step / steps;

            const x =
                startX + (endX - startX) * progress;

            const y =
                startY + (endY - startY) * progress;

            const card = getCardAtPoint(x, y);

            if (card) {
                applyDragSelection(card);
            }
        }
    }

    
    function handlePointerMove(event) {
        if (!pointerState || !active || busy) return;

        if (event.pointerId !== pointerState.pointerId) return;

        const deltaX = event.clientX - pointerState.startX;
        const deltaY = event.clientY - pointerState.startY;

        if (!pointerState.dragging) {
            const absX = Math.abs(deltaX);
            const absY = Math.abs(deltaY);

            if (
                absX < DRAG_THRESHOLD &&
                absY < DRAG_THRESHOLD
            ) {
                return;
            }

            if (absY > absX) {
                resetPointerState();
                return;
            }

            pointerState.dragging = true;

            try {
                galleryScreen.setPointerCapture(
                    event.pointerId
                );
            } catch {
            }

            applyDragSelection(pointerState.startCard);
        }

        applySelectionBetweenPoints(
            pointerState.lastX,
            pointerState.lastY,
            event.clientX,
            event.clientY
        );

        pointerState.lastX = event.clientX;
        pointerState.lastY = event.clientY;
    }


    function handlePointerUp(event) {
        if (!pointerState) return;

        if (event.pointerId !== pointerState.pointerId) return;

        if (pointerState.dragging) {
            applySelectionBetweenPoints(
                pointerState.lastX,
                pointerState.lastY,
                event.clientX,
                event.clientY
            );

            suppressDragClick();
        }

        if (galleryScreen.hasPointerCapture(event.pointerId)) {
            galleryScreen.releasePointerCapture(
                event.pointerId
            );
        }

        resetPointerState();
    }


    function handlePointerCancel(event) {
        if (!pointerState) return;

        if (event.pointerId !== pointerState.pointerId) return;

        resetPointerState();
    }


    function handleCardClick(event) {
        if (!active) return;

        if (suppressNextClick) {
            event.preventDefault();
            event.stopImmediatePropagation();

            resetClickSuppression();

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

        if (interactiveTarget || busy) return;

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