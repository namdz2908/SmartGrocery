-- Direct-food meal plan items need an explicit quantity and unit so they can
-- participate in shopping suggestions and inventory consumption.
ALTER TABLE "meal_plan_items"
    ADD COLUMN "quantity" DECIMAL(12,3),
    ADD COLUMN "unit_id" UUID;

ALTER TABLE "meal_plan_items"
    ADD CONSTRAINT "meal_plan_items_unit_id_fkey"
    FOREIGN KEY ("unit_id") REFERENCES "units"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "meal_plan_items"
    ADD CONSTRAINT "meal_plan_items_payload_check"
    CHECK (
        (
            "food_id" IS NOT NULL AND
            "recipe_id" IS NULL AND
            "quantity" IS NOT NULL AND
            "quantity" > 0 AND
            "unit_id" IS NOT NULL AND
            "servings" IS NULL
        ) OR
        (
            "food_id" IS NULL AND
            "recipe_id" IS NOT NULL AND
            "quantity" IS NULL AND
            "unit_id" IS NULL
        )
    ) NOT VALID;

CREATE INDEX "meal_plan_items_food_unit_idx"
    ON "meal_plan_items"("food_id", "unit_id");
