-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "group_member_role" AS ENUM ('LEADER', 'MEMBER');

-- CreateEnum
CREATE TYPE "shopping_list_status" AS ENUM ('OPEN', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "shopping_item_status" AS ENUM ('PENDING', 'PURCHASED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "meal_type" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER');

-- CreateEnum
CREATE TYPE "meal_plan_status" AS ENUM ('PLANNED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "inventory_event_type" AS ENUM ('CONSUMED', 'DISCARDED', 'EXPIRED', 'ADJUSTED');

-- CreateEnum
CREATE TYPE "device_platform" AS ENUM ('IOS', 'ANDROID');

-- CreateEnum
CREATE TYPE "notification_status" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(320) NOT NULL,
    "username" VARCHAR(30),
    "password_hash" TEXT NOT NULL,
    "full_name" VARCHAR(100) NOT NULL,
    "gender" VARCHAR(16),
    "preferred_language" VARCHAR(8) NOT NULL DEFAULT 'vi',
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "avatar_storage_path" TEXT,
    "email_verified_at" TIMESTAMPTZ(6),
    "is_system_admin" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "device_name" VARCHAR(120),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_groups" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_members" (
    "group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "group_member_role" NOT NULL DEFAULT 'MEMBER',
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_members_pkey" PRIMARY KEY ("group_id","user_id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "description" TEXT,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(40) NOT NULL,
    "abbreviation" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID,
    "category_id" UUID NOT NULL,
    "default_unit_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_id" UUID NOT NULL,
    "storage_path" TEXT NOT NULL,
    "content_type" VARCHAR(100),
    "size_bytes" BIGINT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_nutrition" (
    "food_id" UUID NOT NULL,
    "basis_quantity" DECIMAL(10,3) NOT NULL DEFAULT 100,
    "basis_unit" VARCHAR(16) NOT NULL DEFAULT 'g',
    "calories_kcal" DECIMAL(10,2),
    "protein_g" DECIMAL(10,2),
    "carbohydrates_g" DECIMAL(10,2),
    "fat_g" DECIMAL(10,2),
    "fiber_g" DECIMAL(10,2),
    "sugar_g" DECIMAL(10,2),
    "sodium_mg" DECIMAL(10,2),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_nutrition_pkey" PRIMARY KEY ("food_id")
);

-- CreateTable
CREATE TABLE "dietary_tags" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(40) NOT NULL,
    "display_name" VARCHAR(80) NOT NULL,

    CONSTRAINT "dietary_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_dietary_tags" (
    "food_id" UUID NOT NULL,
    "dietary_tag_id" UUID NOT NULL,

    CONSTRAINT "food_dietary_tags_pkey" PRIMARY KEY ("food_id","dietary_tag_id")
);

-- CreateTable
CREATE TABLE "allergens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(40) NOT NULL,
    "display_name" VARCHAR(80) NOT NULL,

    CONSTRAINT "allergens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_allergens" (
    "food_id" UUID NOT NULL,
    "allergen_id" UUID NOT NULL,

    CONSTRAINT "food_allergens_pkey" PRIMARY KEY ("food_id","allergen_id")
);

-- CreateTable
CREATE TABLE "user_dietary_preferences" (
    "user_id" UUID NOT NULL,
    "dietary_tag_id" UUID NOT NULL,

    CONSTRAINT "user_dietary_preferences_pkey" PRIMARY KEY ("user_id","dietary_tag_id")
);

-- CreateTable
CREATE TABLE "user_allergen_avoidances" (
    "user_id" UUID NOT NULL,
    "allergen_id" UUID NOT NULL,

    CONSTRAINT "user_allergen_avoidances_pkey" PRIMARY KEY ("user_id","allergen_id")
);

-- CreateTable
CREATE TABLE "user_nutrition_goals" (
    "user_id" UUID NOT NULL,
    "daily_calorie_target_kcal" DECIMAL(10,2),
    "daily_protein_target_g" DECIMAL(10,2),
    "daily_carbohydrate_target_g" DECIMAL(10,2),
    "daily_fat_target_g" DECIMAL(10,2),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_nutrition_goals_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "packaged_products" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_id" UUID NOT NULL,
    "barcode" VARCHAR(64),
    "brand" VARCHAR(120),
    "package_quantity" DECIMAL(12,3),
    "package_unit_id" UUID,
    "image_storage_path" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "packaged_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_price_observations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_id" UUID NOT NULL,
    "product_id" UUID,
    "store_name" VARCHAR(120),
    "price" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "observed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" VARCHAR(80),
    "created_by_user_id" UUID,

    CONSTRAINT "food_price_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fridge_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "product_id" UUID,
    "unit_id" UUID NOT NULL,
    "created_by_user_id" UUID,
    "quantity" DECIMAL(12,3) NOT NULL,
    "added_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiry_date" DATE,
    "storage_location" VARCHAR(80),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fridge_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID NOT NULL,
    "fridge_item_id" UUID,
    "food_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "event_type" "inventory_event_type" NOT NULL,
    "quantity_delta" DECIMAL(12,3) NOT NULL,
    "note" TEXT,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_lists" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "assigned_to_user_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "note" TEXT,
    "planned_date" DATE NOT NULL,
    "budget_amount" DECIMAL(12,2),
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "status" "shopping_list_status" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shopping_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_list_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "list_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "product_id" UUID,
    "unit_id" UUID NOT NULL,
    "assigned_to_user_id" UUID,
    "quantity_planned" DECIMAL(12,3) NOT NULL,
    "quantity_purchased" DECIMAL(12,3),
    "estimated_unit_price" DECIMAL(12,2),
    "actual_unit_price" DECIMAL(12,2),
    "status" "shopping_item_status" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shopping_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID,
    "created_by_user_id" UUID,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "instructions_html" TEXT,
    "servings" DECIMAL(8,2),
    "image_storage_path" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_ingredients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipe_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "note" VARCHAR(200),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_dietary_tags" (
    "recipe_id" UUID NOT NULL,
    "dietary_tag_id" UUID NOT NULL,

    CONSTRAINT "recipe_dietary_tags_pkey" PRIMARY KEY ("recipe_id","dietary_tag_id")
);

-- CreateTable
CREATE TABLE "meal_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "planned_date" DATE NOT NULL,
    "meal_period" "meal_type" NOT NULL,
    "note" TEXT,
    "status" "meal_plan_status" NOT NULL DEFAULT 'PLANNED',
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_plan_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "meal_plan_id" UUID NOT NULL,
    "food_id" UUID,
    "recipe_id" UUID,
    "servings" DECIMAL(8,2),
    "note" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meal_plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "platform" "device_platform" NOT NULL,
    "fcm_token" TEXT NOT NULL,
    "device_name" VARCHAR(120),
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "group_id" UUID,
    "notification_type" VARCHAR(60) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "status" "notification_status" NOT NULL DEFAULT 'PENDING',
    "provider_message_id" TEXT,
    "error_message" TEXT,
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(80),
    "entity_id" UUID,
    "details" JSONB,
    "ip_address" INET,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_refresh_tokens_token_hash_key" ON "auth_refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "auth_refresh_tokens_user_expiry_idx" ON "auth_refresh_tokens"("user_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "email_verification_tokens_user_idx" ON "email_verification_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE INDEX "group_members_user_idx" ON "group_members"("user_id");

-- CreateIndex
CREATE INDEX "categories_group_idx" ON "categories"("group_id");

-- CreateIndex
CREATE INDEX "foods_category_idx" ON "foods"("category_id");

-- CreateIndex
CREATE INDEX "foods_group_idx" ON "foods"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "food_images_storage_path_key" ON "food_images"("storage_path");

-- CreateIndex
CREATE INDEX "food_images_food_idx" ON "food_images"("food_id");

-- CreateIndex
CREATE UNIQUE INDEX "dietary_tags_code_key" ON "dietary_tags"("code");

-- CreateIndex
CREATE UNIQUE INDEX "allergens_code_key" ON "allergens"("code");

-- CreateIndex
CREATE UNIQUE INDEX "packaged_products_barcode_key" ON "packaged_products"("barcode");

-- CreateIndex
CREATE INDEX "packaged_products_food_idx" ON "packaged_products"("food_id");

-- CreateIndex
CREATE INDEX "food_price_observations_food_time_idx" ON "food_price_observations"("food_id", "observed_at" DESC);

-- CreateIndex
CREATE INDEX "food_price_observations_product_time_idx" ON "food_price_observations"("product_id", "observed_at" DESC);

-- CreateIndex
CREATE INDEX "fridge_items_group_expiry_idx" ON "fridge_items"("group_id", "expiry_date");

-- CreateIndex
CREATE INDEX "fridge_items_food_idx" ON "fridge_items"("food_id");

-- CreateIndex
CREATE INDEX "inventory_events_group_time_idx" ON "inventory_events"("group_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_events_food_time_idx" ON "inventory_events"("food_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "shopping_lists_group_date_idx" ON "shopping_lists"("group_id", "planned_date" DESC);

-- CreateIndex
CREATE INDEX "shopping_lists_assignee_idx" ON "shopping_lists"("assigned_to_user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "shopping_lists_group_id_id_uq" ON "shopping_lists"("group_id", "id");

-- CreateIndex
CREATE INDEX "shopping_list_items_list_idx" ON "shopping_list_items"("list_id");

-- CreateIndex
CREATE INDEX "shopping_list_items_food_idx" ON "shopping_list_items"("food_id");

-- CreateIndex
CREATE INDEX "shopping_list_items_assignee_idx" ON "shopping_list_items"("assigned_to_user_id", "status");

-- CreateIndex
CREATE INDEX "recipe_ingredients_food_idx" ON "recipe_ingredients"("food_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_ingredients_recipe_food_uq" ON "recipe_ingredients"("recipe_id", "food_id");

-- CreateIndex
CREATE UNIQUE INDEX "meal_plans_group_date_period_uq" ON "meal_plans"("group_id", "planned_date", "meal_period");

-- CreateIndex
CREATE INDEX "meal_plan_items_meal_plan_idx" ON "meal_plan_items"("meal_plan_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "user_devices_fcm_token_key" ON "user_devices"("fcm_token");

-- CreateIndex
CREATE INDEX "user_devices_user_active_idx" ON "user_devices"("user_id");

-- CreateIndex
CREATE INDEX "notification_logs_user_time_idx" ON "notification_logs"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "system_logs_created_at_idx" ON "system_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "system_logs_actor_time_idx" ON "system_logs"("actor_user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "auth_refresh_tokens" ADD CONSTRAINT "auth_refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_groups" ADD CONSTRAINT "family_groups_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foods" ADD CONSTRAINT "foods_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foods" ADD CONSTRAINT "foods_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foods" ADD CONSTRAINT "foods_default_unit_id_fkey" FOREIGN KEY ("default_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foods" ADD CONSTRAINT "foods_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_images" ADD CONSTRAINT "food_images_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_nutrition" ADD CONSTRAINT "food_nutrition_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_dietary_tags" ADD CONSTRAINT "food_dietary_tags_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_dietary_tags" ADD CONSTRAINT "food_dietary_tags_dietary_tag_id_fkey" FOREIGN KEY ("dietary_tag_id") REFERENCES "dietary_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_allergens" ADD CONSTRAINT "food_allergens_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_allergens" ADD CONSTRAINT "food_allergens_allergen_id_fkey" FOREIGN KEY ("allergen_id") REFERENCES "allergens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_dietary_preferences" ADD CONSTRAINT "user_dietary_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_dietary_preferences" ADD CONSTRAINT "user_dietary_preferences_dietary_tag_id_fkey" FOREIGN KEY ("dietary_tag_id") REFERENCES "dietary_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_allergen_avoidances" ADD CONSTRAINT "user_allergen_avoidances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_allergen_avoidances" ADD CONSTRAINT "user_allergen_avoidances_allergen_id_fkey" FOREIGN KEY ("allergen_id") REFERENCES "allergens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_nutrition_goals" ADD CONSTRAINT "user_nutrition_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "packaged_products" ADD CONSTRAINT "packaged_products_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "packaged_products" ADD CONSTRAINT "packaged_products_package_unit_id_fkey" FOREIGN KEY ("package_unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_price_observations" ADD CONSTRAINT "food_price_observations_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_price_observations" ADD CONSTRAINT "food_price_observations_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "packaged_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_price_observations" ADD CONSTRAINT "food_price_observations_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fridge_items" ADD CONSTRAINT "fridge_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fridge_items" ADD CONSTRAINT "fridge_items_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fridge_items" ADD CONSTRAINT "fridge_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "packaged_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fridge_items" ADD CONSTRAINT "fridge_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fridge_items" ADD CONSTRAINT "fridge_items_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_fridge_item_id_fkey" FOREIGN KEY ("fridge_item_id") REFERENCES "fridge_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_events" ADD CONSTRAINT "inventory_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_group_id_created_by_user_id_fkey" FOREIGN KEY ("group_id", "created_by_user_id") REFERENCES "group_members"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_group_id_assigned_to_user_id_fkey" FOREIGN KEY ("group_id", "assigned_to_user_id") REFERENCES "group_members"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_group_id_list_id_fkey" FOREIGN KEY ("group_id", "list_id") REFERENCES "shopping_lists"("group_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "packaged_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_list_items" ADD CONSTRAINT "shopping_list_items_group_id_assigned_to_user_id_fkey" FOREIGN KEY ("group_id", "assigned_to_user_id") REFERENCES "group_members"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_dietary_tags" ADD CONSTRAINT "recipe_dietary_tags_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_dietary_tags" ADD CONSTRAINT "recipe_dietary_tags_dietary_tag_id_fkey" FOREIGN KEY ("dietary_tag_id") REFERENCES "dietary_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plans" ADD CONSTRAINT "meal_plans_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plans" ADD CONSTRAINT "meal_plans_group_id_created_by_user_id_fkey" FOREIGN KEY ("group_id", "created_by_user_id") REFERENCES "group_members"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plan_items" ADD CONSTRAINT "meal_plan_items_meal_plan_id_fkey" FOREIGN KEY ("meal_plan_id") REFERENCES "meal_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plan_items" ADD CONSTRAINT "meal_plan_items_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_plan_items" ADD CONSTRAINT "meal_plan_items_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "family_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_logs" ADD CONSTRAINT "system_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Custom PostgreSQL indexes and constraints not represented by Prisma Schema Language.
CREATE UNIQUE INDEX "users_email_lower_uq" ON "users" (LOWER("email"));
CREATE UNIQUE INDEX "users_username_lower_uq" ON "users" (LOWER("username")) WHERE "username" IS NOT NULL;

CREATE UNIQUE INDEX "group_members_one_leader_per_group_uq"
    ON "group_members" ("group_id")
    WHERE "role" = 'LEADER';

CREATE UNIQUE INDEX "categories_global_name_lower_uq"
    ON "categories" (LOWER("name"))
    WHERE "group_id" IS NULL;
CREATE UNIQUE INDEX "categories_group_name_lower_uq"
    ON "categories" ("group_id", LOWER("name"))
    WHERE "group_id" IS NOT NULL;

CREATE UNIQUE INDEX "units_name_lower_uq" ON "units" (LOWER("name"));
CREATE UNIQUE INDEX "units_abbreviation_lower_uq" ON "units" (LOWER("abbreviation"));

CREATE UNIQUE INDEX "foods_global_name_lower_uq"
    ON "foods" (LOWER("name"))
    WHERE "group_id" IS NULL;
CREATE UNIQUE INDEX "foods_group_name_lower_uq"
    ON "foods" ("group_id", LOWER("name"))
    WHERE "group_id" IS NOT NULL;

CREATE UNIQUE INDEX "food_images_one_primary_per_food_uq"
    ON "food_images" ("food_id")
    WHERE "is_primary";

ALTER TABLE "food_images"
    ADD CONSTRAINT "food_images_size_check"
    CHECK ("size_bytes" IS NULL OR "size_bytes" >= 0);

ALTER TABLE "food_nutrition"
    ADD CONSTRAINT "food_nutrition_basis_check"
    CHECK ("basis_quantity" > 0);
ALTER TABLE "food_nutrition"
    ADD CONSTRAINT "food_nutrition_values_check"
    CHECK (
        ("calories_kcal" IS NULL OR "calories_kcal" >= 0) AND
        ("protein_g" IS NULL OR "protein_g" >= 0) AND
        ("carbohydrates_g" IS NULL OR "carbohydrates_g" >= 0) AND
        ("fat_g" IS NULL OR "fat_g" >= 0) AND
        ("fiber_g" IS NULL OR "fiber_g" >= 0) AND
        ("sugar_g" IS NULL OR "sugar_g" >= 0) AND
        ("sodium_mg" IS NULL OR "sodium_mg" >= 0)
    );

ALTER TABLE "user_nutrition_goals"
    ADD CONSTRAINT "user_nutrition_goals_nonnegative_check"
    CHECK (
        ("daily_calorie_target_kcal" IS NULL OR "daily_calorie_target_kcal" >= 0) AND
        ("daily_protein_target_g" IS NULL OR "daily_protein_target_g" >= 0) AND
        ("daily_carbohydrate_target_g" IS NULL OR "daily_carbohydrate_target_g" >= 0) AND
        ("daily_fat_target_g" IS NULL OR "daily_fat_target_g" >= 0)
    );

ALTER TABLE "packaged_products"
    ADD CONSTRAINT "packaged_products_quantity_check"
    CHECK ("package_quantity" IS NULL OR "package_quantity" > 0);

ALTER TABLE "food_price_observations"
    ADD CONSTRAINT "food_price_observations_price_check"
    CHECK ("price" >= 0);
ALTER TABLE "food_price_observations"
    ADD CONSTRAINT "food_price_observations_currency_check"
    CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "fridge_items"
    ADD CONSTRAINT "fridge_items_quantity_check"
    CHECK ("quantity" >= 0);

ALTER TABLE "inventory_events"
    ADD CONSTRAINT "inventory_events_quantity_delta_check"
    CHECK (
        "quantity_delta" <> 0 AND
        ("event_type" = 'ADJUSTED' OR "quantity_delta" < 0)
    );

ALTER TABLE "shopping_lists"
    ADD CONSTRAINT "shopping_lists_budget_check"
    CHECK ("budget_amount" IS NULL OR "budget_amount" >= 0);
ALTER TABLE "shopping_lists"
    ADD CONSTRAINT "shopping_lists_currency_check"
    CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "shopping_list_items"
    ADD CONSTRAINT "shopping_list_items_quantity_check"
    CHECK (
        "quantity_planned" > 0 AND
        ("quantity_purchased" IS NULL OR "quantity_purchased" >= 0)
    );
ALTER TABLE "shopping_list_items"
    ADD CONSTRAINT "shopping_list_items_price_check"
    CHECK (
        ("estimated_unit_price" IS NULL OR "estimated_unit_price" >= 0) AND
        ("actual_unit_price" IS NULL OR "actual_unit_price" >= 0)
    );

ALTER TABLE "recipes"
    ADD CONSTRAINT "recipes_servings_check"
    CHECK ("servings" IS NULL OR "servings" > 0);

ALTER TABLE "recipe_ingredients"
    ADD CONSTRAINT "recipe_ingredients_quantity_check"
    CHECK ("quantity" > 0);

ALTER TABLE "meal_plan_items"
    ADD CONSTRAINT "meal_plan_items_food_or_recipe_check"
    CHECK (num_nonnulls("food_id", "recipe_id") = 1);
ALTER TABLE "meal_plan_items"
    ADD CONSTRAINT "meal_plan_items_servings_check"
    CHECK ("servings" IS NULL OR "servings" > 0);

-- Keep updated_at correct for writes made outside Prisma as well.
CREATE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW."updated_at" = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER "users_set_updated_at" BEFORE UPDATE ON "users"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "family_groups_set_updated_at" BEFORE UPDATE ON "family_groups"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "categories_set_updated_at" BEFORE UPDATE ON "categories"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "units_set_updated_at" BEFORE UPDATE ON "units"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "foods_set_updated_at" BEFORE UPDATE ON "foods"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "food_nutrition_set_updated_at" BEFORE UPDATE ON "food_nutrition"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "packaged_products_set_updated_at" BEFORE UPDATE ON "packaged_products"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "fridge_items_set_updated_at" BEFORE UPDATE ON "fridge_items"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "shopping_lists_set_updated_at" BEFORE UPDATE ON "shopping_lists"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "shopping_list_items_set_updated_at" BEFORE UPDATE ON "shopping_list_items"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "recipes_set_updated_at" BEFORE UPDATE ON "recipes"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "meal_plans_set_updated_at" BEFORE UPDATE ON "meal_plans"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "user_devices_set_updated_at" BEFORE UPDATE ON "user_devices"
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
