import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminOrderQueryDto } from './dto/admin-order-query.dto';
import { CreateManualOrderDto } from './dto/create-manual-order.dto';
import { DeleteOrdersByCustomerDto } from './dto/delete-orders-by-customer.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('manual')
  @ApiOperation({ summary: 'Create a manual offline order' })
  @ApiBody({ type: CreateManualOrderDto })
  @ApiCreatedResponse({ description: 'Created order without private hashes' })
  createManualOrder(@Body() dto: CreateManualOrderDto) {
    return this.ordersService.createManualOrder(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List existing orders for the admin dashboard' })
  @ApiOkResponse({ description: 'Paginated existing orders' })
  findAll(@Query() query: AdminOrderQueryDto) {
    return this.ordersService.findAll(query);
  }

  @Get('count')
  @ApiOperation({ summary: 'Get the total number of orders' })
  @ApiOkResponse({
    description: 'Total order count',
    schema: { example: { count: 150 } },
  })
  count() {
    return this.ordersService.count();
  }

  @Get(':orderNumber')
  @ApiOperation({ summary: 'Get an existing order by order number' })
  @ApiOkResponse({ description: 'Complete existing order' })
  @ApiNotFoundResponse({ description: 'Order not found' })
  findOne(@Param('orderNumber') orderNumber: string) {
    return this.ordersService.findOne(orderNumber);
  }

  @Patch(':orderNumber/status')
  @ApiOperation({ summary: 'Update an order or payment status' })
  @ApiParam({ name: 'orderNumber', example: 'ORD-20260924-2BBD787DE283' })
  @ApiOkResponse({ description: 'Order status updated' })
  @ApiNotFoundResponse({ description: 'Order not found' })
  updateStatus(
    @Param('orderNumber') orderNumber: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(orderNumber, dto);
  }

  @Delete('by-customer')
  @ApiOperation({ summary: 'Delete orders matching an exact customer name' })
  @ApiOkResponse({
    description: 'Number of matching orders deleted',
    schema: { example: { deletedCount: 5 } },
  })
  removeByCustomer(@Body() dto: DeleteOrdersByCustomerDto) {
    return this.ordersService.removeByCustomer(dto.customerName);
  }

  @Delete(':orderNumber')
  @ApiOperation({ summary: 'Delete one order by order number' })
  @ApiParam({ name: 'orderNumber', example: 'ORD-20260924-2BBD787DE283' })
  @ApiOkResponse({
    description: 'Order deleted',
    schema: {
      example: { deleted: true, orderNumber: 'ORD-20260924-2BBD787DE283' },
    },
  })
  @ApiNotFoundResponse({ description: 'Order not found' })
  remove(@Param('orderNumber') orderNumber: string) {
    return this.ordersService.remove(orderNumber);
  }
}
