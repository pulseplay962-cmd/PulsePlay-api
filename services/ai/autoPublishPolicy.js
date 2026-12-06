/**
 * Pure policy helpers for unattended publishing.
 *
 * The scheduler promotes queued AI content to published without a human in the
 * loop, so every rule that decides "is this safe to publish" lives here, away
 * from Supabase and OpenAI, and is covered by unit tests.
 */

export const MIN_TITLE_LENGTH = 12;
export const MIN_BODY_LENGTH = 500;
export const DEFAULT_MAX_AGE_DAYS = 7;
export const DEFAULT_BATCH_SIZE = 5;
export const MAX_BATCH_SIZE = 20;

// Weekly packages queue as "pending"; news desk drafts queue as "draft".
const AUTO_PUBLISHABLE_STATUSES = new Set(["pending", "draft"]);

// Content types this gate does not own. Twitch highlights are queued by the
// poller for human review when AUTO_PUBLISH is off, so they must be left
// untouched rather than judged -- and rejected -- as short articles.
const REVIEW_ONLY_CONTENT_TYPES = new Set(["video"]);

// A generated draft that matches any of these is never published automatically.
const BLOCKED_PATTERNS = [
    /\[dev\]/i,
    /\[test\]/i,
    /\btest mode\b/i,
    /\bdevelopment mode\b/i,
    /\bdevelopment preview\b/i,
    /\blorem ipsum\b/i,
    /\bplaceholder\b/i,
    /\bdummy content\b/i,
    /\bmock content\b/i,
    /\bsample content\b/i,
    /\btest content\b/i,
    /\bas an ai\b/i,
    /\bi cannot verify\b/i
];

function toBoolean(value, fallback) {
    if (value === undefined || value === null || value === "") return fallback;

    const normalized = String(value).trim().toLowerCase();
    if (["false", "0", "no", "off"].includes(normalized)) return false;
    if (["true", "1", "yes", "on"].includes(normalized)) return true;

    return fallback;
}

function toPositiveNumber(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function isAutoPublishManagedContent(item = {}) {
    const contentType = String(item.content_type || "").trim().toLowerCase();

    return !REVIEW_ONLY_CONTENT_TYPES.has(contentType);
}

export function isAutoPublishEnabled(env = process.env) {
    return toBoolean(env.AI_AUTO_PUBLISH, true);
}

export function autoPublishMaxAgeDays(env = process.env) {
    return toPositiveNumber(env.AI_AUTO_PUBLISH_MAX_AGE_DAYS, DEFAULT_MAX_AGE_DAYS);
}

export function autoPublishBatchSize(env = process.env) {
    const requested = toPositiveNumber(env.AI_AUTO_PUBLISH_BATCH, DEFAULT_BATCH_SIZE);
    const whole = Math.floor(requested);

    if (whole < 1) return DEFAULT_BATCH_SIZE;

    return Math.min(whole, MAX_BATCH_SIZE);
}

/**
 * Decide whether one ai_content_queue row may be published without review.
 *
 * Returns { eligible, reasons }. Reasons are short, human-readable strings so
 * the scheduler can log exactly why an item was held back.
 */
export function evaluateAutoPublishEligibility(item = {}) {
    const reasons = [];
    const status = String(item.status || "pending").trim().toLowerCase();
    const contentType = String(item.content_type || "").trim().toLowerCase();
    const title = String(item.title || "").trim();
    const body = String(item.body || "").trim();
    const scheduledDate = String(item.scheduled_date || "").trim();
    const sourceUrl = String(item.source_url || "").trim();

    if (!AUTO_PUBLISHABLE_STATUSES.has(status)) {
        reasons.push(`queue status is "${status}", which is not auto-publishable`);
    }

    // "draft" is reserved for the news desk. Anything else queued as a draft is
    // incomplete work in progress and must wait for an editor.
    if (status === "draft" && contentType !== "news") {
        reasons.push(`draft items are only auto-published for the news desk, not "${contentType || "unknown"}"`);
    }

    if (contentType === "news" && !sourceUrl) {
        reasons.push("news drafts must carry a source_url");
    }

    if (title.length < MIN_TITLE_LENGTH) {
        reasons.push(`title is shorter than ${MIN_TITLE_LENGTH} characters`);
    }

    if (body.length < MIN_BODY_LENGTH) {
        reasons.push(`body is shorter than ${MIN_BODY_LENGTH} characters`);
    }

    if (!scheduledDate) {
        reasons.push("scheduled_date is missing");
    }

    const searchable = `${title}\n${body}`;
    for (const pattern of BLOCKED_PATTERNS) {
        if (pattern.test(searchable)) {
            reasons.push(`content matches blocked pattern ${pattern}`);
            break;
        }
    }

    return {
        eligible: reasons.length === 0,
        reasons
    };
}

export default {
    evaluateAutoPublishEligibility,
    isAutoPublishManagedContent,
    isAutoPublishEnabled,
    autoPublishMaxAgeDays,
    autoPublishBatchSize
};
