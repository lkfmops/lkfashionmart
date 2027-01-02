import {
  Body,
  Controller,
  Header,
  Post,
  StandardSchemaValidationPipe,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import { ApiCookieAuth } from "@nestjs/swagger";
import { Session, type UserSession } from "@thallesp/nestjs-better-auth";
import {
  CatalogBulkBatchActionInputSchema,
  CatalogBulkCreateCommitInputSchema,
  CatalogBulkCreateInputSchema,
  type CatalogBulkBatchActionInput,
  type CatalogBulkCreateCommitInput,
  type CatalogBulkCreateInput,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { CatalogBulkService } from "./catalog-bulk.service.js";

@Controller("catalog/bulk-create")
@UsePipes(StandardSchemaValidationPipe)
@UseGuards(CookieMutationGuard)
export class CatalogBulkController {
  constructor(private readonly bulk: CatalogBulkService) {}

  @Post("preview")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  preview(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkCreateInputSchema })
    input: CatalogBulkCreateInput,
  ) {
    return this.bulk.preview(session.user, input);
  }

  @Post("commit")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  commit(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkCreateCommitInputSchema })
    input: CatalogBulkCreateCommitInput,
  ) {
    return this.bulk.commit(session.user, input);
  }

  @Post("publish")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  publish(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkBatchActionInputSchema })
    input: CatalogBulkBatchActionInput,
  ) {
    return this.bulk.publishBatch(session.user, input.batchId);
  }

  @Post("undo")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  undo(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkBatchActionInputSchema })
    input: CatalogBulkBatchActionInput,
  ) {
    return this.bulk.undoBatch(session.user, input.batchId);
  }
}
