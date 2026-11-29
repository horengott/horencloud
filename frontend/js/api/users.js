import { apiRequest } from "./client.js";

export async function getCurrentUser() {
    return await apiRequest("/users/me");
}
