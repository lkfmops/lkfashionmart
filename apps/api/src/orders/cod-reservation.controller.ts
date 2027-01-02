import {
  Body,
  Controller,
  Get,
  Header,
  Put,
  StandardSchemaValidationPipe,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import { Can } from "@nestjs/authorization";
import { ApiCookieAuth } from "@nestjs/swagger";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import {
  CodReservationPolicyInputSchema,
  type CodReservationPolicyInput,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { OrdersPolicy } from "../platform/authorization/orders.policy.js";
import { CodReservationService } from "./cod-reservation.service.js";

/**
 * Admin surface for COD reservation expiry (P0-7): the policy staff can
 * tune, and the exception list of orders about to expire or blocked from
 * expiring. Defaults are documented in the contracts package.
 */
@Controller("orders/manage/cod-reservation")
@ApiCookieAuth()
@Can(OrdersPolicy, "manage")
@UsePipes(StandardSchemaValidationPipe)
export class CodReservationController {
  constructor(private readonly reservations: CodReservationService) {}

  @Get("policy")
  @Header("Cache-Control", "no-store")
  getPolicy() {
    return this.reservations.getPolicy();
  }

  @Put("policy")
  @UseGuards(CookieMutationGuard)
  @Header("Cache-Control", "no-store")
  updatePolicy(
    @Session() session: UserSession,
    @Body({ schema: CodReservationPolicyInputSchema })
    input: CodReservationPolicyInput,
  ) {
    return this.reservations.updatePolicy(session.user.id, input);
  }

  @Get("exceptions")
  @Header("Cache-Control", "no-store")
  listExceptions() {
    return this.reservations.listExceptions();
  }
}
