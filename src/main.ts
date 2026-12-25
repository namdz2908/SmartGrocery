import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { CatalogModule } from './catalog/catalog.module';
import { ValidationPipe } from '@nestjs/common/pipes/validation.pipe';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('it4788');
  const origins = process.env.CORS_ORIGINS?.split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (origins?.length) app.enableCors({ origin: origins });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Loại bỏ các thuộc tính không có trong DTO
      forbidNonWhitelisted: true, // Ném lỗi nếu có thuộc tính không có trong DTO
      transform: true,
    }),
  ); // Kích hoạt ValidationPipe toàn cục để tự động validate các DTO
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Smart Grocery Catalog API')
      .setVersion('1.0')
      .addBearerAuth()
      .build(),
    { include: [CatalogModule] },
  );
  SwaggerModule.setup('it4788/docs', app, document);
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
void bootstrap();
