/**
 * Shared automation settings.
 *
 * Both entry points -- `npm run scheduler` (bin/run-scheduler.js) and the
 * in-process loop started by server.js -- resolve settings here, so a default
 * cannot drift between them. `twitchPoller` reads this module directly rather
 * than the raw environment, which means the loop and the CLI always agree.
 */

export const AUTO_PUBLISH_DEFAULT = true;

const FALSY = new Set(["false", "0", "no", "off"]);
const TRUTHY = new Set(["true", "1", "yes", "on"]);

/**
 * Whether Twitch highlights are published immediately.
 *
 * Unset or blank falls back to AUTO_PUBLISH_DEFAULT (true). An explicitly
 * false value queues the highlight for review instead. Set `AUTO_PUBLISH=false`
 * in the environment to hold Twitch items.
 */
export function isTwitchAutoPublishEnabled(env = process.env) {
    const raw = env.AUTO_PUBLISH;

    if (raw === undefined || raw === null || String(raw).trim() === "") {
        return AUTO_PUBLISH_DEFAULT;
    }

    const normalized = String(raw).trim().toLowerCase();

    if (FALSY.has(normalized)) return false;
    if (TRUTHY.has(normalized)) return true;

    // Unrecognized values keep the documented default rather than guessing.
    return AUTO_PUBLISH_DEFAULT;
}

export default {
    AUTO_PUBLISH_DEFAULT,
    isTwitchAutoPublishEnabled
};
