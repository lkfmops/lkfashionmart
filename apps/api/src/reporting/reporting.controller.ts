import {
  Controller,
  Get,
  Header,
  Query,
  StandardSchemaValidationPipe,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import { ApiBearerAuth } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import {
  ReportingDailySummaryQuerySchema,
  ReportingOrdersQuerySchema,
  type ReportingDailySummaryQuery,
  type ReportingOrdersQuery,
} from "@lkfashionmart/contracts";
import { ReportingService } from "./reporting.service.js";
import { ReportingTokenGuard } from "./reporting-token.guard.js";

@Controller("reporting")
@UsePipes(StandardSchemaValidationPipe)
@UseGuards(ReportingTokenGuard)
@ApiBearerAuth()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
export class ReportingController {
  constructor(private readonly reporting: ReportingService) {}

  @Get("daily-summary")
  @Header("Cache-Control", "no-store")
  getDailySummary(
    @Query({ schema: ReportingDailySummaryQuerySchema })
    query: ReportingDailySummaryQuery,
  ) {
    return this.reporting.getDailySummary(query);
  }

  @Get("orders")
  @Header("Cache-Control", "no-store")
  listOrders(
    @Query({ schema: ReportingOrdersQuerySchema })
    query: ReportingOrdersQuery,
  ) {
    return this.reporting.listOrders(query);
  }

  @Get("products")
  @Header("Cache-Control", "no-store")
  listProducts() {
    return this.reporting.listProducts();
  }
}
