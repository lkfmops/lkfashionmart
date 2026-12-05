# NestJS Backend Engineering Standards & Reference

This directory serves as the definitive reference guide and architectural playbook for the `@lkfashionmart/api` service. It distills the official NestJS documentation and enterprise-grade design patterns into actionable, durable documentation.

---

## Overview Table of Contents

The [overview/](overview/README.md) directory documents the eleven foundational architectural primitives and execution pipeline of NestJS:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [First Steps](overview/01-first-steps.md) | Bootstrap, `NestFactory`, Express vs. Fastify, Node 24 runtime, ESM rules |
| **02** | [Controllers](overview/02-controllers.md) | Routing, HTTP verbs, route params, query parsing, DTO binding, status codes |
| **03** | [Providers](overview/03-providers.md) | Dependency Injection, tokens, `Scope.DEFAULT` vs `Scope.REQUEST`, custom providers |
| **04** | [Modules](overview/04-modules.md) | Encapsulation boundaries, provider exports, shared modules, dynamic modules |
| **05** | [Middleware](overview/05-middleware.md) | Express middleware, `NestMiddleware`, `MiddlewareConsumer`, route exclusion |
| **06** | [Exception Filters](overview/06-exception-filters.md) | Exceptions layer, built-in HTTP errors, machine-readable `errorCode`, custom filters |
| **07** | [Pipes](overview/07-pipes.md) | Transformation, validation, Standard Schema V1, Zod contracts integration |
| **08** | [Guards](overview/08-guards.md) | Authentication, RBAC authorization, `Reflector.createDecorator`, `ExecutionContext` |
| **09** | [Interceptors](overview/09-interceptors.md) | AOP, RxJS stream manipulation, response wrapping, caching, timeouts |
| **10** | [Custom Decorators](overview/10-custom-decorators.md) | Param decorators, schema validation, composite decorators (`applyDecorators`) |
| **11** | [Request Lifecycle](overview/11-request-lifecycle.md) | End-to-end execution pipeline order, timing guarantees, and error bubbling |

---

## Fundamentals & Advanced Architecture Table of Contents

The [fundamentals/](fundamentals/README.md) directory documents the runtime mechanics and advanced IoC infrastructure:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Custom Providers](fundamentals/01-custom-providers.md) | `useValue`, `useClass`, `useFactory`, `useExisting`, non-class tokens, abstract classes vs interfaces |
| **02** | [Asynchronous Providers](fundamentals/02-async-providers.md) | Async factories, database connections, deferred application bootstrap |
| **03** | [Dynamic Modules](fundamentals/03-dynamic-modules.md) | `register`, `forRoot`, `forFeature`, `ConfigurableModuleBuilder`, `setExtras`, async config |
| **04** | [Injection Scopes](fundamentals/04-injection-scopes.md) | `DEFAULT`, `REQUEST`, `TRANSIENT`, scope bubbling, `REQUEST` token, `AsyncLocalStorage`, durable trees |
| **05** | [Circular Dependency](fundamentals/05-circular-dependency.md) | Forward references (`forwardRef()`), module circularity, barrel file anti-patterns |
| **06** | [Module Reference](fundamentals/06-module-reference.md) | `ModuleRef`, static `get()`, scoped `resolve()`, `ContextIdFactory`, dynamic `create()` |
| **07** | [Lazy-Loading Modules](fundamentals/07-lazy-loading-modules.md) | `LazyModuleLoader`, serverless/worker cold start reduction, controller limitations |
| **08** | [Execution Context](fundamentals/08-execution-context.md) | `ArgumentsHost`, `ExecutionContext`, multi-context switching (HTTP/RPC/WS), `Reflector` metadata |
| **09** | [Lifecycle Events](fundamentals/09-lifecycle-events.md) | Initialization & shutdown hooks, `enableShutdownHooks()`, Kubernetes `SIGTERM` handling |
| **10** | [Discovery Service](fundamentals/10-discovery-service.md) | `DiscoveryService`, runtime introspection of providers & controllers, decorator scanning |
| **11** | [Platform Agnosticism](fundamentals/11-platform-agnosticism.md) | Platform independence, Express vs Fastify, microservices & WebSockets transport reusability |
| **12** | [Testing](fundamentals/12-testing.md) | Unit testing with Vitest, `TestingModuleBuilder`, auto-mocking (`useMocker`), Supertest E2E |

---

## Application & Production Infrastructure Table of Contents

The [application/](application/README.md) directory documents enterprise integration patterns and production capabilities:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Configuration](application/01-configuration.md) | `@nestjs/config`, `.env` resolution, Standard Schema/Zod validation, namespaced configs, `ConfigService` |
| **02** | [Validation](application/02-validation.md) | `StandardSchemaValidationPipe` vs `ValidationPipe`, DTO mapping, Zod contracts, array validation |
| **03** | [Serialization](application/03-serialization.md) | Response shaping, `StandardSchemaSerializerInterceptor`, `ClassSerializerInterceptor`, data stripping |
| **04** | [Logging](application/04-logging.md) | Structured JSON logs, NestJS 12 params, log levels, stdout best practices, request correlation |
| **05** | [Events](application/05-events.md) | `@nestjs/event-emitter`, decoupling services, async events, wildcards, preventing event loss |
| **06** | [Task Scheduling](application/06-task-scheduling.md) | `@nestjs/schedule`, `@Cron()`, intervals, timeouts, `SchedulerRegistry`, distributed locks |
| **07** | [Queues](application/07-queues.md) | `@nestjs/bullmq`, Redis-backed jobs, producers, consumers (`WorkerHost`), retries, sandboxed workers |
| **08** | [HTTP Client](application/08-http-client.md) | `@nestjs/http-client`, native `fetch`, named clients, automatic retries with jitter, error mapping |
| **09** | [File Storage](application/09-file-storage.md) | File uploads, `FileInterceptor`, `ParseFilePipe`, `StreamableFile`, S3/GCS object storage patterns |

---

## Data Persistence & Caching Table of Contents

The [data/](data/README.md) directory documents database integrations, ORMs, and caching strategies:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Data Overview](data/01-overview.md) | Database agnosticism, architectural paradigms (Data Mapper, Repository, Query Builder), picking the right engine |
| **02** | [TypeORM](data/02-typeorm.md) | `@nestjs/typeorm`, repository pattern, entities, relations, `autoLoadEntities`, `QueryRunner` transactions, subscribers, testing |
| **03** | [Drizzle ORM](data/03-drizzle.md) | `@nestjs/drizzle`, Drizzle v1, schema inference (`$inferSelect`), relational queries (`defineRelations`), read replicas, Drizzle Kit |
| **04** | [Prisma](data/04-prisma.md) | Prisma Client, `PrismaService`, connection lifecycle hooks, `$transaction`, client extensions, mocking in Vitest |
| **05** | [MongoDB & Mongoose](data/05-mongodb.md) | `@nestjs/mongoose`, `@Schema()`, `@Prop()`, subdocuments, hooks, replica set transactions, `@InjectModel()` |
| **06** | [MikroORM](data/06-mikroorm.md) | `@mikro-orm/nestjs`, Unit of Work, Identity Map, request-scoped context forking, migrations |
| **07** | [Sequelize](data/07-sequelize.md) | `@nestjs/sequelize`, `sequelize-typescript`, model decorators, associations, managed transactions |
| **08** | [Caching](data/08-caching.md) | `@nestjs/cache-manager`, Keyv architecture, in-memory & Redis stores (`@keyv/redis`), `CacheInterceptor`, `@CacheKey()`, `@CacheTTL()` |

---

## Security & Threat Mitigation Table of Contents

The [security/](security/README.md) directory documents defense-in-depth security, authentication, and policy enforcement:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Authentication](security/01-authentication.md) | `@nestjs/jwt`, `JwtService`, stateless Bearer tokens, `AuthGuard`, global authentication, `@Public()` metadata |
| **02** | [Authorization](security/02-authorization.md) | RBAC (`@Roles()`, `RolesGuard`), Claims-based access, CASL (`@casl/ability`, `MongoAbility`), `PoliciesGuard` |
| **03** | [Encryption & Hashing](security/03-encryption-hashing.md) | AES-256-CTR with `node:crypto`, salted password hashing with `bcrypt` / `argon2`, timing attack prevention |
| **04** | [Security Headers](security/04-security-headers.md) | `app.useSecurityHeaders()` (NestJS 12.1+), CSP directives, HSTS, `X-Frame-Options`, Swagger/GraphQL accommodations |
| **05** | [CORS](security/05-cors.md) | `enableCors()`, origin allowlisting, Express vs Fastify method disparity, preflight handling |
| **06** | [CSRF Protection](security/06-csrf-protection.md) | Built-in Fetch Metadata protection (`Sec-Fetch-Site`), trusted origins, webhook exclusions, token fallbacks |
| **07** | [Rate Limiting](security/07-rate-limiting.md) | `@nestjs/throttler`, multi-tier throttlers, `@Throttle()`, proxy IP tracking (`X-Forwarded-For`), Redis storage |

---

## HTTP Protocol & Web Platform Table of Contents

The [http/](http/README.md) directory documents web protocols, platform adapters, streaming, and performance:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Versioning](http/01-versioning.md) | URI, Header, Media Type (`Accept`), Custom extractors, `@Version()`, `VERSION_NEUTRAL`, default versions |
| **02** | [Cookies](http/02-cookies.md) | Native NestJS 12.1+ cookie API, `@Cookies()`, `@SignedCookies()`, `setCookie()`, secret rotation, `SameSite` |
| **03** | [Session](http/03-session.md) | `express-session`, `@fastify/secure-session`, `@Session()`, cookie signing, distributed Redis storage |
| **04** | [File Upload & Streaming](http/04-file-upload-streaming.md) | Multipart uploads, `FileInterceptor`, `ParseFilePipe`, Fastify streaming (`FileStreamInterceptor`), `StreamableFile` |
| **05** | [Compression](http/05-compression.md) | `compression` (Express), `@fastify/compress` (Brotli/Gzip), quality tuning, reverse proxy offloading |
| **06** | [Server-Sent Events (SSE)](http/06-server-sent-events.md) | `@Sse()`, `Observable<MessageEvent>`, `EventSource` protocol, client disconnection, `@SseSignal()` cleanup |
| **07** | [Model-View-Controller (MVC)](http/07-mvc.md) | Server-side templating with Handlebars (`hbs`), layouts, static assets (`useStaticAssets`), `@Render()` |
| **08** | [Performance (Fastify)](http/08-performance-fastify.md) | `FastifyAdapter`, extreme throughput, low overhead, body limits, route routing differences |

---

## Observability & APM Table of Contents

The [observability/](observability/README.md) directory documents the official `@nestjs/observe` auto-instrumentation and APM platform:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Overview](observability/01-overview.md) | APM comparison, request lifecycle hooks, teams/projects/applications hierarchy, Observability Events (OEs) |
| **02** | [SDK Configuration](observability/02-sdk.md) | `createObserveModule()`, `ObserveInstrument`, Fastify 3rd-argument rule, database/HTTP auto-instrumentation, redaction, sampling |
| **03** | [Manual Instrumentation](observability/03-manual-instrumentation.md) | `TracerService`, `createSpan()`, `activeSpan()`, `captureError()`, `setAttribute()`, metrics (`counter`, `gauge`, `summary`) |
| **04** | [Distributed Tracing](observability/04-distributed-tracing.md) | Trace context propagation, HTTP `x-request-id`, gRPC metadata, BullMQ queue job inheritance, self-time waterfalls |
| **05** | [Error Monitoring](observability/05-error-monitoring.md) | Unhandled exceptions, stack traces with `sourceContext`, server-side defect fingerprinting, release regressions |
| **06** | [Dashboard & Analytics](observability/06-dashboard.md) | 3-tier navigation (Analytics → Operation → Execution), live Service Map, Profiler, SLO error budget burn rates |
| **07** | [MCP Server](observability/07-mcp-server.md) | Streamable HTTP MCP endpoint (`POST /mcp`), personal tokens, automated AI agent root-cause analysis |

---

## Reliability & Fault Tolerance Table of Contents

The [reliability/](reliability/README.md) directory documents system resilience, fault isolation, idempotency, transactional outbox, and distributed locks:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Resilience](reliability/01-resilience.md) | `@nestjs/resilience`, `@Retry()`, `@Timeout()`, `@CircuitBreaker()`, `@Bulkhead()`, `@Fallback()`, service policy objects, diagnostics channels |
| **02** | [Idempotency Keys](reliability/02-idempotency-keys.md) | `@nestjs/idempotency`, IETF specification, request fingerprinting, atomic stores (Drizzle, TypeORM, Redis), AES-256-GCM encryption, event deduplication |
| **03** | [Transactional Outbox](reliability/03-transactional-outbox.md) | `@nestjs/outbox`, dual-write problem, transactional messaging (`tx`), relay daemon (`SKIP LOCKED`), consumer inboxes, dead-letter queue |
| **04** | [Distributed Locks](reliability/04-distributed-locks.md) | `@nestjs/locks`, `@OnOneInstance()`, `@WithoutOverlapping()`, monotonic fencing tokens (`fencingToken`), leader election, Postgres/Redis store contracts |

---

## GraphQL API & Supergraphs Table of Contents

The [graphql/](graphql/README.md) directory documents type-safe data graphs, Apollo Server v5, Mercurius, subscriptions, and federation:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Quick Start](graphql/01-quick-start.md) | `@nestjs/graphql`, Apollo Server v5, Mercurius, GraphiQL IDE, request context, async config, multi-endpoints |
| **02** | [Resolvers](graphql/02-resolvers.md) | `@Resolver()`, `@Query()`, `@ResolveField()`, `@Parent()`, `@ArgsType()`, generic pagination |
| **03** | [Mutations](graphql/03-mutations.md) | `@Mutation()`, `@InputType()`, nested inputs, schema-first mutation mapping |
| **04** | [Subscriptions](graphql/04-subscriptions.md) | `graphql-ws`, `@Subscription()`, `PubSub`, payload filtering, WebSocket authentication |
| **05** | [Scalars](graphql/05-scalars.md) | Built-in scalar modes, `@Scalar()`, `CustomScalar<T, K>`, `graphql-type-json` |
| **06** | [Directives](graphql/06-directives.md) | `@Directive()`, schema transformers (`mapSchema`), custom field and query directives |
| **07** | [Interfaces](graphql/07-interfaces.md) | `@InterfaceType()`, polymorphic types, `resolveType`, interface resolver inheritance |
| **08** | [Unions and Enums](graphql/08-unions-and-enums.md) | `createUnionType()` with `as const`, `registerEnumType()`, deprecations |
| **09** | [Field Middleware](graphql/09-field-middleware.md) | `FieldMiddleware`, field value interception, execution ordering vs enhancers |
| **10** | [Mapped Types](graphql/10-mapped-types.md) | `PartialType()`, `PickType()`, `OmitType()`, `IntersectionType()`, target overrides |
| **11** | [Plugins](graphql/11-plugins.md) | `@Plugin()`, `ApolloServerPlugin` lifecycle hooks, Mercurius plugins |
| **12** | [Complexity](graphql/12-complexity.md) | `graphql-query-complexity`, `ComplexityPlugin`, field estimators, DoS mitigation |
| **13** | [Extensions](graphql/13-extensions.md) | `@Extensions()`, custom metadata, field-level permissions and RBAC |
| **14** | [CLI Plugin](graphql/14-cli-plugin.md) | AST transformer, automatic field inference, JSDoc introspection, ESM support |
| **15** | [Generating SDL](graphql/15-generating-sdl.md) | `GraphQLSchemaBuilderModule`, headless schema extraction for CI/CD |
| **16** | [Sharing Models](graphql/16-sharing-models.md) | `graphql-model-shim`, sharing models between NestJS and browser client bundles |
| **17** | [Other Features](graphql/17-other-features.md) | `GqlExecutionContext`, guards, interceptors, custom `@User()` decorator, custom drivers |
| **18** | [Federation](graphql/18-federation.md) | Apollo Federation 1 & 2 (`ApolloFederationDriver`), `@key`, `@ResolveReference()`, gateway supergraph |

---

## WebSockets & Real-Time Gateways Table of Contents

The [websockets/](websockets/README.md) directory documents real-time bidirectional communication, gateways, Socket.IO clustering, and native WS adapters:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Gateways](websockets/01-gateways.md) | `@WebSocketGateway()`, namespaces, `@SubscribeMessage()`, `@MessageBody()`, `@Ack()`, `WsResponse`, lifecycle hooks, NestJS 12 request-scoped gateways |
| **02** | [Exception Filters](websockets/02-exception-filters.md) | `WsException`, error frames, cause attribution, `BaseWsExceptionFilter`, gateway-level `@UseFilters()` vs global filter bypass |
| **03** | [Pipes](websockets/03-pipes.md) | Validation & transformation, `ValidationPipe` with `WsException` factory, Standard Schema V1 / Zod validation in `@MessageBody({ schema })` |
| **04** | [Guards](websockets/04-guards.md) | WebSocket authentication & authorization, `context.switchToWs()`, handshake token extraction, RBAC roles, `handleConnection()` vs `@UseGuards()` |
| **05** | [Interceptors](websockets/05-interceptors.md) | Aspect-oriented programming, latency benchmarking, response enveloping, `client.emit()` direct emit bypass caveat |
| **06** | [Adapters](websockets/06-adapters.md) | `WebSocketAdapter`, Socket.IO Redis clustering (`@socket.io/redis-adapter`), sticky sessions vs websocket transport, `WsAdapter` with `ws`, custom `messageParser` |

---

## Microservices & Distributed Transporters Table of Contents

The [microservices/](microservices/README.md) directory documents the microservice architectural style, message patterns, and distributed transporters:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Overview](microservices/01-overview.md) | `createMicroservice()`, TCP transporter, `@MessagePattern()`, `@EventPattern()`, `ClientProxy`, lazy connections, request-scoping (`CONTEXT`), TLS, async config |
| **02** | [Redis](microservices/02-redis.md) | Pub/Sub engine, fire-and-forget delivery, `RedisContext`, channel wildcards (`psubscribe`), `RedisStatus`, dual-socket driver unwrap (`[pub, sub]`) |
| **03** | [MQTT](microservices/03-mqtt.md) | IoT messaging, topic wildcards (`+`, `#`), QoS levels (0/1/2), `MqttRecordBuilder`, user properties, `MqttContext` |
| **04** | [NATS](microservices/04-nats.md) | NATS v3 `@nats-io/transport-node` driver, distributed queue groups, dynamic reply subjects, `NatsRecordBuilder`, JSON message deserialization |
| **05** | [RabbitMQ](microservices/05-rabbitmq.md) | AMQP exchanges & queues, manual acknowledgments (`noAck: false`, `channel.ack()`), topic exchange wildcards, `RmqRecordBuilder` |
| **06** | [Kafka](microservices/06-kafka.md) | Distributed log streaming, reply partition sizing, NestJS 12 RegExp patterns (`/^hero\..+$/`), keyed messages, offset commits, retries |
| **07** | [gRPC](microservices/07-grpc.md) | Protocol Buffers (`.proto`), `@GrpcMethod()`, metadata headers, NestJS 12 status-specific exceptions (`GrpcExceptionFilter`), reflection, streaming |
| **08** | [Custom Transporters](microservices/08-custom-transporters.md) | `CustomTransportStrategy`, extending `Server`, `messageHandlers` map, `propagatesEventHandlerErrors`, custom `ClientProxy` |
| **09** | [Exception Filters](microservices/09-exception-filters.md) | `RpcException`, observable error streams, `BaseRpcExceptionFilter`, event handler error boundaries, `inheritAppConfig` |
| **10** | [Pipes](microservices/10-pipes.md) | Data validation, `ValidationPipe` with `RpcException` factory, Standard Schema V1 / Zod validation in `@Payload({ schema })` |
| **11** | [Pre-Request Hooks](microservices/11-pre-request-hooks.md) | Middleware equivalent, pipeline order, `AsyncLocalStorage` correlation ID propagation, execution timing |
| **12** | [Guards](microservices/12-guards.md) | Authorization, `RpcException('Forbidden resource')`, extracting RPC context headers, inter-service authentication |
| **13** | [Interceptors](microservices/13-interceptors.md) | Aspect-Oriented Programming (AOP), response enveloping, latency benchmarking, stream timeouts |

---

## Deployment & Cloud Operations Table of Contents

The [deployment/](deployment/README.md) directory documents release engineering, containerization, orchestration, and automated cloud deployments:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Deployment Guide](deployment/01-deployment.md) | `nest build`, `NODE_ENV=production`, process signals, Terminus health checks, JSON logging, Mau AWS deployment (`nest deploy`) |
| **02** | [Enterprise Docker](deployment/02-docker.md) | Multi-stage Dockerfile (Node 24 Alpine + pnpm), non-root `node` user, `dumb-init` PID 1 signal forwarding, `.dockerignore` |
| **03** | [Scaling & Clustering](deployment/03-scaling-clustering.md) | Kubernetes HPA, Nginx reverse proxy (HTTP/2, WebSockets, gRPC), AWS ALB, stateless design principles |
| **04** | [Health Checks & Probes](deployment/04-health-checks-terminus.md) | `@nestjs/terminus`, liveness vs readiness probe separation, database/redis pings, memory leak limits (`checkHeap`) |

---

## CLI & Workspaces Table of Contents

The [cli/](cli/README.md) directory documents developer tooling, project scaffolding, monorepo orchestration, and compilation backends:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [CLI Overview](cli/01-overview.md) | Global vs local binary resolution, Node 24 runtime & ICU validation, ESM scaffolding (Vitest/oxlint), CLI syntax |
| **02** | [Workspaces](cli/02-workspaces.md) | Standard mode to monorepo conversion (`nest g app`), `nest-cli.json` schema, global & project compilerOptions, static assets |
| **03** | [Libraries](cli/03-libraries.md) | Monorepo internal libraries (`libs/`), `@app/*` path mapping, module exports (`index.ts`), Vitest/Jest resolver configs, Rspack bundling |
| **04** | [Command Reference](cli/04-usage.md) | Comprehensive command options (`new`, `generate`, `build`, `start`, `add`, `upgrade`, `deploy`, `info`), schematics reference, Mau integration |
| **05** | [Scripts & Compilers](cli/05-scripts.md) | `package.json` script orchestration, builder comparison (`tsc` vs `swc` vs `rspack`), AST plugins (Swagger), legacy migration |

---

## OpenAPI (Swagger) Table of Contents

The [openapi/](openapi/README.md) directory documents API contract design, interactive documentation, AST schema inference, and Standard Schema integration:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Introduction & Bootstrap](openapi/01-introduction.md) | `DocumentBuilder`, deferred `documentFactory` closure, Fastify `@fastify/static`, Helmet CSP, Standard Schema (Zod/Valibot) |
| **02** | [Types & Parameters](openapi/02-types-and-parameters.md) | `@ApiProperty()`, arrays, circular references, `enumName` client SDK deduplication, `@ApiExtraModels()`, polymorphic schemas (`oneOf`) |
| **03** | [Operations & Responses](openapi/03-operations.md) | OpenAPI 3.2 hierarchical tags (`parent`, `kind`), shorthand responses (`@ApiOkResponse`), multipart uploads, generic `ApiPaginatedResponse` |
| **04** | [Security Schemes](openapi/04-security.md) | `@ApiBearerAuth()`, `@ApiBasicAuth()`, `@ApiOAuth2()` scopes, `@ApiCookieAuth()`, controller vs public route overrides |
| **05** | [Mapped Types](openapi/05-mapped-types.md) | DRY schema derivation, `PartialType()`, `PickType()`, `OmitType()`, `IntersectionType()`, critical import rule from `@nestjs/swagger` |
| **06** | [Decorators Reference](openapi/06-decorators.md) | Exhaustive catalog of all 28+ `@Api*` decorators, targets (Method/Controller/Model), and composition via `applyDecorators()` |
| **07** | [CLI Compiler Plugin](openapi/07-cli-plugin.md) | AST transforms, automatic `@ApiProperty` generation, JSDoc comment introspection (`@remarks`, `@param`), SWC & Jest e2e setup |
| **08** | [Advanced Features & Multi-Docs](openapi/08-other-features.md) | Global parameters, global responses, multi-specification partitioning (`include: [Module]`), Explorer dropdown, CI/CD static file export |

---

## Recipes & Specialized Architectures Table of Contents

The [recipes/](recipes/README.md) directory documents official patterns for developer tooling, speed, health, domain architectures, and contextual state:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [REPL Interactive Console](recipes/01-repl.md) | `repl(AppModule)`, inspection methods (`debug`, `$`, `methods`, `resolve`), command history (`.nestjs_repl_history`) |
| **02** | [CRUD Generator Schematics](recipes/02-crud-generator.md) | `nest g resource`, REST, GraphQL (code/schema-first), Microservices, WebSockets, ORM-agnostic services |
| **03** | [SWC Compiler Toolchain](recipes/03-swc.md) | Rust JIT builder (`--builder swc`), `--type-check`, circular relation types (`Relation<T>`), Vitest `unplugin-swc` |
| **04** | [Passport Authentication](recipes/04-passport.md) | `PassportStrategy`, Local & JWT strategies, global `JwtAuthGuard`, `@Public()` decorator, GraphQL execution context |
| **05** | [Hot Reload (HMR)](recipes/05-hot-reload.md) | Webpack/Rspack HMR, `module.hot.dispose`, `closePromise` port release, `forceCloseConnections` |
| **06** | [Router Module](recipes/06-router-module.md) | `RouterModule.register()`, hierarchical module path prefixes (`/admin/dashboard`), API gateway routing |
| **07** | [Health Checks (Terminus)](recipes/07-health-checks.md) | Kubernetes liveness/readiness, DB & memory indicators, `attempt()`, explicit `degraded()`, zero-downtime `gracefulShutdownTimeoutMs` |
| **08** | [CQRS Architecture](recipes/08-cqrs.md) | `CommandBus`, `QueryBus`, `EventBus`, RxJS Sagas, flexible Aggregate Roots, `AsyncContext` request scoping, `UnhandledExceptionBus` |
| **09** | [Serve Static Assets](recipes/09-serve-static.md) | `ServeStaticModule`, client SPA wildcard fallback (`index.html`), Fastify `fallthrough: true`, caching |
| **10** | [Nest Commander CLI](recipes/10-commander.md) | Standalone CLI binaries, `@Command()`, `CommandRunner`, `@Option()`, `CommandFactory.run()`, testing with `CommandTestFactory` |
| **11** | [Async Local Storage (ALS)](recipes/11-async-local-storage.md) | `node:async_hooks`, middleware context propagation, `@nestjs/observe` `TracerService`, `nestjs-cls` continuation storage |

---

## FAQ & Runtime Internals Table of Contents

The [faq/](faq/README.md) directory documents edge cases, low-level HTTP transport internals, serverless architectures, and dependency injection troubleshooting:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Serverless Computing](faq/01-serverless.md) | AWS Lambda / `@codegenie/serverless-express`, cold start optimization, bundled benchmarks, standalone context, Swagger redirect |
| **02** | [HTTP Adapter](faq/02-http-adapter.md) | `HttpAdapterHost`, accessing Express/Fastify raw instances (`getInstance()`), engine-specific hooks, `listen$` stream |
| **03** | [Keep-Alive Connections](faq/03-keep-alive-connections.md) | `forceCloseConnections: true`, socket lifecycle, watch mode port release, Kubernetes rolling deployment graceful termination |
| **04** | [Global Path Prefix](faq/04-global-prefix.md) | `setGlobalPrefix()`, route exclusions (`exclude`), modern `path-to-regexp` rules, named wildcard parameters (`*splat`) |
| **05** | [Raw Body Buffers](faq/05-raw-body.md) | `RawBodyRequest<T>`, unparsed buffers for webhook HMAC verification (Stripe, GitHub), Express/Fastify configs, parser limits |
| **06** | [Hybrid Applications](faq/06-hybrid-application.md) | `connectMicroservice()`, dual HTTP + message brokers (TCP, Redis, NATS), `inheritAppConfig: true`, initialization order |
| **07** | [HTTPS & Multiple Servers](faq/07-multiple-servers.md) | TLS configuration, dual HTTP (80) & HTTPS (443) ports, Fastify TLS, custom `ShutdownObserver` socket teardown |
| **08** | [Request Lifecycle](faq/08-request-lifecycle.md) | Middleware ➔ Guards ➔ Interceptors (Pre) ➔ Pipes (reverse param) ➔ Handler ➔ Interceptors (Post) ➔ Exception Filters |
| **09** | [Common Errors & Debugging](faq/09-common-errors.md) | "Cannot resolve dependency", `import type` erasure, circular imports vs circular DI (`forwardRef`), `NEST_DEBUG=true` |
| **10** | [Official Sample Catalog](faq/10-examples.md) | Curated architectural index of official NestJS sample repositories across HTTP, Microservices, WebSockets, and Security |

---

## Devtools & Architecture Governance Table of Contents

The [devtools/](devtools/README.md) directory documents live dependency graph introspection, partial graph debugging, and automated CI/CD architectural drift governance:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Overview & Graph Explorer](devtools/01-overview.md) | `snapshot: true`, `DevtoolsModule`, `PartialGraphHost` visual DI debugger, Routes explorer, sandbox Playground, startup profiler |
| **02** | [CI/CD Integration](devtools/02-ci-cd-integration.md) | `GraphPublisher`, `preview: true` mode, GitHub Actions & GitLab CI pipelines, Pull Request structural diffing, drift prevention |

---

## Migration Guide (v11 to v12) Table of Contents

The [migration/](migration/README.md) directory documents major version upgrades, breaking changes, Standard Schema adoption, and ESM transitions:

| Chapter | Topic | Key Focus Areas |
| :--- | :--- | :--- |
| **01** | [Core Breaking Changes](migration/01-breaking-changes.md) | Node 24/22 requirements, `@Optional()` inheritance drop, Terminus `HealthIndicatorService`, NATS v3, `graphql-ws` |
| **02** | [CLI, Tooling & Compilers](migration/02-cli-tooling-and-compilers.md) | `nest upgrade`, Rspack default monorepo builder, Webpack deprecation, Vitest ESM testing, Oxlint linter |
| **03** | [Standard Schema & New Features](migration/03-standard-schema-and-features.md) | Standard Schema V1 (`StandardSchemaValidationPipe`), Zod Config, route conflict policies, machine-readable `errorCode` |
| **04** | [ESM Migration Playbook](migration/04-esm-migration-playbook.md) | `"type": "module"`, `NodeNext` resolution, mandatory `.js` relative imports, `import.meta.dirname`, Supertest defaults |

---

## Workspace Conventions for `@lkfashionmart/api`

### 1. ECMAScript Modules (ESM) & Relative Imports
The backend is built as a pure ESM project (`"type": "module"` in `apps/api/package.json` with TypeScript `moduleResolution: "NodeNext"`).
* **Strict Rule**: All relative file imports **MUST** include the `.js` extension at runtime:
  ```typescript
  // CORRECT
  import { DatabaseService } from './platform/database/database.service.js';
  import { UsersModule } from './users/users.module.js';

  // INCORRECT (Fails in NodeNext ESM)
  import { AppService } from './app.service';
  ```

### 2. Standard Schema & Shared Contracts
Instead of duplicating validation logic between frontend and backend or using reflection-heavy decorators for basic validation, domain contracts are maintained in `packages/contracts` using **Zod**. NestJS 12 natively supports **Standard Schema V1**, allowing Zod schemas to be used directly in Nest pipes without runtime reflection penalties.

### 3. Dependency Injection Tokens
TypeScript interfaces and type aliases are erased during compilation. When injecting an abstract dependency (such as a database repository or external client interface), you must bind it to an explicit token (Symbol or string) and inject it using `@Inject(TOKEN)`.

### 4. Global Binding via Multi-Providers
Global guards, pipes, interceptors, and filters that require dependency injection **must not** be registered using bare `app.useGlobal*()` calls in `main.ts`. Instead, register them as multi-providers in your root `AppModule`:
```typescript
@Module({
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
```
