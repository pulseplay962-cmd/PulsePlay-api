import express from "express";
import { supabase } from "../lib/supabase.js";
import { requireAdmin } from "../middleware/adminAuth.js";
import { validateSiteSettingsPayload } from "../services/siteSettingsValidation.js";

const router = express.Router();

const PUBLIC_SETTINGS = [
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
];

// Public read-only settings are used by the homepage. Writes always require an admin session.
router.get("/", async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from("settings")
      .select("key,value")
      .in("key", PUBLIC_SETTINGS);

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
