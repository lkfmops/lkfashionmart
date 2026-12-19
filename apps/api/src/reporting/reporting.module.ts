import { Module } from "@nestjs/common";
import { DatabaseModule } from "../platform/database/database.module.js";
import { ReportingController } from "./reporting.controller.js";
import { ReportingService } from "./reporting.service.js";
import { ReportingTokenGuard } from "./reporting-token.guard.js";

@Module({
  imports: [DatabaseModule],
  controllers: [ReportingController],
  providers: [ReportingService, ReportingTokenGuard],
})
export class ReportingModule {}
