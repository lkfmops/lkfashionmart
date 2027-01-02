import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  StandardSchemaValidationPipe,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import { Can } from "@nestjs/authorization";
import { ApiCookieAuth } from "@nestjs/swagger";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import {
  CodCollectionEventInputSchema,
  CodCollectionEventListQuerySchema,
  type CodCollectionEventInput,
  type CodCollectionEventListQuery,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { OrdersPolicy } from "../platform/authorization/orders.policy.js";
import { CodCollectionService } from "./cod-collection.service.js";

/**
 * Staff COD collection ledger: record and review money events
 * (delivered / collected / remitted / bank_received / discrepancy) for
 * reconciliation. Recording is idempotent on the client-supplied
 * idempotency key and never changes an Order.
 */
@Controller("orders/manage/cod-collection/events")
@ApiCookieAuth()
@Can(OrdersPolicy, "manage")
@UsePipes(StandardSchemaValidationPipe)
export class CodCollectionController {
  constructor(private readonly codCollection: CodCollectionService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  listEvents(
    @Query({ schema: CodCollectionEventListQuerySchema })
    query: CodCollectionEventListQuery,
  ) {
    return this.codCollection.listEvents(query);
  }

  @Get("reconciliation")
  @Header("Cache-Control", "no-store")
  reconciliation() {
    return this.codCollection.reconciliation();
  }

  @Post()
  @Header("Cache-Control", "no-store")
  @HttpCode(201)
  @UseGuards(CookieMutationGuard)
  recordEvent(
    @Session() session: UserSession,
    @Body({ schema: CodCollectionEventInputSchema })
    input: CodCollectionEventInput,
  ) {
    return this.codCollection.recordEvent(session.user.id, input);
  }
}
