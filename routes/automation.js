import express from "express";
import crypto from "node:crypto";

import {
    getAutomationStatus,
    runAutomationNow
} from "../services/workers/automationLoop.js";

const router = express.Router();

function expectedToken() {
    return String(process.env.AUTOMATION_TOKEN || "").trim();
}

function providedToken(req) {
    const header = req.headers["x-automation-token"];

    if (typeof header === "string" && header.trim()) {
        return header.trim();
    }

    const authorization = String(req.headers.authorization || "");

    if (authorization.toLowerCase().startsWith("bearer ")) {
        return authorization.slice(7).trim();
    }

    return "";
}

function tokensMatch(provided, expected) {
    const providedBuffer = Buffer.from(provided);
    const expectedBuffer = Buffer.from(expected);

    if (providedBuffer.length !== expectedBuffer.length) {
        return false;
    }

    return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

function authorize(req, res) {
    const expected = expectedToken();

    if (!expected) {
        res.status(503).json({
            success: false,
            error: "AUTOMATION_TOKEN is not configured on the API."
        });
        return false;
    }

    const provided = providedToken(req);

    if (!provided || !tokensMatch(provided, expected)) {
        res.status(401).json({
            success: false,
            error: "Invalid automation token."
        });
        return false;
    }

    return true;
}

router.get("/status", (req, res) => {
    if (!authorize(req, res)) return;

    return res.json({
        success: true,
        status: getAutomationStatus()
    });
});

router.post("/run", async (req, res) => {
    if (!authorize(req, res)) return;

    try {
        const result = await runAutomationNow("api");

        return res.json({
            success: true,
            ...result,
            status: getAutomationStatus()
        });
    } catch (error) {
        console.error("Automation trigger failed:", error);

        return res.status(500).json({
            success: false,
            error: error?.message || "Automation run failed.",
            status: getAutomationStatus()
        });
    }
});

export default router;
