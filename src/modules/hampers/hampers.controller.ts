import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateHamperDto } from './dto/create-hamper.dto';
import { HamperQueryDto } from './dto/hamper-query.dto';
import { UpdateHamperDto } from './dto/update-hamper.dto';
import { HamperDetailDto } from './dto/responses/hamper-detail.dto';
import { HamperSummaryDto } from './dto/responses/hamper-summary.dto';
import { hamperResponse } from './hamper-response';
import { HampersService } from './hampers.service';
import { toHamperDetailDto, toHamperSummaryDto } from './mappers/hamper.mapper';
import { HamperExceptionFilter } from './validation/hamper-exception.filter';

const errorExample = (code: string, message: string) => ({
  success: false,
  timestamp: '2026-09-27T12:00:00.000Z',
  error: { code, message },
});

const detailResponseSchema = {
  type: 'object' as const,
  properties: {
    success: { type: 'boolean' as const, example: true },
    timestamp: { type: 'string' as const, format: 'date-time' },
    data: { $ref: getSchemaPath(HamperDetailDto) },
  },
};

@ApiTags('hampers')
@ApiBearerAuth()
@ApiExtraModels(HamperSummaryDto, HamperDetailDto)
@ApiBadRequestResponse({
  description: 'Validation failed',
  schema: { example: errorExample('VALIDATION_ERROR', 'Validation failed') },
})
@ApiUnauthorizedResponse({
  description: 'Missing, invalid, or expired bearer token',
  schema: { example: errorExample('UNAUTHORIZED', 'Unauthorized') },
})
@ApiInternalServerErrorResponse({
  description: 'Unhandled server error',
  schema: {
    example: errorExample('INTERNAL_SERVER_ERROR', 'Internal server error'),
  },
})
@UseGuards(JwtAuthGuard)
@UseFilters(HamperExceptionFilter)
@Controller('admin/hampers')
export class HampersController {
  constructor(private readonly hampersService: HampersService) {}

  @Post()
  @ApiOperation({ summary: 'Create a hamper for the admin dashboard' })
  @ApiBody({ type: CreateHamperDto })
  @ApiCreatedResponse({
    description: 'Created hamper in the standard success envelope',
    schema: detailResponseSchema,
  })
  @ApiConflictResponse({
    description: 'Slug or hamperId conflict',
    schema: {
      example: errorExample('HAMPER_CONFLICT', 'Hamper slug already exists'),
    },
  })
  async create(@Body() dto: CreateHamperDto) {
    const hamper = await this.hampersService.create(dto);
    const detail = await this.hampersService.findOne(String(hamper._id));
    return hamperResponse(toHamperDetailDto(detail));
  }

  @Get()
  @ApiOperation({
    summary: 'List and filter hampers for admin',
    description:
      'Search checks name, slug, and hamperId. Filters, pagination, and sorting can be combined.',
  })
  @ApiOkResponse({
    description: 'Paginated hamper list',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        timestamp: { type: 'string', format: 'date-time' },
        data: {
          type: 'object',
          properties: {
            hampers: {
              type: 'array',
              items: { $ref: getSchemaPath(HamperSummaryDto) },
            },
            pagination: {
              type: 'object',
              properties: {
                page: { type: 'number', example: 1 },
                limit: { type: 'number', example: 20 },
                total: { type: 'number', example: 100 },
                totalPages: { type: 'number', example: 5 },
              },
            },
          },
        },
      },
    },
  })
  async findAll(@Query() query: HamperQueryDto) {
    const result = await this.hampersService.findAll(query);
    return hamperResponse({
      ...result,
      hampers: result.hampers.map(toHamperSummaryDto),
    });
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get one hamper by ObjectId',
    description:
      'Populates each included product with lightweight dashboard fields.',
  })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({
    description: 'Hamper found with populated products',
    schema: detailResponseSchema,
  })
  @ApiNotFoundResponse({
    description: 'Hamper not found',
    schema: { example: errorExample('HAMPER_NOT_FOUND', 'Hamper not found') },
  })
  async findOne(@Param('id') id: string) {
    return hamperResponse(
      toHamperDetailDto(await this.hampersService.findOne(id)),
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Partially update a hamper' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiBody({ type: UpdateHamperDto })
  @ApiOkResponse({
    description: 'Hamper updated',
    schema: detailResponseSchema,
  })
  @ApiNotFoundResponse({
    description: 'Hamper not found',
    schema: { example: errorExample('HAMPER_NOT_FOUND', 'Hamper not found') },
  })
  @ApiConflictResponse({
    description: 'Slug or hamperId conflict',
    schema: {
      example: errorExample('HAMPER_CONFLICT', 'Hamper slug already exists'),
    },
  })
  async update(@Param('id') id: string, @Body() dto: UpdateHamperDto) {
    const hamper = await this.hampersService.update(id, dto);
    const detail = await this.hampersService.findOne(String(hamper._id));
    return hamperResponse(toHamperDetailDto(detail));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a hamper' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Deleted hamper' })
  @ApiNotFoundResponse({
    description: 'Hamper not found',
    schema: { example: errorExample('HAMPER_NOT_FOUND', 'Hamper not found') },
  })
  async remove(@Param('id') id: string) {
    return hamperResponse(await this.hampersService.remove(id));
  }
}
