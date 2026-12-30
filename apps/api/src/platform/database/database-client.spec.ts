import { once } from "node:events";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { Logger } from "@nestjs/common";
import { closePostgresPool, getPostgresPool } from "./database-client.js";

// AuthenticationOk, then ReadyForQuery (idle).
const READY = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]);
const AUTHENTICATED = Buffer.concat([
  Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0]),
  READY,
]);
const QUERY_COMPLETE = Buffer.concat([
  Buffer.from([0x43, 0, 0, 0, 13]),
  Buffer.from("SELECT 0\0"),
  READY,
]);

/** The smallest PostgreSQL server that can accept, answer and drop a client. */
async function startPostgresStub() {
  const sockets = new Set<Socket>();
  const startupMessages: string[] = [];
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => undefined);
    socket.on("close", () => sockets.delete(socket));
    let started = false;
    socket.on("data", (data) => {
      if (!started) {
        started = true;
        startupMessages.push(data.toString("utf8"));
        socket.write(AUTHENTICATED);
      } else if (data[0] === 0x51) {
        socket.write(QUERY_COMPLETE);
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    port: (server.address() as AddressInfo).port,
    startupMessages,
    dropConnections: () => sockets.forEach((socket) => socket.destroy()),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

// Vitest fails the run on an uncaught exception, which is what a dropped
// connection without an error listener raises.
describe("PostgreSQL connection loss", () => {
  let server: Awaited<ReturnType<typeof startPostgresStub>>;
  let logged: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    server = await startPostgresStub();
    vi.stubEnv("POSTGRES_HOST", "127.0.0.1");
    vi.stubEnv("POSTGRES_PORT", String(server.port));
    vi.stubEnv("POSTGRES_DB", "test");
    vi.stubEnv("POSTGRES_USER", "test");
    vi.stubEnv("POSTGRES_PASSWORD", "test");
    logged = vi
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await closePostgresPool();
    await server.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("survives losing an idle connection and reconnects", async () => {
    const pool = getPostgresPool();
    await pool.query("SELECT 1");
    expect(pool.idleCount).toBe(1);

    server.dropConnections();
    await delay(50);

    expect(pool.totalCount).toBe(0);
    expect(logged).toHaveBeenCalledTimes(1);
    await expect(pool.query("SELECT 1")).resolves.toBeDefined();
  });

  it("survives losing a connection held by a transaction", async () => {
    const pool = getPostgresPool();
    const client = await pool.connect();
    await client.query("BEGIN");

    server.dropConnections();
    await delay(50);

    await expect(client.query("SELECT 1")).rejects.toThrow();
    client.release();
    expect(pool.totalCount).toBe(0);
    expect(logged).toHaveBeenCalledTimes(1);
    await expect(pool.query("SELECT 1")).resolves.toBeDefined();
  });

  it("asks PostgreSQL to bound statements and abandoned transactions", async () => {
    await getPostgresPool().query("SELECT 1");

    const [startup] = server.startupMessages;
    expect(startup).toContain("statement_timeout\u000030000\u0000");
    expect(startup).toContain(
      "idle_in_transaction_session_timeout\u000060000\u0000",
    );
  });
});
