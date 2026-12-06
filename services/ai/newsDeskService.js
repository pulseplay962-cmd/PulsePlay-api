import { supabase } from "../../lib/supabase.js";

import { researchGamingNews } from "./researchService.js";
import { generateArticle } from "./contentService.js";
import {
    normalizeNewsUrl,
    normalizeNewsTitle,
    selectWeeklyCandidates
} from "./newsDeduplication.js";

/**
 * News desk refresh, callable without an HTTP request.
 *
 * Mirrors the admin "refresh" action closely enough for unattended use: same
 * research feed, same deduplication against queued and published records, same
 * candidate selection, same article generator. Drafts are inserted with status
 * "draft" and today's date; the auto-publish gate decides whether each one is
 * published. Images are left to publisherService so a draft that never passes
 * the gate does not spend image credits.
 */

const MIN_TITLE_LENGTH = 12;
const MIN_BODY_LENGTH = 500;

const BLOCKED_PHRASES = [
    "lorem ipsum",
    "insert article",
    "placeholder text",
    "as an ai",
    "i cannot verify"
];

export function isNewsRefreshEnabled(env = process.env) {
    return String(env.NEWS_REFRESH_ENABLED ?? "true")
        .trim()
        .toLowerCase() !== "false";
}

function isUsableArticle(article = {}) {
    const title = String(article?.title || "").trim();
    const body = String(article?.body || "").trim();

    if (title.length < MIN_TITLE_LENGTH || body.length < MIN_BODY_LENGTH) {
        return false;
    }

    const lowerBody = body.toLowerCase();

    return !BLOCKED_PHRASES.some((phrase) => lowerBody.includes(phrase));
}

function buildTopic(source, lane) {
    return [
        "Write a fresh PulsePlay news article based ONLY on the verified research below.",
        lane === "hardware"
            ? "This is a CURRENT GAMING HARDWARE / ACCESSORIES TREND story. Focus on meaningful developments involving GPUs, CPUs, gaming PCs, laptops, monitors, keyboards, mice, headsets, microphones, streaming gear, controllers, storage, networking, gaming accessories, launches, announcements, technology changes, pricing/availability developments, or notable industry trends. Do not turn it into a generic buying guide, product ranking, review, poll, or evergreen tips article."
            : "This is a CURRENT VIDEO-GAME NEWS story. Focus on announcements, releases, delays, updates, expansions, platforms, studios, publishers, events, industry developments, or other timely gaming news. Do not turn it into a gear guide, poll, weekend picks, gaming tips, or evergreen advice article.",
        "Create a clean, natural PulsePlay headline that reads like a real news headline. Do not copy an RSS headline verbatim and do not use generic templates such as 'What to Look For' unless the verified source itself genuinely requires that wording.",
        "Preserve official game, hardware, studio, publisher, manufacturer, product, platform, and event names exactly when known.",
        "Do not invent facts, dates, prices, quotes, specifications, announcements, features, benchmarks, or statistics.",
        "Clearly distinguish confirmed information from speculation and omit unsupported speculation.",
        "If the source reports a claim that is not independently confirmed, attribute it clearly rather than presenting it as established fact.",
        `Content lane: ${lane}`,
        `Source: ${source.source || "Gaming/technology news feed"}`,
        `Published: ${source.published_at || "Unknown"}`,
        `Headline: ${source.title}`,
        `Summary: ${source.summary || "No summary provided."}`,
        `Source URL: ${source.url}`
    ].join("\n\n");
}

async function fetchRecentRecords(table) {
    const { data, error } = await supabase
        .from(table)
        .select("title, source_url")
        .order("created_at", { ascending: false })
        .limit(2000);

    if (error) throw error;

    return data || [];
}

export async function refreshNewsDrafts() {
    const research = await researchGamingNews();

    if (!research?.length) {
        throw new Error(
            "No current gaming or hardware news was returned by the research sources."
        );
    }

    const [queueRows, newsRows] = await Promise.all([
        fetchRecentRecords("ai_content_queue"),
        fetchRecentRecords("news")
    ]);

    const knownRecords = [...queueRows, ...newsRows];

    const existingTitles = new Set(
        knownRecords
            .map((item) => normalizeNewsTitle(item.title))
            .filter(Boolean)
    );

    const existingSourceUrls = new Set(
        knownRecords
            .map((item) => normalizeNewsUrl(item.source_url))
            .filter(Boolean)
    );

    const { selected } = selectWeeklyCandidates(
        research,
        existingTitles,
        existingSourceUrls
    );

    if (!selected.length) {
        return {
            created: 0,
            researched: research.length,
            candidates: 0,
            posts: []
        };
    }

    const scheduledDate = new Date().toISOString().slice(0, 10);
    const posts = [];

    for (const source of selected) {
        const lane = source.source_type === "hardware" ? "hardware" : "gaming";

        let article;

        try {
            article = await generateArticle(buildTopic(source, lane));
        } catch (error) {
            console.error(
                "AI news draft generation failed:",
                source.title,
                error?.message || error
            );
            continue;
        }

        const normalized = {
            title: article?.title || "",
            body: article?.article || article?.body || "",
            social_caption: article?.facebookPost || article?.social_caption || "",
            image_prompt: article?.imagePrompt || article?.image_prompt || "",
            hashtags: Array.isArray(article?.hashtags) ? article.hashtags : []
        };

        if (!isUsableArticle(normalized)) {
            console.warn(
                "AI news draft skipped by quality validation:",
                source.title
            );
            continue;
        }

        const { data, error } = await supabase
            .from("ai_content_queue")
            .insert({
                title: normalized.title,
                content_type: "news",
                category:
                    lane === "hardware"
                        ? "Gaming Hardware & Gear"
                        : "Gaming News & Updates",
                body: normalized.body,
                social_caption: normalized.social_caption,
                image_prompt: normalized.image_prompt,
                hashtags: normalized.hashtags,
                image_url: "",
                source_url: normalizeNewsUrl(source.url),
                source_name: source.source || "",
                research_source_index: research.indexOf(source),
                status: "draft",
                scheduled_date: scheduledDate
            })
            .select()
            .single();

        if (error) {
            console.error("AI news queue insert failed:", error);
            continue;
        }

        posts.push(data);
    }

    console.log(
        `AI news desk refresh created ${posts.length} draft(s) from ${selected.length} candidate(s).`
    );

    return {
        created: posts.length,
        researched: research.length,
        candidates: selected.length,
        posts
    };
}

export default {
    refreshNewsDrafts,
    isNewsRefreshEnabled
};
