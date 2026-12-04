const CARD_SELECTOR = [
    ".folder-card[data-folder-id]",
    ".file-card[data-file-id]",
].join(", ");

const DRAG_THRESHOLD = 6;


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

    let gesture = null;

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


    function resetClickSuppression() {
        clearTimeout(suppressClickTimer);

        suppressClickTimer = null;
        suppressNextClick = false;
    }


    function suppressGestureClick() {
        resetClickSuppression();

        suppressNextClick = true;

        suppressClickTimer = window.setTimeout(() => {
            suppressNextClick = false;
            suppressClickTimer = null;
        }, 500);
    }


    function resetGesture() {
        const previousGesture = gesture;

        gesture = null;

        if (
            previousGesture?.source === "mouse" &&
            galleryScreen.hasPointerCapture(previousGesture.id)
        ) {
            galleryScreen.releasePointerCapture(
                previousGesture.id
            );
        }
    }


    function clear() {
        active = false;

        selected.clear();

        resetGesture();
        resetClickSuppression();

        updateUI();
    }


    function exit() {
        if (busy) return;

        clear();
    }


    function startGesture(source, id, x, y, card) {
        if (!active || busy || !card) return;

        const item = resolveItem(card);

        if (!item) return;

        gesture = {
            source,
            id,

            startX: x,
            startY: y,

            lastX: x,
            lastY: y,

            startCard: card,

            mode: "pending",

            // Selection or deselection.
            selectionMode: selected.has(getKey(item))
                ? "deselect"
                : "select",

            visited: new Set(),
        };
    }


    function applyDragSelection(card) {
        if (!active || busy || !gesture || !card) {
            return false;
        }

        const item = resolveItem(card);

        if (!item) return false;

        const key = getKey(item);

        if (gesture.visited.has(key)) {
            return false;
        }

        gesture.visited.add(key);

        if (gesture.selectionMode === "select") {
            if (selected.has(key)) return false;

            selected.set(key, item);

        } else {
            if (!selected.has(key)) return false;

            selected.delete(key);
        }

        return true;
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
            Math.ceil(distance / 10)
        );

        let changed = false;

        for (let step = 1; step <= steps; step++) {
            const progress = step / steps;

            const x =
                startX + (endX - startX) * progress;

            const y =
                startY + (endY - startY) * progress;

            const card = getCardAtPoint(x, y);

            if (card && applyDragSelection(card)) {
                changed = true;
            }
        }

        return changed;
    }


    function resolveGestureMode(x, y) {
        if (!gesture) return;

        // Once the mode is decided, it never changes
        // until the finger is lifted.
        if (gesture.mode !== "pending") return;

        const deltaX = x - gesture.startX;
        const deltaY = y - gesture.startY;

        const absX = Math.abs(deltaX);
        const absY = Math.abs(deltaY);

        if (
            absX < DRAG_THRESHOLD &&
            absY < DRAG_THRESHOLD
        ) {
            return;
        }

        if (absY > absX) {
            gesture.mode = "scroll";

        } else {
            gesture.mode = "selection";
        }
    }


    function updateDrag(x, y) {
        if (!gesture || gesture.mode !== "selection") {
            return;
        }

        const startChanged = applyDragSelection(
            gesture.startCard
        );

        const pathChanged = applySelectionBetweenPoints(
            gesture.lastX,
            gesture.lastY,
            x,
            y
        );

        gesture.lastX = x;
        gesture.lastY = y;

        if (startChanged || pathChanged) {
            updateUI();
        }
    }


    function handleTouchStart(event) {
        resetClickSuppression();

        if (!active || busy) return;

        if (event.touches.length !== 1) {
            resetGesture();
            return;
        }

        const touch = event.changedTouches[0];

        const card = getCard(event.target);

        if (!card || !touch) return;

        startGesture(
            "touch",
            touch.identifier,
            touch.clientX,
            touch.clientY,
            card
        );
    }


    function handleTouchMove(event) {
        if (!gesture || gesture.source !== "touch") return;

        if (!active || busy) return;

        if (event.touches.length !== 1) {
            resetGesture();
            return;
        }

        const touch = Array.from(event.touches).find(
            item => item.identifier === gesture.id
        );

        if (!touch) return;

        resolveGestureMode(
            touch.clientX,
            touch.clientY
        );

        if (gesture.mode === "scroll") {
            return;
        }

        if (gesture.mode !== "selection") {
            return;
        }

        if (!event.cancelable) {
            resetGesture();
            return;
        }

        event.preventDefault();

        updateDrag(
            touch.clientX,
            touch.clientY
        );
    }


    function handleTouchEnd(event) {
        if (!gesture || gesture.source !== "touch") return;

        const touch = Array.from(event.changedTouches).find(
            item => item.identifier === gesture.id
        );

        if (!touch) return;

        if (gesture.mode === "selection") {
            updateDrag(
                touch.clientX,
                touch.clientY
            );

            if (event.cancelable) {
                event.preventDefault();
            }

            suppressGestureClick();

        } else if (gesture.mode === "scroll") {
            suppressGestureClick();
        }

        resetGesture();
    }


    function handleTouchCancel() {
        if (gesture?.source !== "touch") return;

        if (gesture.mode === "selection") {
            suppressGestureClick();
        }

        resetGesture();
    }


    galleryScreen.addEventListener(
        "touchstart",
        handleTouchStart,
        {
            capture: true,
            passive: true,
        }
    );

    galleryScreen.addEventListener(
        "touchmove",
        handleTouchMove,
        {
            capture: true,
            passive: false,
        }
    );

    galleryScreen.addEventListener(
        "touchend",
        handleTouchEnd,
        {
            capture: true,
            passive: false,
        }
    );

    galleryScreen.addEventListener(
        "touchcancel",
        handleTouchCancel,
        true
    );


    function handlePointerDown(event) {
        // Touch input is handled separately.
        if (event.pointerType !== "mouse") return;

        resetClickSuppression();

        if (!active || busy) return;
        if (event.button !== 0) return;

        const card = getCard(event.target);

        if (!card) return;

        startGesture(
            "mouse",
            event.pointerId,
            event.clientX,
            event.clientY,
            card
        );
    }


    function handlePointerMove(event) {
        if (!gesture || gesture.source !== "mouse") return;

        if (event.pointerId !== gesture.id) return;

        if (!active || busy) return;

        if (!(event.buttons & 1)) {
            resetGesture();
            return;
        }

        const previousMode = gesture.mode;

        resolveGestureMode(
            event.clientX,
            event.clientY
        );

        if (gesture.mode !== "selection") return;

        if (previousMode === "pending") {
            try {
                galleryScreen.setPointerCapture(
                    event.pointerId
                );
            } catch {
                // Pointer capture unavailable.
            }
        }

        event.preventDefault();

        updateDrag(
            event.clientX,
            event.clientY
        );
    }


    function handlePointerUp(event) {
        if (!gesture || gesture.source !== "mouse") return;

        if (event.pointerId !== gesture.id) return;

        if (gesture.mode === "selection") {
            updateDrag(
                event.clientX,
                event.clientY
            );

            suppressGestureClick();

        } else if (gesture.mode === "scroll") {
            suppressGestureClick();
        }

        resetGesture();
    }


    function handlePointerCancel(event) {
        if (!gesture || gesture.source !== "mouse") return;

        if (event.pointerId !== gesture.id) return;

        resetGesture();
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


    galleryScreen.addEventListener("dragstart", (event) => {
        if (!active) return;

        if (getCard(event.target)) {
            event.preventDefault();
        }
    });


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
        "click",
        handleCardClick,
        true
    );


    async function executeAction(callback) {
        if (busy || selected.size === 0) return;

        busy = true;

        resetGesture();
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