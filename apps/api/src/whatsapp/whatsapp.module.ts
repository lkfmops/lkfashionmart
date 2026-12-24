import { Module } from "@nestjs/common";
import { DatabaseModule } from "../platform/database/database.module.js";
import { PlatformAuthorizationModule } from "../platform/authorization/authorization.module.js";
import {
  WhatsAppManageController,
  WhatsAppWebhookController,
} from "./whatsapp.controller.js";
import { WhatsAppPolicy } from "./whatsapp.policy.js";
import { WhatsAppService } from "./whatsapp.service.js";

@Module({
  imports: [DatabaseModule, PlatformAuthorizationModule],
  controllers: [WhatsAppWebhookController, WhatsAppManageController],
  providers: [WhatsAppService, WhatsAppPolicy],
})
export class WhatsAppModule {}
