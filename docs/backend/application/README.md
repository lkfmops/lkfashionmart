# NestJS Application Architecture & Core Capabilities

> **Source Reference**: [NestJS Official Documentation - Application](https://docs.nestjs.com/application/configuration)

Building scalable, production-grade applications requires infrastructure beyond basic routing and dependency injection. The **Application** tier covers enterprise capabilities: configuration management, schema validation, response serialization, structured JSON logging, event-driven architectures, background task scheduling, distributed queues, and resilient HTTP client integrations.

---

## Application Table of Contents

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Configuration](01-configuration.md) | `@nestjs/config`, `.env` resolution, Standard Schema/Zod validation, namespaced configs, `ConfigService` |
| **02** | [Validation](02-validation.md) | `StandardSchemaValidationPipe` vs `ValidationPipe`, DTO mapping, Zod contracts, array validation |
| **03** | [Serialization](03-serialization.md) | Response shaping, `StandardSchemaSerializerInterceptor`, `ClassSerializerInterceptor`, data stripping |
| **04** | [Logging](04-logging.md) | Structured JSON logs, NestJS 12 params, log levels, stdout best practices, request correlation |
| **05** | [Events](05-events.md) | `@nestjs/event-emitter`, decoupling services, async events, wildcards, preventing event loss |
| **06** | [Task Scheduling](06-task-scheduling.md) | `@nestjs/schedule`, `@Cron()`, intervals, timeouts, `SchedulerRegistry`, distributed locks |
| **07** | [Queues](07-queues.md) | `@nestjs/bullmq`, Redis-backed jobs, producers, consumers (`WorkerHost`), retries, sandboxed workers |
| **08** | [HTTP Client](08-http-client.md) | `@nestjs/http-client`, native `fetch`, named clients, automatic retries with jitter, error mapping |
| **09** | [File Storage](09-file-storage.md) | File uploads, `FileInterceptor`, `ParseFilePipe`, `StreamableFile`, S3/GCS object storage patterns |

---

## Architecture Alignment with `@lkfashionmart/api`

1. **Contracts-First**: Validation (`02-validation.md`) and Serialization (`03-serialization.md`) leverage **Standard Schema V1** with Zod schemas shared directly from `packages/contracts`.
2. **Environment Determinism**: Application configuration (`01-configuration.md`) enforces strict startup schema validation—the server refuses to boot if required environment variables are invalid.
3. **Machine-Readable Telemetry**: Logging (`04-logging.md`) outputs structured JSON with trace correlation, enabling ingestion by modern cloud log aggregators without custom logging dependencies.
4. **Decoupled Workflows**: Heavy tasks are offloaded through event emitters (`05-events.md`) and Redis queues (`07-queues.md`), keeping HTTP response latencies minimal.
