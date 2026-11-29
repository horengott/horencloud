import { apiRequest } from "./client.js";
import { TELEGRAM_WEBAPP } from "../config.js";

const TOKEN_KEY = "access_token";

export async function authenticateTelegram() {
    const initData = TELEGRAM_WEBAPP.initData;

    if (!initData) {
        throw new Error("tg initData is not available");
    }

    const data = await apiRequest("/auth/telegram", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            init_data: initData,
        }),
    });

    if (!data?.access_token) {
        throw new Error("backend didnt return access token");
    }

    localStorage.setItem(TOKEN_KEY, data.access_token);

    return data.access_token;
}

export function getAccessToken() {
    return localStorage.getItem(TOKEN_KEY);
}

export function logout() {
    localStorage.removeItem(TOKEN_KEY);
}
