import test from "node:test";
import assert from "node:assert/strict";

import {
    evaluateAutoPublishEligibility,
    isAutoPublishManagedContent,
    isAutoPublishEnabled,
    autoPublishBatchSize,
    autoPublishMaxAgeDays,
    MIN_BODY_LENGTH
} from "../services/ai/autoPublishPolicy.js";

const validItem = {
    status: "pending",
    title: "A complete gaming article headline",
    body: "PulsePlay weekly content body. ".repeat(30),
    scheduled_date: "2026-12-01"
};

const validNewsDraft = {
    status: "draft",
    content_type: "news",
    title: "A complete hardware news headline",
    body: "PulsePlay news desk article body. ".repeat(30),
    scheduled_date: "2026-12-01",
    source_url: "https://example.com/story"
};

test("accepts a complete pending article", () => {
    const result = evaluateAutoPublishEligibility(validItem);

    assert.equal(result.eligible, true);
    assert.deepEqual(result.reasons, []);
});

test("accepts a sourced news desk draft", () => {
    const result = evaluateAutoPublishEligibility(validNewsDraft);

    assert.equal(result.eligible, true);
    assert.deepEqual(result.reasons, []);
});

test("leaves review-only content types alone", () => {
    assert.equal(isAutoPublishManagedContent({ content_type: "video" }), false);
    assert.equal(isAutoPublishManagedContent({ content_type: "news" }), true);
    assert.equal(isAutoPublishManagedContent({ content_type: "gaming_news" }), true);
    assert.equal(isAutoPublishManagedContent({}), true);
});

test("rejects drafts that are not from the news desk", () => {
    const result = evaluateAutoPublishEligibility({
        ...validItem,
        status: "draft"
    });

    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("news desk")));
});

test("rejects news drafts without a source url", () => {
    const result = evaluateAutoPublishEligibility({
        ...validNewsDraft,
        source_url: ""
    });

    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("source_url")));
});

test("rejects content that is still marked as development or test material", () => {
    const cases = [
        { ...validItem, title: "[DEV] Gaming News & Industry Updates" },
        { ...validItem, body: `${validItem.body} This is a development mode preview.` },
        { ...validItem, title: "[TEST] Something" },
        { ...validItem, body: `${validItem.body} TEST MODE draft only.` },
        { ...validItem, body: `${validItem.body} Lorem ipsum dolor sit amet.` }
    ];

    for (const item of cases) {
        const result = evaluateAutoPublishEligibility(item);
        assert.equal(result.eligible, false, `expected rejection for: ${item.title}`);
        assert.ok(result.reasons.length > 0);
    }
});

test("rejects thin articles", () => {
    const result = evaluateAutoPublishEligibility({
        ...validItem,
        body: "x".repeat(MIN_BODY_LENGTH - 1)
    });

    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("body")));
});

test("rejects items that are not auto-publishable", () => {
    const result = evaluateAutoPublishEligibility({
        ...validItem,
        status: "approved"
    });

    assert.equal(result.eligible, false);
});

test("rejects items without a scheduled date", () => {
    const result = evaluateAutoPublishEligibility({
        ...validItem,
        scheduled_date: null
    });

    assert.equal(result.eligible, false);
    assert.ok(result.reasons.some((reason) => reason.includes("scheduled_date")));
});

test("auto-publish is enabled by default and can be switched off", () => {
    assert.equal(isAutoPublishEnabled({}), true);
    assert.equal(isAutoPublishEnabled({ AI_AUTO_PUBLISH: "true" }), true);
    assert.equal(isAutoPublishEnabled({ AI_AUTO_PUBLISH: "false" }), false);
});

test("batch size and max age fall back to defaults and clamp", () => {
    assert.equal(autoPublishBatchSize({}), 5);
    assert.equal(autoPublishBatchSize({ AI_AUTO_PUBLISH_BATCH: "0" }), 5);
    assert.equal(autoPublishBatchSize({ AI_AUTO_PUBLISH_BATCH: "500" }), 20);
    assert.equal(autoPublishBatchSize({ AI_AUTO_PUBLISH_BATCH: "2" }), 2);

    assert.equal(autoPublishMaxAgeDays({}), 7);
    assert.equal(autoPublishMaxAgeDays({ AI_AUTO_PUBLISH_MAX_AGE_DAYS: "3" }), 3);
    assert.equal(autoPublishMaxAgeDays({ AI_AUTO_PUBLISH_MAX_AGE_DAYS: "abc" }), 7);
});
