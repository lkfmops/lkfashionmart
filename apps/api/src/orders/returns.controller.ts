import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  StandardSchemaValidationPipe,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import { Can } from "@nestjs/authorization";
import { ApiCookieAuth } from "@nestjs/swagger";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import {
  OrderReturnInspectionInputSchema,
  OrderReturnInputSchema,
  type OrderReturnInspectionInput,
  type OrderReturnInput,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { OrdersPolicy } from "../platform/authorization/orders.policy.js";
import { ReturnsService } from "./returns.service.js";

/** Staff returns: record receipt, then inspection outcome (P2-9). */
@Controller("orders/manage/:orderId/returns")
@ApiCookieAuth()
@Can(OrdersPolicy, "manage")
@UsePipes(StandardSchemaValidationPipe)
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Param("orderId", ParseUUIDPipe) orderId: string) {
    return this.returns.listReturns(orderId);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  @HttpCode(201)
  @UseGuards(CookieMutationGuard)
  record(
    @Param("orderId", ParseUUIDPipe) orderId: string,
    @Session() session: UserSession,
    @Body({ schema: OrderReturnInputSchema }) input: OrderReturnInput,
  ) {
    return this.returns.recordReturn(orderId, session.user.id, input);
  }

  @Post(":returnId/inspect")
  @Header("Cache-Control", "no-store")
  @UseGuards(CookieMutationGuard)
  inspect(
    @Param("orderId", ParseUUIDPipe) orderId: string,
    @Param("returnId", ParseUUIDPipe) returnId: string,
    @Session() session: UserSession,
    @Body({ schema: OrderReturnInspectionInputSchema })
    input: OrderReturnInspectionInput,
  ) {
    return this.returns.inspectReturn(
      orderId,
      returnId,
      session.user.id,
      input,
    );
  }
}
