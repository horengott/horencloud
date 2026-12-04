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

const avatarCache = new Map();


function preloadAvatar(src, priority = "auto") {
    const cached = avatarCache.get(src);

    if (cached) {
        return cached;
    }

    const image = new Image();

    image.decoding = "async";
    image.fetchPriority = priority;
    image.draggable = false;
    image.className = "onboarding-avatar";

    const request = new Promise((resolve, reject) => {
        image.addEventListener("load", resolve, {
            once: true,
        });

        image.addEventListener("error", reject, {
            once: true,
        });

        image.src = src;

        if (image.complete && image.naturalWidth > 0) {
            resolve();
        }
    })
        .then(async () => {
            if (typeof image.decode === "function") {
                try {
                    await image.decode();
                } catch {
                    // The image is already loaded.
                }
            }

            return image;
        })
        .catch((error) => {
            avatarCache.delete(src);
            throw error;
        });

    avatarCache.set(src, request);

    return request;
}


function preloadRemainingAvatars() {
    const uniqueAvatars = new Set(
        slides.map(slide => slide.avatar)
    );

    for (const src of uniqueAvatars) {
        void preloadAvatar(src, "low").catch((error) => {
            console.warn("Could not preload avatar:", error);
        });
    }
}


function getStorageKey(userId) {
    return `horencloud:onboarding:${ONBOARDING_VERSION}:${userId}`;
}


function hasCompletedOnboarding(userId) {
    try {
        return localStorage.getItem(
            getStorageKey(userId)
        ) === "completed";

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
        console.warn(
            "couldnt save onboarding state:",
            error
        );
    }
}


export function showOnboarding(
    root,
    { userId, onComplete }
) {
    if (hasCompletedOnboarding(userId)) {
        return false;
    }

    let currentIndex = 0;
    let pointerStart = null;
    let isFinished = false;
    let renderVersion = 0;

    root.innerHTML = `
        <section
            class="onboarding-screen"
            aria-label="horencloud introduction"
        >
            <div
                class="onboarding-inner"
                data-swipe-surface
            >

                <div class="onboarding-hero">
                    <img
                        class="onboarding-avatar"
                        src="${slides[0].avatar}"
                        alt=""
                        decoding="async"
                        fetchpriority="high"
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

    let avatar = root.querySelector(".onboarding-avatar");

    const title = root.querySelector(".onboarding-title");

    const description = root.querySelector(
        ".onboarding-description"
    );

    const progress = root.querySelector(
        ".onboarding-progress"
    );

    const nextButton = root.querySelector(
        ".onboarding-next"
    );

    const swipeSurface = root.querySelector(
        "[data-swipe-surface]"
    );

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
        ...progress.querySelectorAll(
            ".onboarding-progress-item"
        ),
    ];


    async function renderAvatar(slide, version) {
        try {
            const nextAvatar = await preloadAvatar(
                slide.avatar,
                "high"
            );

            if (
                isFinished ||
                version !== renderVersion ||
                !screen.isConnected
            ) {
                return;
            }

            nextAvatar.alt = slide.title;

            if (nextAvatar === avatar) {
                return;
            }

            avatar.replaceWith(nextAvatar);

            avatar = nextAvatar;

        } catch (error) {
            console.warn(
                "Could not render avatar:",
                error
            );
        }
    }


    function renderSlide() {
        if (isFinished) return;

        const version = ++renderVersion;

        const slide = slides[currentIndex];

        const isLastSlide =
            currentIndex === slides.length - 1;

        title.textContent = slide.title;
        description.textContent = slide.description;

        void renderAvatar(slide, version);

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
    }


    function finishOnboarding() {
        if (isFinished) return;

        isFinished = true;
        renderVersion++;

        saveOnboardingCompletion(userId);

        onComplete();
    }


    function nextSlide() {
        if (isFinished) return;

        if (currentIndex === slides.length - 1) {
            finishOnboarding();
            return;
        }

        currentIndex++;
        renderSlide();
    }


    function previousSlide() {
        if (isFinished || currentIndex === 0) return;

        currentIndex--;
        renderSlide();
    }


    nextButton.addEventListener("click", nextSlide);


    progressButtons.forEach((button) => {
        button.addEventListener("click", () => {
            if (isFinished) return;

            currentIndex = Number(button.dataset.index);

            renderSlide();
        });
    });


    swipeSurface.addEventListener("pointerdown", (event) => {
        if (event.target.closest("button")) return;

        if (
            event.pointerType === "mouse" &&
            event.button !== 0
        ) {
            return;
        }

        pointerStart = {
            x: event.clientX,
            y: event.clientY,
            pointerId: event.pointerId,
        };
    });


    swipeSurface.addEventListener("pointerup", (event) => {
        if (
            !pointerStart ||
            event.pointerId !== pointerStart.pointerId
        ) {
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

    preloadRemainingAvatars();

    return true;
}