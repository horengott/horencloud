let activeToast = null;
let toastTimeout = null;

export function showToast(message, duration = 2600) {
    const toastRoot = document.querySelector("#toast-root");

    if (!toastRoot) {
        console.log(message);
        return;
    }

    if (activeToast) {
        activeToast.remove();
        activeToast = null;
    }

    if (toastTimeout) {
        clearTimeout(toastTimeout);
    }

    const toast = document.createElement("div");

    toast.className = "toast";
    toast.textContent = message;

    toastRoot.appendChild(toast);
    activeToast = toast;

    requestAnimationFrame(() => {
        toast.classList.add("is-visible");
    });

    toastTimeout = window.setTimeout(() => {
        toast.classList.remove("is-visible");

        window.setTimeout(() => {
            if (activeToast === toast) {
                toast.remove();
                activeToast = null;
            }
        }, 250);
    }, duration);
}