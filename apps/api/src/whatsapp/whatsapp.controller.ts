import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  StandardSchemaValidationPipe,
  UseGuards,
  UsePipes,
} from "@nestjs/common";
import { Can } from "@nestjs/authorization";
import { ApiCookieAuth } from "@nestjs/swagger";
import { minutes, Throttle } from "@nestjs/throttler";
import { AllowAnonymous } from "@thallesp/nestjs-better-auth";
import {
  WhatsAppAiPauseInputSchema,
  WhatsAppEmbeddedSignupInputSchema,
  WhatsAppSendTemplateInputSchema,
  WhatsAppSendTextInputSchema,
  type WhatsAppAiPauseInput,
  type WhatsAppEmbeddedSignupInput,
  type WhatsAppSendTemplateInput,
  type WhatsAppSendTextInput,
} from "@lkfashionmart/contracts";
import { CookieMutationGuard } from "../platform/authorization/cookie-mutation.guard.js";
import { verifyMetaSignature } from "./whatsapp-crypto.js";
import { WhatsAppPolicy } from "./whatsapp.policy.js";
import { WhatsAppService, whatsappConfig } from "./whatsapp.service.js";

type RawRequest = {
  body?: Buffer;
  headers: Record<string, string | string[] | undefined>;
};

@Controller("whatsapp/webhook")
export class WhatsAppWebhookController {
  constructor(private readonly whatsapp: WhatsAppService) {}

  /** Meta webhook verification handshake. */
  @Get()
  @AllowAnonymous()
  verify(
    @Query("hub.mode") mode?: string,
    @Query("hub.verify_token") token?: string,
    @Query("hub.challenge") challenge?: string,
  ): string {
    const { verifyToken } = whatsappConfig();
    if (mode === "subscribe" && verifyToken && token === verifyToken) {
      return challenge ?? "";
    }
    throw new ForbiddenException("Webhook verification failed.");
  }

  @Post()
  @AllowAnonymous()
  @Throttle({ default: { limit: 1000, ttl: minutes(1) } })
  @HttpCode(200)
  async receive(@Req() request: RawRequest) {
    const { appSecret } = whatsappConfig();
    const rawBody = Buffer.isBuffer(request.body)
      ? request.body
      : Buffer.alloc(0);
    const signature = request.headers["x-hub-signature-256"];
    if (
      !appSecret ||
      !verifyMetaSignature(
        rawBody,
        Array.isArray(signature) ? signature[0] : signature,
        appSecret,
      )
    ) {
      throw new ForbiddenException("Invalid webhook signature.");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new ForbiddenException("Invalid webhook payload.");
    }
    return this.whatsapp.ingestWebhook(payload);
  }
}

@Controller("whatsapp/manage")
@ApiCookieAuth()
@UsePipes(StandardSchemaValidationPipe)
export class WhatsAppManageController {
  constructor(private readonly whatsapp: WhatsAppService) {}

  @Get("status")
  @Can(WhatsAppPolicy, "manage")
  @Header("Cache-Control", "no-store")
  status() {
    return this.whatsapp.getStatus();
  }

  @Get("conversations")
  @Can(WhatsAppPolicy, "manage")
  @Header("Cache-Control", "no-store")
  conversations() {
    return this.whatsapp.listConversations();
  }

  @Get("conversations/:id/messages")
  @Can(WhatsAppPolicy, "manage")
  @Header("Cache-Control", "no-store")
  messages(@Param("id") id: string) {
    return this.whatsapp.listMessages(id);
  }

  @Post("conversations/:id/messages")
  @Can(WhatsAppPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @Header("Cache-Control", "no-store")
  sendText(
    @Param("id") id: string,
    @Body({ schema: WhatsAppSendTextInputSchema }) input: WhatsAppSendTextInput,
  ) {
    return this.whatsapp.sendText(id, input.body);
  }

  @Post("conversations/:id/template")
  @Can(WhatsAppPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @Header("Cache-Control", "no-store")
  sendTemplate(
    @Param("id") id: string,
    @Body({ schema: WhatsAppSendTemplateInputSchema })
    input: WhatsAppSendTemplateInput,
  ) {
    return this.whatsapp.sendTemplate(id, input);
  }

  @Put("conversations/:id/ai-pause")
  @Can(WhatsAppPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @Header("Cache-Control", "no-store")
  setAiPaused(
    @Param("id") id: string,
    @Body({ schema: WhatsAppAiPauseInputSchema }) input: WhatsAppAiPauseInput,
  ) {
    return this.whatsapp.setAiPaused(id, input);
  }

  @Post("embedded-signup/complete")
  @Can(WhatsAppPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @Header("Cache-Control", "no-store")
  completeEmbeddedSignup(
    @Body({ schema: WhatsAppEmbeddedSignupInputSchema })
    input: WhatsAppEmbeddedSignupInput,
  ) {
    return this.whatsapp.completeEmbeddedSignup(input);
  }

  @Post("sync")
  @Can(WhatsAppPolicy, "manage")
  @UseGuards(CookieMutationGuard)
  @Header("Cache-Control", "no-store")
  requestSync() {
    return this.whatsapp.requestSync();
  }
}
