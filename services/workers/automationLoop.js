import scheduler from "./scheduler.js";
import { isTwitchAutoPublishEnabled } from "./automationSettings.js";

/**
 * In-process automation loop.
 *
 * Runs the scheduler inside the API process so content generation, publishing
 * and social posting happen without any manual step. The loop is guarded
 * against overlapping runs; an external trigger (POST /api/automation/run or
 * the GitHub workflow) may safely race it.
 *
 * Environment:
 *   AUTOMATION_ENABLED=false        turn the loop off
 *   AUTOMATION_INTERVAL_MINUTES=60  run interval (minimum 5)
 *   AUTOMATION_INITIAL_DELAY_SECONDS=60  first run delay
 */

const MIN_INTERVAL_MINUTES = 5;

let intervalTimer = null;
let initialTimer = null;
let running = false;

const state = {
    enabled: false,
    intervalMinutes: 0,
    startedAt: null,
    lastRunStartedAt: null,
    lastRunFinishedAt: null,
    lastRunSource: null,
    lastRunOk: null,
    lastError: null,
    lastSummary: null,
    runs: 0
};

function isLoopEnabled() {
    return (
        String(process.env.AUTOMATION_ENABLED ?? "true")
            .trim()
            .toLowerCase() !== "false"
    );
}

function resolveIntervalMinutes() {
    const requested = Number(process.env.AUTOMATION_INTERVAL_MINUTES);

    if (!Number.isFinite(requested)) return 60;

    return Math.max(MIN_INTERVAL_MINUTES, Math.floor(requested));
}

function resolveInitialDelayMs() {
    const requested = Number(process.env.AUTOMATION_INITIAL_DELAY_SECONDS);

    if (!Number.isFinite(requested) || requested < 0) return 60_000;

    return Math.min(Math.floor(requested), 3600) * 1000;
}

export function getAutomationStatus() {
    return {
        ...state,
        running,
        autoPublishEnabled:
            String(process.env.AI_AUTO_PUBLISH ?? "true")
                .trim()
                .toLowerCase() !== "false",
        twitchAutoPublish: isTwitchAutoPublishEnabled()
    };
}

export async function runAutomationNow(source = "manual") {
    if (running) {
        return {
            skipped: true,
            reason: "An automation run is already in progress."
        };
    }

    running = true;
    state.lastRunStartedAt = new Date().toISOString();
    state.lastRunSource = source;

    try {
        const summary = await scheduler.runOnce();

        state.lastRunOk = true;
        state.lastError = null;
        state.lastSummary = summary;
        state.runs += 1;

        return { skipped: false, summary };
    } catch (error) {
        state.lastRunOk = false;
        state.lastError = error?.message || String(error);
        state.runs += 1;

        throw error;
    } finally {
        running = false;
        state.lastRunFinishedAt = new Date().toISOString();
    }
}

export function startAutomationLoop() {
    if (!isLoopEnabled()) {
        state.enabled = false;
        console.log("Automation loop disabled (AUTOMATION_ENABLED=false).");
        return null;
    }

    if (intervalTimer) return intervalTimer;

    const minutes = resolveIntervalMinutes();
    const intervalMs = minutes * 60 * 1000;

    state.enabled = true;
    state.intervalMinutes = minutes;
    state.startedAt = new Date().toISOString();

    const tick = () => {
        void runAutomationNow("schedule").catch((error) => {
            console.error("Automation run failed:", error?.message || error);
        });
    };

    initialTimer = setTimeout(tick, resolveInitialDelayMs());
    intervalTimer = setInterval(tick, intervalMs);

    // Do not keep the process alive purely to hold the timer.
    initialTimer.unref?.();
    intervalTimer.unref?.();

    console.log(
        `Automation loop started: every ${minutes} minute(s). ` +
        `Twitch auto-publish: ${isTwitchAutoPublishEnabled() ? "on" : "off"}.`
    );

    return intervalTimer;
}

export function stopAutomationLoop() {
    if (initialTimer) clearTimeout(initialTimer);
    if (intervalTimer) clearInterval(intervalTimer);

    initialTimer = null;
    intervalTimer = null;
    state.enabled = false;
}

export default {
    startAutomationLoop,
    stopAutomationLoop,
    runAutomationNow,
    getAutomationStatus
};
