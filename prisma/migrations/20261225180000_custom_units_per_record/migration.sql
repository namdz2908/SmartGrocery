ALTER TABLE "foods"
    ALTER COLUMN "default_unit_id" DROP NOT NULL,
    ADD COLUMN "default_custom_unit" VARCHAR(40);

ALTER TABLE "foods"
    ADD CONSTRAINT "foods_default_unit_selection_check"
    CHECK (
        ("default_unit_id" IS NOT NULL AND "default_custom_unit" IS NULL) OR
        (
            "default_unit_id" IS NULL AND
            "default_custom_unit" IS NOT NULL AND
            btrim("default_custom_unit") <> ''
        )
    ) NOT VALID;

ALTER TABLE "fridge_items"
    ALTER COLUMN "unit_id" DROP NOT NULL,
    ADD COLUMN "custom_unit" VARCHAR(40);

ALTER TABLE "fridge_items"
    ADD CONSTRAINT "fridge_items_unit_selection_check"
    CHECK (
        ("unit_id" IS NOT NULL AND "custom_unit" IS NULL) OR
        (
            "unit_id" IS NULL AND
            "custom_unit" IS NOT NULL AND
            btrim("custom_unit") <> ''
        )
    ) NOT VALID;

ALTER TABLE "shopping_list_items"
    ALTER COLUMN "unit_id" DROP NOT NULL,
    ADD COLUMN "custom_unit" VARCHAR(40);

ALTER TABLE "shopping_list_items"
    ADD CONSTRAINT "shopping_list_items_unit_selection_check"
    CHECK (
        ("unit_id" IS NOT NULL AND "custom_unit" IS NULL) OR
        (
            "unit_id" IS NULL AND
            "custom_unit" IS NOT NULL AND
            btrim("custom_unit") <> ''
        )
    ) NOT VALID;

ALTER TABLE "recipe_ingredients"
    ALTER COLUMN "unit_id" DROP NOT NULL,
    ADD COLUMN "custom_unit" VARCHAR(40);

ALTER TABLE "recipe_ingredients"
    ADD CONSTRAINT "recipe_ingredients_unit_selection_check"
    CHECK (
        ("unit_id" IS NOT NULL AND "custom_unit" IS NULL) OR
        (
            "unit_id" IS NULL AND
            "custom_unit" IS NOT NULL AND
            btrim("custom_unit") <> ''
        )
    ) NOT VALID;

ALTER TABLE "meal_plan_items"
    ADD COLUMN "custom_unit" VARCHAR(40);

ALTER TABLE "meal_plan_items"
    DROP CONSTRAINT "meal_plan_items_payload_check",
    ADD CONSTRAINT "meal_plan_items_payload_check"
    CHECK (
        (
            "food_id" IS NOT NULL AND
            "recipe_id" IS NULL AND
            "quantity" IS NOT NULL AND
            "quantity" > 0 AND
            (
                ("unit_id" IS NOT NULL AND "custom_unit" IS NULL) OR
                (
                    "unit_id" IS NULL AND
                    "custom_unit" IS NOT NULL AND
                    btrim("custom_unit") <> ''
                )
            ) AND
            "servings" IS NULL
        ) OR
        (
            "food_id" IS NULL AND
            "recipe_id" IS NOT NULL AND
            "quantity" IS NULL AND
            "unit_id" IS NULL AND
            "custom_unit" IS NULL
        )
    ) NOT VALID;
