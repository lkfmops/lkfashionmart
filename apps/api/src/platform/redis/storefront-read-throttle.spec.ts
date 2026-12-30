import { Controller, Get } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { ThrottlerModule, minutes } from "@nestjs/throttler";
import request from "supertest";
import { ApiThrottlerGuard } from "./api-throttler.guard.js";
import {
  STOREFRONT_READ_LIMIT_PER_MINUTE,
  StorefrontReadThrottle,
} from "./storefront-read-throttle.js";

const DEFAULT_LIMIT = 120;

@Controller()
class ProbeController {
  @Get("storefront")
  @StorefrontReadThrottle()
  storefront() {
    return "ok";
  }

  @Get("other")
  other() {
    return "ok";
  }
}

describe("storefront read rate limit", () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "storefront-read-throttle-test-secret");
    vi.stubEnv("BETTER_AUTH_IP_ADDRESS_HEADER", "x-real-ip");
    const module = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot([{ limit: DEFAULT_LIMIT, ttl: minutes(1) }]),
      ],
      controllers: [ProbeController],
      providers: [{ provide: APP_GUARD, useClass: ApiThrottlerGuard }],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  async function remaining(path: string, clientIp: string) {
    const response = await request(app.getHttpServer())
      .get(path)
      .set("X-Real-IP", clientIp)
      .expect(200);
    return {
      limit: Number(response.headers["x-ratelimit-limit"]),
      remaining: Number(response.headers["x-ratelimit-remaining"]),
    };
  }

  it("counts each forwarded visitor address separately", async () => {
    const limit = STOREFRONT_READ_LIMIT_PER_MINUTE;
    expect(await remaining("/storefront", "203.0.113.1")).toEqual({
      limit,
      remaining: limit - 1,
    });
    expect(await remaining("/storefront", "203.0.113.1")).toEqual({
      limit,
      remaining: limit - 2,
    });
    expect(await remaining("/storefront", "203.0.113.2")).toEqual({
      limit,
      remaining: limit - 1,
    });
  });

  it("leaves the default limit on other routes", async () => {
    expect(await remaining("/other", "203.0.113.1")).toEqual({
      limit: DEFAULT_LIMIT,
      remaining: DEFAULT_LIMIT - 1,
    });
  });
});
