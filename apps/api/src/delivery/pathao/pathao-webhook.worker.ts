import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from "@nestjs/common";
import { PathaoService } from "./pathao.service.js";

const PATHAO_WEBHOOK_WORKER_INTERVAL_MS = 30_000;
// Background reconciliation cadence: stale non-terminal bookings are
// re-checked against Pathao Order Info so a missed webhook self-heals.
const PATHAO_RECONCILIATION_INTERVAL_MS = 15 * 60 * 1000;

@Injectable()
export class PathaoWebhookWorker
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(PathaoWebhookWorker.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private lastReconciliationAt = 0;

  constructor(private readonly pathao: PathaoService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(
      () => void this.process(),
      PATHAO_WEBHOOK_WORKER_INTERVAL_MS,
    );
    this.timer.unref();
    void this.process();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async process(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.pathao.expireInterruptedBookings();
      await this.pathao.processPendingWebhooks();
      if (
        Date.now() - this.lastReconciliationAt >=
        PATHAO_RECONCILIATION_INTERVAL_MS
      ) {
        this.lastReconciliationAt = Date.now();
        await this.pathao.reconcileStaleBookings();
      }
    } catch {
      this.logger.warn("Pathao webhook observations will be retried.");
    } finally {
      this.running = false;
    }
  }
}
