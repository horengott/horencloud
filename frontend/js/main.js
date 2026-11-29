import { apiRequest } from "./api/client.js";

async function testBackend() {
    try {
        const user = await apiRequest("/users/me");

        console.log("backend conectado");
        console.log("nash user:", user);

    } catch (error) {
        console.error("error:", error.message);
    }
}

testBackend();