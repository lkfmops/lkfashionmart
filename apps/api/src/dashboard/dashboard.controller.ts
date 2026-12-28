import {
  Controller,
  Get,
  Header,
  Query,
  StandardSchemaValidationPipe,
  UsePipes,
} from "@nestjs/common";
import { Can } from "@nestjs/authorization";
import { ApiCookieAuth } from "@nestjs/swagger";
import {
  DashboardExceptionsQuerySchema,
  DashboardOverviewQuerySchema,
  type DashboardExceptionsQuery,
  type DashboardOverviewQuery,
} from "@lkfashionmart/contracts";
import { OrdersPolicy } from "../platform/authorization/orders.policy.js";
import { DashboardService } from "./dashboard.service.js";

@Controller("dashboard")
@UsePipes(StandardSchemaValidationPipe)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get("overview")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  @Can(OrdersPolicy, "manage")
  getOverview(
    @Query({ schema: DashboardOverviewQuerySchema })
    query: DashboardOverviewQuery,
  ) {
    return this.dashboard.getOverview(query.range);
  }

  @Get("exceptions")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  @Can(OrdersPolicy, "manage")
  getExceptions(
    @Query({ schema: DashboardExceptionsQuerySchema })
    query: DashboardExceptionsQuery,
  ) {
    return this.dashboard.getExceptions(query.limit);
  }
}
