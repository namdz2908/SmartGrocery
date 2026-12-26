// Run after npm run build to check production Swagger metadata.
const assert = require('node:assert/strict');
const { Test } = require('@nestjs/testing');
const { ConfigModule } = require('@nestjs/config');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { CatalogModule } = require('../dist/src/catalog/catalog.module');
const { PrismaService } = require('../dist/src/database/prisma.service');
// Resolve the full application's imports too (including the existing Auth module).
require('../dist/src/app.module');
async function check() {
  const module = await Test.createTestingModule({
    imports: [ConfigModule.forRoot({ ignoreEnvFile: true }), CatalogModule],
  })
    .overrideProvider(PrismaService)
    .useValue({})
    .compile();
  const app = module.createNestApplication();
  try {
    app.setGlobalPrefix('it4788');
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
      { include: [CatalogModule] },
    );
    for (const path of [
      '/it4788/categories',
      '/it4788/units',
      '/it4788/foods',
      '/it4788/admin/category',
      '/it4788/admin/unit',
      '/it4788/food',
      '/it4788/foods/{foodId}/images',
    ])
      assert.ok(document.paths[path], path);
    assert.ok(
      document.components.schemas.CreateFoodDto.required.includes('categoryId'),
    );
    assert.ok(
      document.components.schemas.CreateFoodDto.properties.defaultUnitId,
    );
    assert.ok(
      document.components.schemas.CreateFoodDto.properties.defaultCustomUnit,
    );
    assert.ok(
      !document.components.schemas.CreateFoodDto.required.includes(
        'defaultUnitId',
      ),
    );
    assert.ok(
      document.components.schemas.CreateUnitDto.properties.abbreviation,
    );
    assert.ok(
      document.paths['/it4788/foods'].post.security.some((s) => s.bearer),
    );
    console.log(
      `OpenAPI verified: ${Object.keys(document.paths).length} paths, request schemas and bearer security.`,
    );
  } finally {
    await app.close();
  }
}
check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
