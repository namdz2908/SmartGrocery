import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Actor, CatalogAuthGuard } from '../catalog/catalog-auth.guard';
import type { CatalogActor } from '../catalog/catalog-access.service';
import { FoodImageService } from './food-image.service';
@ApiTags('Food images')
@ApiBearerAuth()
@Controller('foods/:foodId/images')
@UseGuards(CatalogAuthGuard)
export class FoodImageController {
  constructor(private readonly images: FoodImageService) {}
  @Get() list(
    @Actor() a: CatalogActor,
    @Param('foodId', ParseUUIDPipe) id: string,
  ) {
    return this.images.list(a, id);
  }
  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: { image: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
    }),
  )
  upload(
    @Actor() a: CatalogActor,
    @Param('foodId', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.images.upload(a, id, file);
  }
  @Patch(':imageId/primary') primary(
    @Actor() a: CatalogActor,
    @Param('foodId', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) image: string,
  ) {
    return this.images.primary(a, id, image);
  }
  @Delete(':imageId') remove(
    @Actor() a: CatalogActor,
    @Param('foodId', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) image: string,
  ) {
    return this.images.remove(a, id, image);
  }
}
