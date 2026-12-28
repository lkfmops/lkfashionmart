import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  StandardSchemaValidationPipe,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import { Can } from "@nestjs/authorization";
import { ApiCookieAuth } from "@nestjs/swagger";
import { minutes, Throttle } from "@nestjs/throttler";
import {
  AllowAnonymous,
  Session,
  type UserSession,
} from "@thallesp/nestjs-better-auth";
import {
  ManagedReviewListQuerySchema,
  ReviewModerationInputSchema,
  ReviewReplyInputSchema,
  ReviewSubmitInputSchema,
  type ManagedReviewListQuery,
  type ReviewModerationInput,
  type ReviewReplyInput,
  type ReviewSubmitInput,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { ReviewsPolicy } from "./reviews.policy.js";
import { ReviewsService } from "./reviews.service.js";

@Controller("reviews")
@UsePipes(StandardSchemaValidationPipe)
export class ReviewsPublicController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get("products/:slug")
  @AllowAnonymous()
  getProductReviews(@Param("slug") slug: string) {
    return this.reviews.getProductReviews(slug);
  }

  @Get("token/:token")
  @AllowAnonymous()
  @Throttle({ default: { limit: 30, ttl: minutes(1) } })
  @Header("Cache-Control", "no-store")
  getTokenContext(@Param("token") token: string) {
    return this.reviews.getTokenContext(token);
  }

  @Post("token/:token")
  @AllowAnonymous()
  @Throttle({ default: { limit: 10, ttl: minutes(1) } })
  @HttpCode(201)
  @Header("Cache-Control", "no-store")
  submitReview(
    @Param("token") token: string,
    @Body({ schema: ReviewSubmitInputSchema }) input: ReviewSubmitInput,
  ) {
    return this.reviews.submitReview(token, input);
  }
}

@Controller("reviews/manage")
@ApiCookieAuth()
@UsePipes(StandardSchemaValidationPipe)
export class ReviewsManageController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @Can(ReviewsPolicy, "manage")
  @Header("Cache-Control", "no-store")
  listManagedReviews(
    @Query({ schema: ManagedReviewListQuerySchema })
    query: ManagedReviewListQuery,
  ) {
    return this.reviews.listManagedReviews(query);
  }

  @Get("orders/:orderIdOrReference/links")
  @Can(ReviewsPolicy, "manage")
  @Header("Cache-Control", "no-store")
  reviewLinksForOrder(
    @Session() session: UserSession,
    @Param("orderIdOrReference") orderIdOrReference: string,
  ) {
    return this.reviews.reviewLinksForOrder(
      orderIdOrReference,
      session.user.id,
    );
  }

  @Patch(":id")
  @Can(ReviewsPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  moderateReview(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: ReviewModerationInputSchema })
    input: ReviewModerationInput,
  ) {
    return this.reviews.moderateReview(id, session.user.id, input);
  }

  @Put(":id/reply")
  @Can(ReviewsPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  replyToReview(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: ReviewReplyInputSchema }) input: ReviewReplyInput,
  ) {
    return this.reviews.replyToReview(id, session.user.id, input);
  }
}
