import { Module } from "@nestjs/common";
import { DatabaseModule } from "../platform/database/database.module.js";
import { AuditModule } from "../platform/audit/audit.module.js";
import { OrdersModule } from "../orders/orders.module.js";
import { PlatformAuthorizationModule } from "../platform/authorization/authorization.module.js";
import {
  ReviewsManageController,
  ReviewsPublicController,
} from "./reviews.controller.js";
import { ReviewsPolicy } from "./reviews.policy.js";
import { ReviewsService } from "./reviews.service.js";

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    OrdersModule,
    PlatformAuthorizationModule,
  ],
  controllers: [ReviewsPublicController, ReviewsManageController],
  providers: [ReviewsService, ReviewsPolicy],
})
export class ReviewsModule {}
