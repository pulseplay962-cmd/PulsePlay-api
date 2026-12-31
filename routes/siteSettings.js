import express from "express";
import { supabase } from "../lib/supabase.js";
import { requireAdmin } from "../middleware/adminAuth.js";

const router = express.Router();

const ALLOWED_SETTINGS = new Set([
  "hero_title",
  "hero_subtitle",
  "website_url",
  "twitch_channel",
  "discord_url",
  "youtube_url",
  "amazon_url",
  "throne_url",
  "homepage_logo_url",
  "homepage_featured_games_enabled",
  "homepage_featured_games_limit",
  "homepage_announcement_enabled",
  "homepage_announcement_message",
]);

const URL_SETTINGS = new Set([
  "website_url",
  "discord_url",
  "youtube_url",
  "amazon_url",
  "throne_url",
  "homepage_logo_url",
]);

export function validateSiteSettingsPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { error: "Settings must be provided as an object." };
  }

  const entries = Object.entries(payload);
  if (entries.length === 0 || entries.length > ALLOWED_SETTINGS.size) {
    return { error: "Provide at least one valid setting." };
  }

  const rows = [];
  for (const [key, rawValue] of entries) {
    if (!ALLOWED_SETTINGS.has(key)) {
      return { error: `Setting is not editable: ${key}` };
    }

    if (typeof rawValue !== "string" || rawValue.length > 2000) {
      return { error: `Invalid value for ${key}.` };
    }

    const value = rawValue.trim();
    if (URL_SETTINGS.has(key) && value) {
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          throw new Error("Unsupported URL protocol");
        }
      } catch {
        return { error: `Enter a valid http or https URL for ${key}.` };
      }
    }

    if (key === "homepage_featured_games_enabled" || key === "homepage_announcement_enabled") {
      if (value !== "true" && value !== "false") {
        return { error: `Choose true or false for ${key}.` };
      }
    }

    if (key === "homepage_featured_games_limit") {
      const limit = Number(value);
      if (!Number.isInteger(limit) || limit < 1 || limit > 12) {
        return { error: "Featured games limit must be a whole number from 1 to 12." };
      }
    }

    if (key === "homepage_announcement_message" && value.length > 240) {
      return { error: "Announcement messages must be 240 characters or fewer." };
    }

    rows.push({ key, value, update_at: new Date().toISOString() });
  }

  return { rows };
}

// Public read-only settings are used by the homepage. Writes always require an admin session.
router.get("/", async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from("settings")
      .select("key,value");

    if (error) throw error;
    res.json({ success: true, settings: data || [] });
  } catch (error) {
    console.error("Public site settings read failed:", error);
    res.status(500).json({ success: false, error: "Unable to load site settings." });
  }
});

router.put("/", requireAdmin, async (req, res) => {
  const validation = validateSiteSettingsPayload(req.body?.settings);
  if (validation.error) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  try {
    const { data, error } = await supabase
      .from("settings")
      .upsert(validation.rows, { onConflict: "key" })
      .select("key,value");

    if (error) throw error;
    res.json({ success: true, settings: data || [] });
  } catch (error) {
    console.error("Admin site settings save failed:", error);
    res.status(500).json({ success: false, error: "Unable to save site settings." });
  }
});

export default router;
