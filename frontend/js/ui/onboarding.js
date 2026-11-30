const ONBOARDING_VERSION = "v1";

const slides = [
    {
        title: "Welcome to Horencloud",
        description:
            "Tu vida digital, segura y siempre a tu alcance",
        avatar: "/static/img/avatars/avatar_1.png",
    },
    {
        title: "Revive el momento",
        description:
            "Guarda tus fotos y recuerdos. Vuelve a ellos cuando quieras.",
        avatar: "/static/img/avatars/avatar_2.png",
    },
    {
        title: "Todo en un mismo lugar",
        description:
            "Tus fotografías, vídeos y documentos, organizados en tu espacio privado.",
        avatar: "/static/img/avatars/avatar_3.png",
    },
    {
        title: "Del baúl al mundo",
        description:
            "Accede a tus archivos desde todos tus dispositivos, estés donde estés.",
        avatar: "/static/img/avatars/avatar_1.png",
    },
];


function getStorageKey(userId) {
    return `horencloud:onboarding:${ONBOARDING_VERSION}:${userId}`;
}


function hasCompletedOnboarding(userId) {
    try {
        return localStorage.getItem(getStorageKey(userId)) === "completed";
    } catch (error) {
        console.warn("Could not access localStorage:", error);
        return false;
    }
}


function saveOnboardingCompletion(userId) {
    try {
        localStorage.setItem(
            getStorageKey(userId),
            "completed"
        );
    } catch (error) {
        console.warn("couldnt save onboarding state:", error);
    }
}


export function showOnboarding(root, { userId, onComplete }) {
    if (hasCompletedOnboarding(userId)) {
        return false;
    }

    let currentIndex = 0;
    let pointerStart = null;
    let isFinished = false;

    root.innerHTML = `
        <section
            class="onboarding-screen"
            aria-label="horencloud introduction"
        >
            <div class="onboarding-inner" data-swipe-surface>

                <div class="onboarding-hero">
                    <img
                        class="onboarding-avatar"
                        src=""
                        alt=""
                        draggable="false"
                    >
                </div>

                <div class="onboarding-copy">
                    <h1 class="onboarding-title"></h1>

                    <p class="onboarding-description"></p>
                </div>

                <div class="onboarding-footer">

                    <div
                        class="onboarding-progress"
                        aria-label="Onboarding progress"
                    ></div>

                    <button
                        type="button"
                        class="onboarding-next"
                        aria-label="siguiente pantalla"
                    >
                        <span class="onboarding-next-arrow">›</span>
                    </button>

                </div>

            </div>
        </section>
    `;

    const screen = root.querySelector(".onboarding-screen");
    const avatar = root.querySelector(".onboarding-avatar");
    const title = root.querySelector(".onboarding-title");
    const description = root.querySelector(".onboarding-description");
    const progress = root.querySelector(".onboarding-progress");
    const nextButton = root.querySelector(".onboarding-next");
    const swipeSurface = root.querySelector("[data-swipe-surface]");

    progress.innerHTML = slides
        .map((_, index) => `
            <button
                type="button"
                class="onboarding-progress-item"
                data-index="${index}"
                aria-label="ir a la pantalla ${index + 1}"
            >
                <span></span>
            </button>
        `)
        .join("");

    const progressButtons = [
        ...progress.querySelectorAll(".onboarding-progress-item"),
    ];


    function renderSlide() {
        const slide = slides[currentIndex];
        const isLastSlide = currentIndex === slides.length - 1;

        avatar.classList.add("is-changing");

        title.textContent = slide.title;
        description.textContent = slide.description;

        avatar.alt = slide.title;
        avatar.src = slide.avatar;
        avatar.hidden = false;

        progressButtons.forEach((button, index) => {
            button.classList.toggle(
                "is-active",
                index === currentIndex
            );

            button.classList.toggle(
                "is-completed",
                index < currentIndex
            );

            button.setAttribute(
                "aria-current",
                index === currentIndex ? "step" : "false"
            );
        });

        if (isLastSlide) {
            nextButton.innerHTML = `
                <span>Empezar</span>
                <span class="onboarding-next-arrow">›</span>
            `;

            nextButton.classList.add("is-finish");
            nextButton.setAttribute(
                "aria-label",
                "Empezar a utilizar Horencloud"
            );

        } else {
            nextButton.innerHTML = `
                <span class="onboarding-next-arrow">›</span>
            `;

            nextButton.classList.remove("is-finish");
            nextButton.setAttribute(
                "aria-label",
                "siguiente pantalla"
            );
        }

        requestAnimationFrame(() => {
            avatar.classList.remove("is-changing");
        });
    }


    function finishOnboarding() {
        if (isFinished) return;

        isFinished = true;

        saveOnboardingCompletion(userId);

        onComplete();
    }


    function nextSlide() {
        if (currentIndex === slides.length - 1) {
            finishOnboarding();
            return;
        }

        currentIndex += 1;
        renderSlide();
    }


    function previousSlide() {
        if (currentIndex === 0) return;

        currentIndex -= 1;
        renderSlide();
    }


    nextButton.addEventListener("click", nextSlide);


    progressButtons.forEach((button) => {
        button.addEventListener("click", () => {
            currentIndex = Number(button.dataset.index);
            renderSlide();
        });
    });


    swipeSurface.addEventListener("pointerdown", (event) => {
        if (event.target.closest("button")) return;

        if (event.pointerType === "mouse" && event.button !== 0) {
            return;
        }

        pointerStart = {
            x: event.clientX,
            y: event.clientY,
            pointerId: event.pointerId,
        };
    });


    swipeSurface.addEventListener("pointerup", (event) => {
        if (!pointerStart || event.pointerId !== pointerStart.pointerId) {
            pointerStart = null;
            return;
        }

        const deltaX = event.clientX - pointerStart.x;
        const deltaY = event.clientY - pointerStart.y;

        pointerStart = null;

        const isHorizontalSwipe =
            Math.abs(deltaX) > 55 &&
            Math.abs(deltaX) > Math.abs(deltaY) * 1.25;

        if (!isHorizontalSwipe) return;

        if (deltaX < 0) {
            nextSlide();
        } else {
            previousSlide();
        }
    });


    swipeSurface.addEventListener("pointercancel", () => {
        pointerStart = null;
    });


    renderSlide();

    return true;
}
