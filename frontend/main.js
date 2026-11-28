
const tg = window.Telegram.WebApp;

tg.ready();
tg.expand();

const statusElement = document.getElementById("status");
const userInfoElement = document.getElementById("user-info");

const API_URL = ""; 


async function authenticate() {
    try {
        statusElement.textContent = "autenticando con Telegram...";

        const response = await fetch(
            `${API_URL}/api/v1/auth/telegram`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    init_data: tg.initData,
                }),
            }
        );

        if (!response.ok) {
            throw new Error(
                `authentication failed: ${response.status}`
            );
        }

        const data = await response.json();

        sessionStorage.setItem(
            "access_token",
            data.access_token
        );

        statusElement.textContent = "autenticación correcta";

        await loadUser();

    } catch (error) {
        console.error(error);
        statusElement.textContent =
            `Error: ${error.message}`;
    }
}


async function loadUser() {
    const token = sessionStorage.getItem("access_token");

    const response = await fetch(
        `${API_URL}/api/v1/users/me`,
        {
            headers: {
                "authorization": `Bearer ${token}`,
            },
        }
    );

    if (!response.ok) {
        throw new Error("could not retrieve user");
    }

    const user = await response.json();

    userInfoElement.innerHTML = `
        <p>ID interno: ${user.id}</p>
        <p>Telegram ID: ${user.telegram_id}</p>
        <p>Nombre: ${user.first_name}</p>
        <p>Username: ${user.username ?? "Sin username"}</p>
        <p>Creado: ${user.created_at}</p>
    `;
}


authenticate();
