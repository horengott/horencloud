import { TELEGRAM_WEBAPP } from "../config.js";


export function createGalleryNavigation(root, render) {
    const path = [];

    let gestureStart = null;


    async function renderCurrentFolder() {
        return await render({
            folderId: path.at(-1)?.id ?? null,
            breadcrumbs: [...path],

            onNavigateFolder: navigateToFolder,
            onNavigateBreadcrumb: navigateToBreadcrumb,
        });
    }


    function updateTelegramBackButton() {
        const backButton = TELEGRAM_WEBAPP?.BackButton;

        if (!backButton) return;

        if (path.length > 0) {
            backButton.show();
        } else {
            backButton.hide();
        }
    }


    async function navigateToFolder(folder) {
        path.push({
            id: folder.id,
            name: folder.name,
        });

        updateTelegramBackButton();

        return await renderCurrentFolder();
    }


    async function navigateToBreadcrumb(index) {
        if (index < 0) {
            path.length = 0;
        } else {
            path.splice(index + 1);
        }

        updateTelegramBackButton();

        return await renderCurrentFolder();
    }


    async function goBack() {
        if (path.length === 0) {
            return false;
        }

        path.pop();

        updateTelegramBackButton();

        await renderCurrentFolder();

        return true;
    }


    root.addEventListener("pointerdown", (event) => {
        if (!event.target.closest(".gallery-screen")) {
            gestureStart = null;
            return;
        }

        if (
            event.target.closest(
                "button, input, textarea, select, [data-no-edge-swipe]"
            )
        ) {
            gestureStart = null;
            return;
        }

        if (event.pointerType === "mouse" && event.button !== 0) {
            gestureStart = null;
            return;
        }

        if (event.clientX > 30) {
            gestureStart = null;
            return;
        }

        gestureStart = {
            x: event.clientX,
            y: event.clientY,
            pointerId: event.pointerId,
        };
    });


    root.addEventListener("pointerup", (event) => {
        if (
            !gestureStart ||
            event.pointerId !== gestureStart.pointerId
        ) {
            gestureStart = null;
            return;
        }

        const deltaX = event.clientX - gestureStart.x;
        const deltaY = event.clientY - gestureStart.y;

        gestureStart = null;

        const isBackSwipe =
            deltaX > 70 &&
            Math.abs(deltaY) < 70 &&
            deltaX > Math.abs(deltaY) * 1.3;

        if (isBackSwipe) {
            void goBack();
        }
    });


    root.addEventListener("pointercancel", () => {
        gestureStart = null;
    });


    const telegramBackButton = TELEGRAM_WEBAPP?.BackButton;

    if (telegramBackButton) {
        telegramBackButton.onClick(() => {
            void goBack();
        });
    }


    return {
        start: renderCurrentFolder,

        refresh: renderCurrentFolder,

        goBack,
        navigateToFolder,
        navigateToBreadcrumb,

        get currentFolderId() {
            return path.at(-1)?.id ?? null;
        },
    };
}