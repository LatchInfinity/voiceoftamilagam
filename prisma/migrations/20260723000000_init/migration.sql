CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN', 'MODERATOR');
CREATE TYPE "OtpPurpose" AS ENUM ('LOGIN');
CREATE TYPE "ReactionType" AS ENUM ('LOVE', 'LIKE');

CREATE TABLE "users" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "profile_image" TEXT,
  "preferred_language" TEXT NOT NULL DEFAULT 'ta',
  "role" "UserRole" NOT NULL DEFAULT 'USER',
  "email_verified" BOOLEAN NOT NULL DEFAULT false,
  "blocked" BOOLEAN NOT NULL DEFAULT false,
  "blocked_at" TIMESTAMP(3),
  "blocked_by" TEXT,
  "ban_reason" TEXT,
  "points" INTEGER NOT NULL DEFAULT 0,
  "level" INTEGER NOT NULL DEFAULT 1,
  "reading_streak" INTEGER NOT NULL DEFAULT 0,
  "listening_streak" INTEGER NOT NULL DEFAULT 0,
  "last_active_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_login" TIMESTAMP(3),
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "email_otps" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "otp_hash" TEXT NOT NULL,
  "purpose" "OtpPurpose" NOT NULL DEFAULT 'LOGIN',
  "expires_at" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_otps_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_sessions" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "csrf_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "user_agent" TEXT,
  "ip_hash" TEXT,
  CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "news" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT,
  "content" TEXT,
  "category" TEXT NOT NULL,
  "district" TEXT,
  "language" TEXT NOT NULL DEFAULT 'ta',
  "source" TEXT NOT NULL,
  "source_url" TEXT,
  "image_url" TEXT,
  "audio_url" TEXT,
  "published_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "news_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "saved_articles" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "saved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "saved_articles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reading_history" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "viewed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reading_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reactions" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "reaction_type" "ReactionType" NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "comments" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "article_id" TEXT NOT NULL,
  "parent_id" TEXT,
  "username" TEXT NOT NULL,
  "avatar" TEXT,
  "text" TEXT NOT NULL,
  "likes" INTEGER NOT NULL DEFAULT 0,
  "liked_by" TEXT NOT NULL DEFAULT '[]',
  "status" TEXT NOT NULL DEFAULT 'active',
  "flagged" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_email_verified_idx" ON "users"("email_verified");
CREATE INDEX "users_last_login_idx" ON "users"("last_login");
CREATE INDEX "users_blocked_idx" ON "users"("blocked");
CREATE INDEX "users_role_idx" ON "users"("role");

CREATE INDEX "email_otps_email_purpose_created_at_idx" ON "email_otps"("email", "purpose", "created_at");
CREATE INDEX "email_otps_expires_at_idx" ON "email_otps"("expires_at");

CREATE UNIQUE INDEX "user_sessions_token_hash_key" ON "user_sessions"("token_hash");
CREATE INDEX "user_sessions_user_id_expires_at_idx" ON "user_sessions"("user_id", "expires_at");
CREATE INDEX "user_sessions_revoked_at_idx" ON "user_sessions"("revoked_at");

CREATE UNIQUE INDEX "news_source_url_key" ON "news"("source_url");
CREATE INDEX "news_published_at_idx" ON "news"("published_at");
CREATE INDEX "news_category_published_at_idx" ON "news"("category", "published_at");
CREATE INDEX "news_district_idx" ON "news"("district");

CREATE UNIQUE INDEX "saved_articles_user_id_article_id_key" ON "saved_articles"("user_id", "article_id");
CREATE INDEX "saved_articles_article_id_idx" ON "saved_articles"("article_id");

CREATE INDEX "reading_history_user_id_viewed_at_idx" ON "reading_history"("user_id", "viewed_at");
CREATE INDEX "reading_history_article_id_idx" ON "reading_history"("article_id");

CREATE UNIQUE INDEX "reactions_user_id_article_id_key" ON "reactions"("user_id", "article_id");
CREATE INDEX "reactions_article_id_reaction_type_idx" ON "reactions"("article_id", "reaction_type");

CREATE INDEX "comments_article_id_created_at_idx" ON "comments"("article_id", "created_at");
CREATE INDEX "comments_user_id_created_at_idx" ON "comments"("user_id", "created_at");
CREATE INDEX "comments_status_idx" ON "comments"("status");
CREATE INDEX "comments_flagged_idx" ON "comments"("flagged");

ALTER TABLE "user_sessions"
  ADD CONSTRAINT "user_sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "saved_articles"
  ADD CONSTRAINT "saved_articles_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "saved_articles"
  ADD CONSTRAINT "saved_articles_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "news"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "reading_history"
  ADD CONSTRAINT "reading_history_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "reading_history"
  ADD CONSTRAINT "reading_history_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "news"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "reactions"
  ADD CONSTRAINT "reactions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "reactions"
  ADD CONSTRAINT "reactions_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "news"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "comments"
  ADD CONSTRAINT "comments_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "comments"
  ADD CONSTRAINT "comments_article_id_fkey"
  FOREIGN KEY ("article_id") REFERENCES "news"("id") ON DELETE CASCADE ON UPDATE CASCADE;
