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
  ReviewOrderSubmitInputSchema,
  ReviewRequestMarkSentInputSchema,
  ReviewRequestQueueQuerySchema,
  ReviewSettingsInputSchema,
  ReviewSubmitInputSchema,
  ReviewTrackingLookupInputSchema,
  type ManagedReviewListQuery,
  type ReviewModerationInput,
  type ReviewReplyInput,
  type ReviewOrderSubmitInput,
  type ReviewRequestMarkSentInput,
  type ReviewRequestQueueQuery,
  type ReviewSettingsInput,
  type ReviewSubmitInput,
  type ReviewTrackingLookupInput,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { StorefrontReadThrottle } from "../platform/redis/storefront-read-throttle.js";
import { ReviewsPolicy } from "./reviews.policy.js";
import { ReviewsService } from "./reviews.service.js";

@Controller("reviews")
@UsePipes(StandardSchemaValidationPipe)
export class ReviewsPublicController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get("products/:slug")
  @AllowAnonymous()
  @StorefrontReadThrottle()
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

  @Get("order-token/:token")
  @AllowAnonymous()
  @Throttle({ default: { limit: 30, ttl: minutes(1) } })
  @Header("Cache-Control", "no-store")
  getOrderTokenContext(@Param("token") token: string) {
    return this.reviews.getOrderTokenContext(token);
  }

  @Post("order-token/:token")
  @AllowAnonymous()
  @Throttle({ default: { limit: 10, ttl: minutes(1) } })
  @HttpCode(201)
  @Header("Cache-Control", "no-store")
  submitOrderReview(
    @Param("token") token: string,
    @Body({ schema: ReviewOrderSubmitInputSchema })
    input: ReviewOrderSubmitInput,
  ) {
    return this.reviews.submitOrderReview(token, input);
  }

  @Post("tracking/lookup")
  @AllowAnonymous()
  @Throttle({ default: { limit: 10, ttl: minutes(1) } })
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  trackingReviewLink(
    @Body({ schema: ReviewTrackingLookupInputSchema })
    input: ReviewTrackingLookupInput,
  ) {
    return this.reviews.trackingReviewLink(input.reference, input.phone);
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

  @Get("requests")
  @Can(ReviewsPolicy, "manage")
  @Header("Cache-Control", "no-store")
  listReviewQueue(
    @Query({ schema: ReviewRequestQueueQuerySchema })
    query: ReviewRequestQueueQuery,
  ) {
    return this.reviews.listReviewQueue(query);
  }

  @Post("requests/:orderId/mark-sent")
  @Can(ReviewsPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  markReviewRequestSent(
    @Session() session: UserSession,
    @Param("orderId") orderId: string,
    @Body({ schema: ReviewRequestMarkSentInputSchema })
    input: ReviewRequestMarkSentInput,
  ) {
    return this.reviews.markReviewRequestSent(
      orderId,
      session.user.id,
      input.channel,
    );
  }

  @Post("requests/:orderId/opt-out")
  @Can(ReviewsPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  optOutReviewRequest(
    @Session() session: UserSession,
    @Param("orderId") orderId: string,
  ) {
    return this.reviews.optOutReviewRequest(orderId, session.user.id);
  }

  @Get("settings")
  @Can(ReviewsPolicy, "manage")
  @Header("Cache-Control", "no-store")
  getSettings() {
    return this.reviews.getSettings();
  }

  @Put("settings")
  @Can(ReviewsPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @Header("Cache-Control", "no-store")
  updateSettings(
    @Session() session: UserSession,
    @Body({ schema: ReviewSettingsInputSchema }) input: ReviewSettingsInput,
  ) {
    return this.reviews.updateSettings(session.user.id, input);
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
