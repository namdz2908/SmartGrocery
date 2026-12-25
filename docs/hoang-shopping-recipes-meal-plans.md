# Shopping, recipes and meal plans

This document covers the backend modules assigned to Hoang. All paths are below the existing global prefix `/it4788` and require `Authorization: Bearer <access-token>`.

## Run and verify

```bash
npm install
npx prisma generate
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

The added migration is `prisma/migrations/20261209150000_add_meal_plan_item_quantity`. Do not deploy it to a shared or production database from a feature branch. It adds quantity/unit data for direct-food meal items and does not rewrite an older migration.

## Authentication and group context

Controllers use Nam's `JwtAuthGuard` and take identity only from the verified JWT at `request.user.id`. They never accept a body, query or arbitrary header value as authenticated identity.

The current group module enforces one group per user in its service logic. These controllers therefore resolve that single membership server-side and pass an explicit `{ userId, groupId }` context to business services. Missing membership is rejected; an inconsistent account with multiple memberships is rejected instead of choosing a group silently. Business services still verify membership and scope every owned record by `groupId`.

Role rules (`LEADER` versus `MEMBER`) are intentionally deferred. All authenticated members of the owning group currently have the same rights in these modules.

## Shopping lists

Endpoints:

- `POST /shopping-lists`
- `GET /shopping-lists?page=1&pageSize=20&status=OPEN&from=2026-12-01&to=2026-12-31`
- `GET|PATCH|DELETE /shopping-lists/:id`
- `PATCH /shopping-lists/:id/assignee`
- `PATCH /shopping-lists/:id/status`
- `POST /shopping-lists/:id/items`
- `PATCH|DELETE /shopping-lists/:id/items/:itemId`

Example create request:

```json
{
  "name": "Weekend market",
  "plannedDate": "2026-12-12",
  "budgetAmount": "500000",
  "currency": "VND",
  "assignedToUserId": "member-uuid",
  "items": [
    {
      "foodId": "food-uuid",
      "customUnit": "bó",
      "quantityPlanned": "2.500",
      "estimatedUnitPrice": "30000"
    }
  ]
}
```

Assignment is list-level. Existing and newly added items inherit the list assignee; item DTOs do not expose separate assignment. The assignee must be a member of the same group. An assignment creates a `PENDING` `NotificationLog` with type `SHOPPING_LIST_ASSIGNED`; Minh's notification worker can later deliver that log through FCM.

Lists are mutable only in `OPEN`. Allowed transitions are `OPEN -> COMPLETED`, `OPEN -> ARCHIVED`, and `COMPLETED -> ARCHIVED`; `ARCHIVED` is terminal. Completion requires every item to be `PURCHASED` or `CANCELLED`. A purchased item requires a positive `quantityPurchased`; changing it to pending/cancelled clears actual quantity and price. Identical `(foodId, productId, unitId/customUnit)` entries are rejected. Each line uses exactly one catalog `unitId` or custom `customUnit`; custom labels remain on that line and are never added to the shared unit catalog.

Status and item mutations guard against concurrent completion with serializable transactions or expected-version predicates. Repeating a transition to the current state is idempotent. Item creation itself has no client request-id because the current schema has no idempotency-key table.

Shopping completion does not create fridge entries automatically. A later explicit “receive purchases” workflow should let the user confirm expiry/storage and then coordinate with Minh's fridge module.

## Recipes

Endpoints:

- `POST /recipes`
- `GET /recipes?scope=GROUP|COMMON&search=soup&page=1&pageSize=20`
- `GET|PATCH|DELETE /recipes/:id`

Example:

```json
{
  "scope": "GROUP",
  "name": "Vegetable soup",
  "servings": "4",
  "instructionsHtml": "<ol><li>Cook gently</li></ol>",
  "ingredients": [
    {
      "foodId": "food-uuid",
      "unitId": "gram-unit-uuid",
      "quantity": "500",
      "sortOrder": 0
    }
  ]
}
```

`groupId = null` represents a common recipe. A persisted system administrator may manage common recipes; group members may manage only their group's recipes. Scope is immutable. Recipe updates replace ingredients in the same transaction. A food appears at most once per recipe, matching the schema unique constraint.

## Meal plans

Endpoints:

- `POST /meal-plans`
- `GET /meal-plans?from=2026-12-01&to=2026-12-31&page=1&pageSize=20`
- `GET|PATCH /meal-plans/:id`
- `PATCH /meal-plans/:id/status`

Each item contains exactly one payload:

- Recipe: `recipeId`, with optional positive `servings`.
- Direct food: `foodId`, positive `quantity`, and exactly one of `unitId` or
  `customUnit`; it cannot contain `servings`.

```json
{
  "plannedDate": "2026-12-12",
  "mealPeriod": "DINNER",
  "items": [
    { "recipeId": "recipe-uuid", "servings": "4", "sortOrder": 0 },
    {
      "foodId": "fruit-uuid",
      "quantity": "4",
      "unitId": "piece-unit-uuid",
      "sortOrder": 1
    }
  ]
}
```

There is one plan per group/date/meal period. Only `PLANNED` plans may be edited, cancelled or completed; terminal states cannot be reopened.

Completing a plan consumes inventory in one serializable transaction. Recipe ingredients are scaled by `item.servings / recipe.servings`; omitted servings means one recipe batch. Direct foods use their explicit quantity. Inventory must match exact `(foodId, unitId/customUnit)`, expired lots are ignored, earliest expiry is consumed first, and every deduction writes a negative `CONSUMED` `InventoryEvent`. If any demand is short, the entire transaction rolls back and the plan remains `PLANNED`. Repeated completion is idempotent.

This transaction currently lives in the meal-plan module but writes the existing fridge and inventory-event models. Minh should review the event note/type contract before the modules are finalized.

## Shopping-suggestion preview

`POST /shopping-suggestions/preview`

```json
{ "from": "2026-12-10", "to": "2026-12-17" }
```

Only planned meals in the range are included. Recipe ingredients and direct foods are aggregated, then available stock is allocated by meal date. A stock lot is usable for a meal only if its quantity is positive and `expiryDate` is null or on/after that meal date.

The response contains `required`, `availableUsed`, and `missing` per exact `(foodId, unitId/customUnit)`. No box/piece/bunch-to-weight conversion is inferred. The endpoint is preview-only; the client must ask for confirmation before creating or adding to a shopping list.

## Meal-suggestion preview

`POST /meal-suggestions/preview`

```json
{ "servings": "4", "maxResults": 10 }
```

The service considers common recipes and recipes owned by the current group. It ignores expired/empty fridge lots, matches exact units, scales quantities when the recipe has base servings, and returns ingredient coverage plus `canCookNow`. Results prioritize recipes that can be cooked, then higher coverage, then use of lots expiring within three days. It never changes inventory.

Diet/allergen filtering and advanced budget optimization remain optional follow-up work. Unit conversion must wait for conversion data from Tinh; it must not be guessed in these services.

## Remaining integrations

- Nam: decide role permissions and, if the one-group policy changes, add an explicit trusted group-selection mechanism.
- Minh: deliver pending assignment notifications through FCM; confirm the inventory event contract; implement purchase receiving into fridge with expiry/storage input.
- Tinh: define compatible-unit conversion data if suggestions should compare grams/kilograms or packages/base units.
- Team: add a durable request-id/idempotency store if mobile clients need safe automatic retry for create-item/create-list calls.
