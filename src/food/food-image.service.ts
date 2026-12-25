import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { FoodService } from './food.service';
import {
  CatalogAccessService,
  CatalogActor,
} from '../catalog/catalog-access.service';
import { catalogWrite } from '../catalog/catalog-errors';
@Injectable()
export class FoodImageService {
  private readonly logger = new Logger(FoodImageService.name);
  constructor(
    private readonly db: PrismaService,
    private readonly foods: FoodService,
    private readonly access: CatalogAccessService,
    private readonly config: ConfigService,
  ) {}
  private bucket() {
    const url = this.config.get<string>('SUPABASE_URL');
    const key = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    const bucket = this.config.get<string>('SUPABASE_FOOD_BUCKET');
    if (!url || !key || !bucket)
      throw new ServiceUnavailableException('Food storage is not configured');
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    }).storage.from(bucket);
  }
  validate(file: Express.Multer.File) {
    if (!file?.buffer?.length || file.buffer.length > 5 * 1024 * 1024)
      throw new BadRequestException('Image must be between 1 byte and 5 MiB');
    const b = file.buffer;
    const type = b
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? 'image/png'
      : b[0] === 255 && b[1] === 216 && b[2] === 255
        ? 'image/jpeg'
        : b.toString('ascii', 0, 4) === 'RIFF' &&
            b.toString('ascii', 8, 12) === 'WEBP'
          ? 'image/webp'
          : null;
    if (!type || file.mimetype !== type)
      throw new BadRequestException(
        'Only JPEG, PNG and WebP with matching file signatures are allowed',
      );
    return type;
  }
  async upload(actor: CatalogActor, foodId: string, file: Express.Multer.File) {
    const row = await this.foods.get(actor, foodId);
    await this.access.write(actor, row.groupId);
    const type = this.validate(file);
    const bucket = this.bucket();
    const path = `${foodId}/${randomUUID()}.${type.split('/')[1]}`;
    const { error } = await bucket.upload(path, file.buffer, {
      contentType: type,
      upsert: false,
    });
    if (error) throw new ServiceUnavailableException('Image upload failed');
    try {
      // Uploads start non-primary; explicit primary endpoint serializes competing changes.
      return await catalogWrite(() =>
        this.db.foodImage.create({
          data: {
            foodId,
            storagePath: path,
            contentType: type,
            sizeBytes: BigInt(file.buffer.length),
          },
          select: {
            id: true,
            storagePath: true,
            contentType: true,
            isPrimary: true,
          },
        }),
      );
    } catch (error) {
      const cleanup = await bucket.remove([path]);
      if (cleanup.error)
        this.logger.error(`Orphan image requires cleanup: ${path}`);
      throw error;
    }
  }
  async list(actor: CatalogActor, foodId: string) {
    await this.foods.get(actor, foodId);
    const rows = await this.db.foodImage.findMany({
      where: { foodId },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        storagePath: true,
        contentType: true,
        isPrimary: true,
      },
    });
    if (!rows.length) return [];
    const bucket = this.bucket();
    return Promise.all(
      rows.map(async (row) => {
        const { data, error } = await bucket.createSignedUrl(
          row.storagePath,
          300,
        );
        if (error)
          throw new ServiceUnavailableException('Cannot sign image URL');
        return { ...row, url: data.signedUrl, expiresIn: 300 };
      }),
    );
  }
  async primary(actor: CatalogActor, foodId: string, imageId: string) {
    const food = await this.foods.get(actor, foodId);
    await this.access.write(actor, food.groupId);
    return catalogWrite(() =>
      this.db.$transaction(async (tx) => {
        // Lock parent to serialize primary-image selection for this food across instances.
        await tx.$queryRaw`SELECT id FROM foods WHERE id = ${foodId}::uuid FOR UPDATE`;
        const image = await tx.foodImage.findFirst({
          where: { id: imageId, foodId },
        });
        if (!image) throw new NotFoundException('Image not found');
        await tx.foodImage.updateMany({
          where: { foodId, isPrimary: true },
          data: { isPrimary: false },
        });
        return tx.foodImage.update({
          where: { id: imageId },
          data: { isPrimary: true },
          select: { id: true, storagePath: true, isPrimary: true },
        });
      }),
    );
  }
  async remove(actor: CatalogActor, foodId: string, imageId: string) {
    const food = await this.foods.get(actor, foodId);
    await this.access.write(actor, food.groupId);
    const row = await this.db.foodImage.findFirst({
      where: { id: imageId, foodId },
    });
    if (!row) throw new NotFoundException('Image not found');
    // Storage removal is idempotent. If DB deletion fails, retry the same endpoint.
    const { error } = await this.bucket().remove([row.storagePath]);
    if (error)
      throw new ServiceUnavailableException(
        'Image deletion failed; retry later',
      );
    await catalogWrite(() =>
      this.db.foodImage.deleteMany({ where: { id: imageId, foodId } }),
    );
    return { id: imageId, deleted: true };
  }
}
