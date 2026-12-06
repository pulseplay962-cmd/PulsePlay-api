import { pollAndPublishTwitch } from "./twitchPoller.js";
import { processSocialQueueItem } from "./facebookPoster.js";
import { supabase } from "../../lib/supabase.js";
import { generateAndSaveWeeklyContent } from "../ai/contentService.js";
import { cleanupAIQueue } from "../ai/queueCleanupService.js";
import { autoPublishDueAIContent } from "../ai/autoPublishService.js";
import { refreshNewsDrafts, isNewsRefreshEnabled } from "../ai/newsDeskService.js";
import { syncRecentStreamVods } from "../ai/streamClipService.js";
import { getPackageWeekDates } from "./packageSchedule.js";


// Queue rows in these states mean a weekly package item still exists.
const ACTIVE_QUEUE_STATUSES = [
    "pending",
    "approved",
    "publishing",
    "published"
];


// =====================================
// Process Pending Social Posts
// =====================================

async function processPendingSocialPosts(limit = 10) {

    const { data, error } = await supabase
        .from("social_queue")
        .select("*")
        .eq("status", "scheduled")
        .order("created_at", { ascending: true })
        .limit(limit);

    if (error) {

        console.error(
            "Failed fetching social queue:",
            error
        );

        return [];
    }

    const results = [];

    for (const item of data || []) {

        try {

            await processSocialQueueItem(item);

            results.push(item.id);

        } catch (err) {

            console.error(
                "Failed posting social item:",
                err
            );
        }
    }

    return results;
}


// =====================================
// Check Whether The Coming Weekly Package Exists
// =====================================
//
// Coverage is checked against the Monday-Friday window the generator writes
// for, not a flat row count: a count drifts as articles publish, which made
// the old check regenerate five articles on every scheduler run.

export async function weeklyPackageExists(now = new Date()) {

    const packageDates = getPackageWeekDates(now);

    const { data, error } = await supabase
        .from("ai_content_queue")
        .select("scheduled_date")
        .in("scheduled_date", packageDates)
        .in("status", ACTIVE_QUEUE_STATUSES);

    if (error) {

        console.error(
            "Failed checking AI weekly package:",
            error
        );

        throw error;
    }

    const covered = new Set(
        (data || [])
            .map((row) => String(row.scheduled_date || "").slice(0, 10))
            .filter(Boolean)
    );

    return packageDates.every((date) => covered.has(date));
}


// =====================================
// Generate Weekly AI Content If Needed
// =====================================

async function processWeeklyAIContent() {

    console.log(
        "Checking AI weekly content package..."
    );

    const exists = await weeklyPackageExists();

    if (exists) {

        console.log(
            "AI weekly package already exists — skipping generation."
        );

        return { skipped: true, generated: 0 };
    }

    console.log(
        "AI weekly package not found — generating new package..."
    );

    const posts = await generateAndSaveWeeklyContent();

    console.log(
        "AI weekly package generated successfully:",
        posts?.length || 0,
        "posts"
    );

    return {
        skipped: false,
        generated: posts?.length || 0
    };
}


// =====================================
// News Desk Refresh (once per day)
// =====================================

async function newsDraftsExistToday() {

    const startOfDay =
        `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;

    const { data, error } = await supabase
        .from("ai_content_queue")
        .select("id")
        .eq("content_type", "news")
        .gte("created_at", startOfDay)
        .limit(1);

    if (error) throw error;

    return (data || []).length > 0;
}

async function processNewsDeskRefresh() {

    if (!isNewsRefreshEnabled()) {

        console.log(
            "News desk refresh skipped: NEWS_REFRESH_ENABLED is disabled."
        );

        return { skipped: true, created: 0 };
    }

    if (await newsDraftsExistToday()) {

        console.log(
            "News desk refresh skipped: drafts already created today."
        );

        return { skipped: true, created: 0 };
    }

    const result = await refreshNewsDrafts();

    console.log(
        "News desk refresh created:",
        result?.created || 0,
        "draft(s)"
    );

    return {
        skipped: false,
        created: result?.created || 0
    };
}


// =====================================
// Scheduler
// =====================================

export async function runOnce() {

    const summary = {
        startedAt: new Date().toISOString(),
        finishedAt: null,
        cleanupRemoved: 0,
        weekly: { skipped: false, generated: 0 },
        newsDesk: { skipped: false, created: 0 },
        autoPublished: 0,
        streamVodsSynced: false,
        socialProcessed: 0,
        errors: []
    };

    console.log(
        "================================="
    );

    console.log(
        "Scheduler run started"
    );

    console.log(
        "================================="
    );


    // AI Queue Cleanup

    try {

        summary.cleanupRemoved = await cleanupAIQueue();

    } catch (err) {

        console.error(
            "AI queue cleanup error:",
            err
        );

        summary.errors.push(`cleanup: ${err?.message || err}`);
    }


    // AI Weekly Content

    try {

        summary.weekly = await processWeeklyAIContent();

    } catch (err) {

        console.error(
            "AI weekly content generation error:",
            err
        );

        summary.errors.push(`weekly content: ${err?.message || err}`);
    }


    // News Desk Refresh

    try {

        summary.newsDesk = await processNewsDeskRefresh();

    } catch (err) {

        console.error(
            "News desk refresh error:",
            err
        );

        summary.errors.push(`news desk: ${err?.message || err}`);
    }


    // AI Automatic Publishing

    try {

        const published = await autoPublishDueAIContent();

        summary.autoPublished = published.length;

        console.log(
            "AI auto-publish processed:",
            published.length,
            "articles"
        );

    } catch (err) {

        console.error(
            "AI auto-publish error:",
            err
        );

        summary.errors.push(`auto-publish: ${err?.message || err}`);
    }


    // Twitch VOD discovery for AI Clip Command Center

    const twitchChannel =
        process.env.TWITCH_CHANNEL ||
        "Veiltactician";

    try {

        await syncRecentStreamVods(twitchChannel, 10);

        summary.streamVodsSynced = true;

        console.log("AI stream VOD library synced.");

    } catch (err) {

        console.error("AI stream VOD sync error:", err);

        summary.errors.push(`stream vods: ${err?.message || err}`);
    }


    // Twitch

    try {

        await pollAndPublishTwitch(
            twitchChannel,
            5
        );

    } catch (err) {

        console.error(
            "Twitch poll error:",
            err
        );

        summary.errors.push(`twitch: ${err?.message || err}`);
    }


    // Facebook / social queue

    if (
        process.env.FB_PAGE_ID &&
        process.env.FB_PAGE_ACCESS_TOKEN
    ) {

        try {

            const posted =
                await processPendingSocialPosts(10);

            summary.socialProcessed = posted.length;

            console.log(
                "Social posts processed:",
                posted.length
            );

        } catch (err) {

            console.error(
                "Social processing error:",
                err
            );

            summary.errors.push(`social queue: ${err?.message || err}`);
        }

    } else {

        console.log(
            "FB credentials not found — skipping social queue processing."
        );
    }


    summary.finishedAt = new Date().toISOString();

    console.log(
        "================================="
    );

    console.log(
        "Scheduler run complete",
        JSON.stringify(summary)
    );

    console.log(
        "================================="
    );

    return summary;
}


export default {
    runOnce,
    weeklyPackageExists
};
