import { authenticateTelegram } from "./api/auth.js";
import { getCurrentUser } from "./api/users.js";

async function initializeApp() {
    try {
        console.log("app iniciando");

        await authenticateTelegram();

        console.log("autenticacion correcta");

        const user = await getCurrentUser();

        console.log("backend conectado");
        console.log("nash user:", user);

    } catch (error) {
        console.error("error", error);
    }
}

initializeApp();
