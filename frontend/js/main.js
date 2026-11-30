import { authenticateTelegram } from "./api/auth.js";
import { getCurrentUser } from "./api/users.js";

import { TELEGRAM_WEBAPP } from "./config.js";

import { showOnboarding } from "./ui/onboarding.js";
import { renderGallery } from "./ui/gallery.js";


async function initializeApp() {
    const screenRoot = document.querySelector("#screen-root");

    try {
        console.log("horencloud iniciando");

        TELEGRAM_WEBAPP.ready();
        TELEGRAM_WEBAPP.expand();

        await authenticateTelegram();

        console.log("autenticacion correcta");

        const user = await getCurrentUser();

        console.log("backend conectado");
        console.log("suka user:", user);

        const telegramUser =
            TELEGRAM_WEBAPP.initDataUnsafe?.user ?? null;

        function openGallery() {
            renderGallery(screenRoot, {
                backendUser: user,
                telegramUser,
            });
        }

        const onboardingShown = showOnboarding(screenRoot, {
            userId: user.id,
            onComplete: openGallery,
        });

        if (!onboardingShown) {
            openGallery();
        }

    } catch (error) {
        console.error("horencloud initialization failed:", error);

        renderInitializationError(screenRoot, error);
    }
}


function renderInitializationError(root, error) {
    root.innerHTML = `
        <section class="initialization-error">
            <div class="error-icon">!</div>

            <h1>No se pudo iniciar Horen Cloud</h1>

            <p data-error-message></p>

            <button type="button" class="retry-button">
                Reintentar
            </button>
        </section>
    `;

    root.querySelector("[data-error-message]").textContent =
        error.message || "error";

    root.querySelector(".retry-button").addEventListener(
        "click",
        () => window.location.reload()
    );
}


initializeApp();
