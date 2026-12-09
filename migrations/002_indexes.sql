CREATE INDEX IF NOT EXISTS ideas_user_created_idx ON ideas (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idea_versions_idea_version_idx ON idea_versions (idea_id, version DESC);
CREATE INDEX IF NOT EXISTS verdicts_version_idx ON verdicts (version_id);
CREATE INDEX IF NOT EXISTS dimension_scores_verdict_idx ON dimension_scores (verdict_id);
CREATE INDEX IF NOT EXISTS card_sources_card_idx ON card_sources (card_id);
CREATE INDEX IF NOT EXISTS chunks_card_idx ON chunks (card_id);
CREATE INDEX IF NOT EXISTS niche_stats_niche_month_idx ON niche_stats (niche_id, month);
CREATE INDEX IF NOT EXISTS traces_index_created_idx ON traces_index (created_at DESC);
