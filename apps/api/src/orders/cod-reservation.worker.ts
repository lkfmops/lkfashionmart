import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { CodReservationService } from "./cod-reservation.service.js";

const POLL_INTERVAL_MS = 15 * 60_000;
const BATCH_SIZE = 50;

/**
 * Releases stock locked by COD orders nobody confirmed (P0-7). Bounded
 * batches on the same cadence as checkout-draft cleanup; thresholds and
 * the on/off switch live in admin (cod_reservation_policy), never here.
 */
@Injectable()
export class CodReservationExpiryWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CodReservationExpiryWorker.name);
  private timer: NodeJS.Timeout | undefined;
  private active: Promise<{ expired: number; skipped: number }> | undefined;
  private stopping = false;

  constructor(private readonly reservations: CodReservationService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV !== "test") this.schedule(0);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearTimeout(this.timer);
    await this.active?.catch(() => undefined);
  }

  private schedule(delay: number): void {
    if (this.stopping) return;
    this.timer = setTimeout(() => void this.run(), delay);
    this.timer.unref();
  }

  private async run(): Promise<void> {
    if (this.active) return;
    this.active = this.reservations.expireBatch(BATCH_SIZE);
    let expired = 0;
    let failed = false;
    try {
      expired = (await this.active).expired;
    } catch {
      failed = true;
      this.logger.error("COD reservation expiry failed.");
    } finally {
      this.active = undefined;
      this.schedule(
        failed ? 60_000 : expired === BATCH_SIZE ? 0 : POLL_INTERVAL_MS,
      );
    }
  }
}
