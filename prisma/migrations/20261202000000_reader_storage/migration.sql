ALTER TABLE news ADD COLUMN feed_data JSONB,
  ADD COLUMN plays_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN shares_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN saves_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN reactions_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comments ADD COLUMN flag_reason TEXT;
-- Sessions issued by the former mobile flow cannot be distinguished from verified sessions for these accounts.
UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP
WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE mobile_number IS NOT NULL);
CREATE TABLE admin_accounts (id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
CREATE TABLE media_assets (
  key TEXT PRIMARY KEY, content_type TEXT NOT NULL, bytes BYTEA NOT NULL,
  size INTEGER NOT NULL, metadata TEXT
);
CREATE TABLE request_quotas (key TEXT PRIMARY KEY, used INTEGER NOT NULL, reset_at TIMESTAMP(3) NOT NULL);
CREATE TABLE feed_settings (id TEXT PRIMARY KEY, active BOOLEAN NOT NULL);
CREATE TABLE feed_sync_leases (id TEXT PRIMARY KEY, token TEXT, locked_until TIMESTAMP(3), last_success_at TIMESTAMP(3));
CREATE VIEW reader_articles AS
SELECT id, title, summary, content, category, district, language, source, source_url, image_url,
       published_at, created_at, updated_at,
       COALESCE(feed_data->>'headline', title) AS headline,
       CASE WHEN feed_data->>'retention' = 'archived' THEN 'archived'
            WHEN published_at >= CURRENT_TIMESTAMP AT TIME ZONE 'UTC' - INTERVAL '24 hours' THEN 'breaking'
            ELSE 'recent' END AS retention,
       feed_data->>'english_title' AS english_title,
       feed_data->>'english_headline' AS english_headline,
       feed_data->>'english_summary' AS english_summary,
       feed_data->>'english_content' AS english_content,
       feed_data->>'translation_provider' AS translation_provider,
       feed_data->>'translation_updated_at' AS translation_updated_at,
       feed_data->>'source_logo_url' AS source_logo_url,
       feed_data->>'image_source' AS image_source,
       feed_data->>'ai_image_url' AS ai_image_url,
       feed_data->>'ai_image_prompt' AS ai_image_prompt,
       feed_data->>'ai_image_generated_at' AS ai_image_generated_at,
       feed_data->>'ai_video_url' AS ai_video_url,
       feed_data->>'video_status' AS video_status,
       feed_data->>'video_prompt' AS video_prompt,
       feed_data->>'video_generated_at' AS video_generated_at,
       feed_data->>'video_thumbnail' AS video_thumbnail,
       feed_data->>'animation_scene' AS animation_scene,
       feed_data->>'animation_embed_url' AS animation_embed_url,
       feed_data->>'slug' AS slug,
       feed_data->>'search_keywords' AS search_keywords,
       feed_data->>'tags' AS tags,
       plays_count,
       shares_count,
       saves_count,
       reactions_count,
       COALESCE((feed_data->>'video_duration')::integer, 0) AS video_duration,
       COALESCE((feed_data->>'audio_generated')::integer, 0) AS audio_generated
FROM news;
