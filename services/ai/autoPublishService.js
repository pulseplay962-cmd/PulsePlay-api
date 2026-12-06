import { supabase } from "../../lib/supabase.js";

import { publishAIContent } from "./publisherService.js";

import {
    evaluateAutoPublishEligibility,
    isAutoPublishManagedContent,
    isAutoPublishEnabled,
    autoPublishMaxAgeDays,
    autoPublishBatchSize
} from "./autoPublishPolicy.js";


// =====================================
// Date Helpers
// =====================================

function todayIsoDate() {
    return new Date().toISOString().slice(0, 10);
}

function ageInDays(scheduledDate) {
    const scheduled = Date.parse(`${String(scheduledDate).slice(0, 10)}T00:00:00Z`);

    if (!Number.isFinite(scheduled)) return null;

    return Math.floor((Date.now() - scheduled) / (24 * 60 * 60 * 1000));
}


// =====================================
// Queue Status Update (best effort)
// =====================================

async function setQueueStatus(id, status, reason) {
    const { error } = await supabase
        .from("ai_content_queue")
        .update({ status })
        .eq("id", id);

    if (error) {
        console.error(
            `Failed to mark AI queue item ${id} as ${status}:`,
            error.message || error
        );
        return;
    }

    if (reason) {
        console.log(`AI queue item ${id} marked ${status}: ${reason}`);
    }
}


// =====================================
// Automatic AI Publishing
// =====================================
//
// Runs without an administrator in the loop. Every candidate must pass the
// deterministic gate in autoPublishPolicy.js before it is promoted, and the
// publisher still performs its own duplicate and atomic-claim checks.
//
// Disable with AI_AUTO_PUBLISH=false.

export async function autoPublishDueAIContent() {

    if (!isAutoPublishEnabled()) {
        console.log(
            "AI auto-publish skipped: AI_AUTO_PUBLISH is disabled."
        );
        return [];
    }

    const today = todayIsoDate();
    const batchSize = autoPublishBatchSize();
    const maxAgeDays = autoPublishMaxAgeDays();

    // "pending" is the weekly package; "draft" is the news desk. The policy
    // below is what actually allows a draft through.
    const { data, error } = await supabase
        .from("ai_content_queue")
        .select("*")
        .in("status", ["pending", "draft"])
        .lte("scheduled_date", today)
        .order("scheduled_date", { ascending: true })
        .limit(batchSize);

    if (error) {
        console.error("AI auto-publish queue lookup failed:", error);
        throw error;
    }

    const rows = data || [];

    // Twitch highlights queue as "video" for human review when AUTO_PUBLISH is
    // off. Leave those rows exactly as they are instead of rejecting them.
    const due = rows.filter(
        (item) =>
            isAutoPublishManagedContent(item) &&
            (item.status === "pending" ||
                (item.status === "draft" && item.content_type === "news"))
    );

    const reviewOnly = rows.length - due.length;

    if (reviewOnly > 0) {
        console.log(
            `AI auto-publish: leaving ${reviewOnly} review-only queue item(s) untouched.`
        );
    }

    if (due.length === 0) {
        console.log("AI auto-publish: no content is due today.");
        return [];
    }

    console.log(
        `AI auto-publish: ${due.length} item(s) due on or before ${today}.`
    );

    const published = [];

    for (const item of due) {

        const age = ageInDays(item.scheduled_date);

        if (age !== null && age > maxAgeDays) {
            await setQueueStatus(
                item.id,
                "rejected",
                `scheduled ${age} days ago, older than AI_AUTO_PUBLISH_MAX_AGE_DAYS (${maxAgeDays})`
            );
            continue;
        }

        const { eligible, reasons } = evaluateAutoPublishEligibility(item);

        if (!eligible) {
            await setQueueStatus(
                item.id,
                "rejected",
                `failed the auto-publish gate: ${reasons.join("; ")}`
            );
            continue;
        }

        // Claim the item by moving pending/draft -> approved atomically. If
        // another run already claimed it, this returns nothing and we skip it.
        const { data: claimed, error: claimError } = await supabase
            .from("ai_content_queue")
            .update({ status: "approved" })
            .eq("id", item.id)
            .eq("status", item.status)
            .select("id")
            .maybeSingle();

        if (claimError) {
            console.error(
                `AI auto-publish could not claim queue item ${item.id}:`,
                claimError
            );
            continue;
        }

        if (!claimed) {
            console.log(
                `AI auto-publish skipped queue item ${item.id}: already claimed.`
            );
            continue;
        }

        try {

            const result = await publishAIContent({
                ...item,
                status: "approved"
            });

            published.push({
                id: item.id,
                newsId: result?.article?.id || null,
                title: item.title
            });

            console.log("AI AUTO-PUBLISHED:", item.title);

        } catch (error) {

            console.error(
                "AI AUTO-PUBLISH FAILED:",
                item.title,
                error?.message || error
            );

            await setQueueStatus(item.id, "failed");
        }
    }

    return published;
}

export default {
    autoPublishDueAIContent
};
