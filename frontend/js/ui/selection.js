const CARD_SELECTOR = [
    ".folder-card[data-folder-id]",
    ".file-card[data-file-id]",
].join(", ");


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


    function getKey(item) {
        return `${item.type}:${item.id}`;
    }


    function getCards() {
        return galleryScreen.querySelectorAll(CARD_SELECTOR);
    }


    function updateCard(card) {
        const item = resolveItem(card);

        if (!item) return;

        const isSelected = selected.has(getKey(item));

        card.classList.toggle("selection-mode", active);
        card.classList.toggle("is-selected", isSelected);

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


    function exit() {
        if (busy) return;

        active = false;
        selected.clear();

        updateUI();
    }


    function clear() {
        active = false;
        selected.clear();

        updateUI();
    }


    function handleCardClick(event) {
        if (!active) return;

        const card = event.target.closest(CARD_SELECTOR);

        if (!card || !galleryScreen.contains(card)) return;

        event.preventDefault();
        event.stopImmediatePropagation();

        const item = resolveItem(card);

        if (item) {
            toggle(item);
        }
    }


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