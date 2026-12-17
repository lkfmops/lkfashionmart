import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";
import { deriveCartCookieSigningSecret } from "../src/cart/cart-cookie.js";
import { getPostgresPool } from "../src/platform/database/database-client.js";

const origin = "http://localhost:3000";
const password = "lkfashionmart-e2e-password-123";

describe("email sign-up (e2e)", () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
      cookies: { secret: deriveCartCookieSigningSecret() },
    });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await getPostgresPool().query(
      "DROP TRIGGER IF EXISTS e2e_fail_credential_insert ON identity.account",
    );
    await getPostgresPool().query(
      "DROP FUNCTION IF EXISTS identity.e2e_fail_credential_insert()",
    );
    await app?.close();
  });

  it("rolls back the user when the credential account cannot be written", async () => {
    const email = `atomic-sign-up-${randomUUID()}@example.test`;
    const pool = getPostgresPool();
    // Fail the second write of sign-up (the credential account) for this
    // test's address only. With adapter transactions the user insert that
    // ran first in the same request must be rolled back with it.
    await pool.query(`
      CREATE FUNCTION identity.e2e_fail_credential_insert() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM identity."user"
          WHERE id = NEW.user_id AND email LIKE 'atomic-sign-up-%'
        ) THEN
          RAISE EXCEPTION 'injected credential account failure';
        END IF;
        RETURN NEW;
      END;
      $$`);
    await pool.query(`
      CREATE TRIGGER e2e_fail_credential_insert
      BEFORE INSERT ON identity.account
      FOR EACH ROW EXECUTE FUNCTION identity.e2e_fail_credential_insert()`);

    const failed = await request(app.getHttpServer())
      .post("/api/auth/sign-up/email")
      .set("Origin", origin)
      .send({ name: "Atomic sign-up", email, password });
    expect(failed.status).toBeGreaterThanOrEqual(400);

    const users = await pool.query(
      'SELECT count(*)::int AS count FROM identity."user" WHERE email = $1',
      [email],
    );
    expect(users.rows[0].count).toBe(0);

    await pool.query(
      "DROP TRIGGER e2e_fail_credential_insert ON identity.account",
    );

    // The address is still free, so the customer can simply try again.
    await request(app.getHttpServer())
      .post("/api/auth/sign-up/email")
      .set("Origin", origin)
      .send({ name: "Atomic sign-up", email, password })
      .expect(200);
    await request(app.getHttpServer())
      .post("/api/auth/sign-in/email")
      .set("Origin", origin)
      .send({ email, password })
      .expect(200);
  });
});
