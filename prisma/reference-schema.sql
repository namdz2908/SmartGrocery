-- Reference PostgreSQL schema for the Di Cho Tien Loi backend.
-- Intended for an empty database. Once Prisma migrations are adopted,
-- keep prisma/schema.prisma and prisma/migrations as the source of truth.

BEGIN;

CREATE TYPE group_member_role AS ENUM ('LEADER', 'MEMBER');
CREATE TYPE shopping_list_status AS ENUM ('OPEN', 'COMPLETED', 'ARCHIVED');
CREATE TYPE shopping_item_status AS ENUM ('PENDING', 'PURCHASED', 'CANCELLED');
CREATE TYPE meal_type AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER');
CREATE TYPE meal_plan_status AS ENUM ('PLANNED', 'COMPLETED', 'CANCELLED');
CREATE TYPE inventory_event_type AS ENUM ('CONSUMED', 'DISCARDED', 'EXPIRED', 'ADJUSTED');
CREATE TYPE device_platform AS ENUM ('IOS', 'ANDROID');
CREATE TYPE notification_status AS ENUM ('PENDING', 'SENT', 'FAILED');

CREATE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(320) NOT NULL,
    username VARCHAR(30),
    password_hash TEXT NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    gender VARCHAR(16),
    preferred_language VARCHAR(8) NOT NULL DEFAULT 'vi',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    avatar_storage_path TEXT,
    email_verified_at TIMESTAMPTZ,
    is_system_admin BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT users_gender_check
        CHECK (gender IS NULL OR gender IN ('FEMALE', 'MALE', 'OTHER')),
    CONSTRAINT users_language_check
        CHECK (preferred_language IN ('vi', 'en'))
);

CREATE UNIQUE INDEX users_email_lower_uq ON users (LOWER(email));
CREATE UNIQUE INDEX users_username_lower_uq
    ON users (LOWER(username))
    WHERE username IS NOT NULL;

CREATE TABLE auth_refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    device_name VARCHAR(120),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX auth_refresh_tokens_user_expiry_idx
    ON auth_refresh_tokens (user_id, expires_at);

CREATE TABLE email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX email_verification_tokens_user_idx
    ON email_verification_tokens (user_id);

CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX password_reset_tokens_user_idx
    ON password_reset_tokens (user_id);

CREATE TABLE family_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE group_members (
    group_id UUID NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role group_member_role NOT NULL DEFAULT 'MEMBER',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (group_id, user_id)
);

CREATE UNIQUE INDEX group_members_one_leader_per_group_uq
    ON group_members (group_id)
    WHERE role = 'LEADER';

CREATE INDEX group_members_user_idx ON group_members (user_id);

CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID REFERENCES family_groups(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    description TEXT,
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX categories_global_name_lower_uq
    ON categories (LOWER(name))
    WHERE group_id IS NULL;
CREATE UNIQUE INDEX categories_group_name_lower_uq
    ON categories (group_id, LOWER(name))
    WHERE group_id IS NOT NULL;
CREATE INDEX categories_group_idx ON categories (group_id);

COMMENT ON TABLE categories IS
    'Shared categories have NULL group_id; custom categories belong to one family group. Backend validates that a food uses a global category or one owned by the same group.';

CREATE TABLE units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(40) NOT NULL,
    abbreviation VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX units_name_lower_uq ON units (LOWER(name));
CREATE UNIQUE INDEX units_abbreviation_lower_uq ON units (LOWER(abbreviation));

CREATE TABLE foods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID REFERENCES family_groups(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    default_unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    name VARCHAR(120) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX foods_global_name_lower_uq
    ON foods (LOWER(name))
    WHERE group_id IS NULL;

CREATE UNIQUE INDEX foods_group_name_lower_uq
    ON foods (group_id, LOWER(name))
    WHERE group_id IS NOT NULL;

CREATE INDEX foods_category_idx ON foods (category_id);
CREATE INDEX foods_group_idx ON foods (group_id);

COMMENT ON TABLE foods IS
    'Shared catalog foods have NULL group_id; custom foods belong to one family group. Backend validates category scope.';

CREATE TABLE food_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL UNIQUE,
    content_type VARCHAR(100),
    size_bytes BIGINT,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT food_images_size_check
        CHECK (size_bytes IS NULL OR size_bytes >= 0)
);

CREATE UNIQUE INDEX food_images_one_primary_per_food_uq
    ON food_images (food_id)
    WHERE is_primary;

CREATE INDEX food_images_food_idx ON food_images (food_id);

CREATE TABLE food_nutrition (
    food_id UUID PRIMARY KEY REFERENCES foods(id) ON DELETE CASCADE,
    basis_quantity NUMERIC(10, 3) NOT NULL DEFAULT 100,
    basis_unit VARCHAR(16) NOT NULL DEFAULT 'g',
    calories_kcal NUMERIC(10, 2),
    protein_g NUMERIC(10, 2),
    carbohydrates_g NUMERIC(10, 2),
    fat_g NUMERIC(10, 2),
    fiber_g NUMERIC(10, 2),
    sugar_g NUMERIC(10, 2),
    sodium_mg NUMERIC(10, 2),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT food_nutrition_basis_check CHECK (basis_quantity > 0),
    CONSTRAINT food_nutrition_values_check CHECK (
        (calories_kcal IS NULL OR calories_kcal >= 0) AND
        (protein_g IS NULL OR protein_g >= 0) AND
        (carbohydrates_g IS NULL OR carbohydrates_g >= 0) AND
        (fat_g IS NULL OR fat_g >= 0) AND
        (fiber_g IS NULL OR fiber_g >= 0) AND
        (sugar_g IS NULL OR sugar_g >= 0) AND
        (sodium_mg IS NULL OR sodium_mg >= 0)
    )
);

CREATE TABLE dietary_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) NOT NULL UNIQUE,
    display_name VARCHAR(80) NOT NULL
);

CREATE TABLE food_dietary_tags (
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
    dietary_tag_id UUID NOT NULL REFERENCES dietary_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (food_id, dietary_tag_id)
);

CREATE TABLE allergens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) NOT NULL UNIQUE,
    display_name VARCHAR(80) NOT NULL
);

CREATE TABLE food_allergens (
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
    allergen_id UUID NOT NULL REFERENCES allergens(id) ON DELETE CASCADE,
    PRIMARY KEY (food_id, allergen_id)
);

CREATE TABLE user_dietary_preferences (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dietary_tag_id UUID NOT NULL REFERENCES dietary_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, dietary_tag_id)
);

CREATE TABLE user_allergen_avoidances (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    allergen_id UUID NOT NULL REFERENCES allergens(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, allergen_id)
);

CREATE TABLE user_nutrition_goals (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    daily_calorie_target_kcal NUMERIC(10, 2),
    daily_protein_target_g NUMERIC(10, 2),
    daily_carbohydrate_target_g NUMERIC(10, 2),
    daily_fat_target_g NUMERIC(10, 2),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_nutrition_goals_nonnegative_check CHECK (
        (daily_calorie_target_kcal IS NULL OR daily_calorie_target_kcal >= 0) AND
        (daily_protein_target_g IS NULL OR daily_protein_target_g >= 0) AND
        (daily_carbohydrate_target_g IS NULL OR daily_carbohydrate_target_g >= 0) AND
        (daily_fat_target_g IS NULL OR daily_fat_target_g >= 0)
    )
);

CREATE TABLE packaged_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
    barcode VARCHAR(64) UNIQUE,
    brand VARCHAR(120),
    package_quantity NUMERIC(12, 3),
    package_unit_id UUID REFERENCES units(id) ON DELETE RESTRICT,
    image_storage_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT packaged_products_quantity_check
        CHECK (package_quantity IS NULL OR package_quantity > 0)
);

CREATE INDEX packaged_products_food_idx ON packaged_products (food_id);

CREATE TABLE food_price_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
    product_id UUID REFERENCES packaged_products(id) ON DELETE CASCADE,
    store_name VARCHAR(120),
    price NUMERIC(12, 2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'VND',
    observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source VARCHAR(80),
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT food_price_observations_price_check CHECK (price >= 0),
    CONSTRAINT food_price_observations_currency_check
        CHECK (currency ~ '^[A-Z]{3}$')
);

CREATE INDEX food_price_observations_food_time_idx
    ON food_price_observations (food_id, observed_at DESC);
CREATE INDEX food_price_observations_product_time_idx
    ON food_price_observations (product_id, observed_at DESC)
    WHERE product_id IS NOT NULL;

CREATE TABLE fridge_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
    product_id UUID REFERENCES packaged_products(id) ON DELETE SET NULL,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    quantity NUMERIC(12, 3) NOT NULL,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expiry_date DATE,
    storage_location VARCHAR(80),
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fridge_items_quantity_check CHECK (quantity >= 0)
);

CREATE INDEX fridge_items_group_expiry_idx
    ON fridge_items (group_id, expiry_date);
CREATE INDEX fridge_items_food_idx ON fridge_items (food_id);

CREATE TABLE inventory_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
    fridge_item_id UUID REFERENCES fridge_items(id) ON DELETE SET NULL,
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type inventory_event_type NOT NULL,
    quantity_delta NUMERIC(12, 3) NOT NULL,
    note TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT inventory_events_quantity_delta_check CHECK (
        quantity_delta <> 0 AND
        (event_type = 'ADJUSTED' OR quantity_delta < 0)
    )
);

CREATE INDEX inventory_events_group_time_idx
    ON inventory_events (group_id, occurred_at DESC);
CREATE INDEX inventory_events_food_time_idx
    ON inventory_events (food_id, occurred_at DESC);

CREATE TABLE shopping_lists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    assigned_to_user_id UUID,
    name VARCHAR(120) NOT NULL,
    note TEXT,
    planned_date DATE NOT NULL,
    budget_amount NUMERIC(12, 2),
    currency CHAR(3) NOT NULL DEFAULT 'VND',
    status shopping_list_status NOT NULL DEFAULT 'OPEN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT shopping_lists_budget_check
        CHECK (budget_amount IS NULL OR budget_amount >= 0),
    CONSTRAINT shopping_lists_currency_check
        CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT shopping_lists_group_id_id_uq UNIQUE (group_id, id),
    CONSTRAINT shopping_lists_creator_member_fk
        FOREIGN KEY (group_id, created_by_user_id)
        REFERENCES group_members(group_id, user_id) ON DELETE RESTRICT,
    CONSTRAINT shopping_lists_assignee_member_fk
        FOREIGN KEY (group_id, assigned_to_user_id)
        REFERENCES group_members(group_id, user_id)
        ON DELETE RESTRICT
);

CREATE INDEX shopping_lists_group_date_idx
    ON shopping_lists (group_id, planned_date DESC);
CREATE INDEX shopping_lists_assignee_idx
    ON shopping_lists (assigned_to_user_id, status);

COMMENT ON TABLE shopping_lists IS
    'Whole-list assignment is optional. Backend must enforce that only a group leader creates, edits, or assigns lists.';

CREATE TABLE shopping_list_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    list_id UUID NOT NULL,
    group_id UUID NOT NULL,
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
    product_id UUID REFERENCES packaged_products(id) ON DELETE SET NULL,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    assigned_to_user_id UUID,
    quantity_planned NUMERIC(12, 3) NOT NULL,
    quantity_purchased NUMERIC(12, 3),
    estimated_unit_price NUMERIC(12, 2),
    actual_unit_price NUMERIC(12, 2),
    status shopping_item_status NOT NULL DEFAULT 'PENDING',
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT shopping_list_items_quantity_check CHECK (
        quantity_planned > 0 AND
        (quantity_purchased IS NULL OR quantity_purchased >= 0)
    ),
    CONSTRAINT shopping_list_items_price_check CHECK (
        (estimated_unit_price IS NULL OR estimated_unit_price >= 0) AND
        (actual_unit_price IS NULL OR actual_unit_price >= 0)
    ),
    CONSTRAINT shopping_list_items_list_group_fk
        FOREIGN KEY (group_id, list_id)
        REFERENCES shopping_lists(group_id, id) ON DELETE CASCADE,
    CONSTRAINT shopping_list_items_assignee_member_fk
        FOREIGN KEY (group_id, assigned_to_user_id)
        REFERENCES group_members(group_id, user_id)
        ON DELETE RESTRICT
);

CREATE INDEX shopping_list_items_list_idx ON shopping_list_items (list_id);
CREATE INDEX shopping_list_items_food_idx ON shopping_list_items (food_id);
CREATE INDEX shopping_list_items_assignee_idx
    ON shopping_list_items (assigned_to_user_id, status);

COMMENT ON COLUMN shopping_list_items.assigned_to_user_id IS
    'Optional per-item override; NULL inherits the shopping list assignee, if any.';

CREATE TABLE recipes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID REFERENCES family_groups(id) ON DELETE CASCADE,
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    name VARCHAR(160) NOT NULL,
    description TEXT,
    instructions_html TEXT,
    servings NUMERIC(8, 2),
    image_storage_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT recipes_servings_check CHECK (servings IS NULL OR servings > 0)
);

CREATE INDEX recipes_group_name_idx ON recipes (group_id, LOWER(name));

CREATE TABLE recipe_ingredients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    food_id UUID NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    quantity NUMERIC(12, 3) NOT NULL,
    note VARCHAR(200),
    sort_order INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT recipe_ingredients_quantity_check CHECK (quantity > 0),
    CONSTRAINT recipe_ingredients_recipe_food_uq UNIQUE (recipe_id, food_id)
);

CREATE INDEX recipe_ingredients_food_idx ON recipe_ingredients (food_id);

CREATE TABLE recipe_dietary_tags (
    recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    dietary_tag_id UUID NOT NULL REFERENCES dietary_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (recipe_id, dietary_tag_id)
);

CREATE TABLE meal_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    planned_date DATE NOT NULL,
    meal_period meal_type NOT NULL,
    note TEXT,
    status meal_plan_status NOT NULL DEFAULT 'PLANNED',
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT meal_plans_creator_member_fk
        FOREIGN KEY (group_id, created_by_user_id)
        REFERENCES group_members(group_id, user_id) ON DELETE RESTRICT,
    CONSTRAINT meal_plans_group_date_period_uq
        UNIQUE (group_id, planned_date, meal_period)
);

CREATE INDEX meal_plans_group_date_period_idx
    ON meal_plans (group_id, planned_date, meal_period);

CREATE TABLE meal_plan_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meal_plan_id UUID NOT NULL REFERENCES meal_plans(id) ON DELETE CASCADE,
    food_id UUID REFERENCES foods(id) ON DELETE RESTRICT,
    recipe_id UUID REFERENCES recipes(id) ON DELETE RESTRICT,
    servings NUMERIC(8, 2),
    note TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT meal_plan_items_food_or_recipe_check
        CHECK (num_nonnulls(food_id, recipe_id) = 1),
    CONSTRAINT meal_plan_items_servings_check
        CHECK (servings IS NULL OR servings > 0)
);

CREATE INDEX meal_plan_items_meal_plan_idx
    ON meal_plan_items (meal_plan_id, sort_order);
CREATE INDEX meal_plan_items_food_idx
    ON meal_plan_items (food_id)
    WHERE food_id IS NOT NULL;
CREATE INDEX meal_plan_items_recipe_idx
    ON meal_plan_items (recipe_id)
    WHERE recipe_id IS NOT NULL;

COMMENT ON TABLE meal_plan_items IS
    'Each meal plan can contain multiple food or recipe entries; exactly one of food_id and recipe_id is set per entry.';

CREATE TABLE user_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform device_platform NOT NULL,
    fcm_token TEXT NOT NULL UNIQUE,
    device_name VARCHAR(120),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX user_devices_user_active_idx
    ON user_devices (user_id)
    WHERE revoked_at IS NULL;

CREATE TABLE notification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    group_id UUID REFERENCES family_groups(id) ON DELETE SET NULL,
    notification_type VARCHAR(60) NOT NULL,
    title VARCHAR(160) NOT NULL,
    body TEXT NOT NULL,
    status notification_status NOT NULL DEFAULT 'PENDING',
    provider_message_id TEXT,
    error_message TEXT,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX notification_logs_user_time_idx
    ON notification_logs (user_id, created_at DESC);

CREATE TABLE system_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(80),
    entity_id UUID,
    details JSONB,
    ip_address INET,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX system_logs_created_at_idx ON system_logs (created_at DESC);
CREATE INDEX system_logs_actor_time_idx
    ON system_logs (actor_user_id, created_at DESC);

CREATE TRIGGER users_set_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER family_groups_set_updated_at
    BEFORE UPDATE ON family_groups
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER categories_set_updated_at
    BEFORE UPDATE ON categories
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER units_set_updated_at
    BEFORE UPDATE ON units
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER foods_set_updated_at
    BEFORE UPDATE ON foods
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER food_nutrition_set_updated_at
    BEFORE UPDATE ON food_nutrition
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER packaged_products_set_updated_at
    BEFORE UPDATE ON packaged_products
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER fridge_items_set_updated_at
    BEFORE UPDATE ON fridge_items
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER shopping_lists_set_updated_at
    BEFORE UPDATE ON shopping_lists
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER shopping_list_items_set_updated_at
    BEFORE UPDATE ON shopping_list_items
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER recipes_set_updated_at
    BEFORE UPDATE ON recipes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER meal_plans_set_updated_at
    BEFORE UPDATE ON meal_plans
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER user_devices_set_updated_at
    BEFORE UPDATE ON user_devices
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
