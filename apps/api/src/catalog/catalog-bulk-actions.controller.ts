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
  CatalogBulkActionCommitInputSchema,
  CatalogBulkActionInputSchema,
  CatalogBulkActionUndoInputSchema,
  CatalogBulkSelectionInputSchema,
  type CatalogBulkActionCommitInput,
  type CatalogBulkActionInput,
  type CatalogBulkActionUndoInput,
  type CatalogBulkSelectionInput,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { CatalogBulkActionsService } from "./catalog-bulk-actions.service.js";

@Controller("catalog/bulk-actions")
@UsePipes(StandardSchemaValidationPipe)
@UseGuards(CookieMutationGuard)
export class CatalogBulkActionsController {
  constructor(private readonly bulkActions: CatalogBulkActionsService) {}

  @Post("selection")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  selection(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkSelectionInputSchema })
    input: CatalogBulkSelectionInput,
  ) {
    return this.bulkActions.selection(session.user, input);
  }

  @Post("preview")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  preview(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkActionInputSchema })
    input: CatalogBulkActionInput,
  ) {
    return this.bulkActions.preview(session.user, input);
  }

  @Post("commit")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  commit(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkActionCommitInputSchema })
    input: CatalogBulkActionCommitInput,
  ) {
    return this.bulkActions.commit(session.user, input);
  }

  @Post("undo")
  @ApiCookieAuth()
  @Header("Cache-Control", "no-store")
  undo(
    @Session() session: UserSession,
    @Body({ schema: CatalogBulkActionUndoInputSchema })
    input: CatalogBulkActionUndoInput,
  ) {
    return this.bulkActions.undo(session.user, input.batchId);
  }
}
