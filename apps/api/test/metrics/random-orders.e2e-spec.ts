import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, vi } from "vitest";
import { startShop, type Shop } from "./harness.js";

/**
 * Plays out many random orders and compares the dashboard, reporting and stock
 * with what actually happened to each one. Expected values come from the story
 * (what the customer kept, what money moved), not from the app's queries.
 *
 * AUDIT_SEED picks the sequence; AUDIT_ORDERS the number of stories.
 * AUDIT_SABOTAGE=1 miscounts refunds on purpose: the test must then fail.
 */
const SEED = Number(process.env.AUDIT_SEED ?? 1);
const STORIES = Number(process.env.AUDIT_ORDERS ?? 60);
const SABOTAGE = process.env.AUDIT_SABOTAGE === "1";

type Truth = {
  day: string;
  value: number;
  units: Map<string, number>;
  state: string;
  cancelled: boolean;
};

let shop: Shop;
beforeAll(async () => {
  shop = await startShop();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await shop?.app.close();
});

it(
  `matches what really happened (seed ${SEED}, ${STORIES} stories)`,
  { timeout: 300_000 },
  async () => {
    let state = SEED * 7919 + 17;
    const random = () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
    const int = (low: number, high: number) =>
      low + Math.floor(random() * (high - low + 1));

    const STOCK = 5000;
    const prices = new Map<string, number>();
    for (const price of [250, 499, 750, 1250, 1999])
      prices.set(await shop.createVariant(STOCK, price), price);
    const variants = [...prices.keys()];
    const combo = await shop.createCombo(1200, STOCK);
    const gone = new Map<string, number>(); // left the building
    const reserved = new Map<string, number>();
    const add = (map: Map<string, number>, key: string, amount: number) =>
      map.set(key, (map.get(key) ?? 0) + amount);

    const truths: Truth[] = [];
    const money = { cod: 0, advance: 0, refund: 0, courier: 0 };
    const played = new Map<string, number>();
    const courier = shop.simulatePathao();

    const stories = [
      "open",
      "cancelled",
      "on the way",
      "delivered and paid",
      "partly accepted",
      "returned and restocked",
      "delivery failed",
      "refunded",
      "exchanged",
      "courier delivered",
      "courier returned",
      "website order",
    ] as const;

    for (let index = 0; index < STORIES; index += 1) {
      const story =
        index < stories.length
          ? stories[index]!
          : stories[int(0, stories.length - 1)]!;
      add(played, story, 1);
      const pool = [...variants];
      const lines = Array.from({ length: int(1, 3) }, () => ({
        variantId: pool.splice(int(0, pool.length - 1), 1)[0]!,
        // A partial delivery needs something left to refuse.
        quantity: int(story === "partly accepted" ? 2 : 1, 4),
      }));
      const merchandise = lines.reduce(
        (sum, line) => sum + prices.get(line.variantId)! * line.quantity,
        0,
      );
      const units = new Map(
        lines.map((line) => [line.variantId, line.quantity] as const),
      );
      const withCombo =
        !["partly accepted", "website order"].includes(story) &&
        random() < 0.25;
      const choice = combo.choices[int(0, 1)]!;
      if (withCombo)
        for (const { variantId } of choice) add(units, variantId, 1);
      // Delivery inside Dhaka is 80 taka unless staff waive it.
      const free = story !== "website order" && random() < 0.2;
      const discount =
        story !== "website order" && random() < 0.4
          ? int(1, Math.floor(merchandise * 0.4))
          : 0;
      const total =
        merchandise +
        (withCombo ? combo.priceBdt : 0) +
        (free ? 0 : 80) -
        discount;
      const wantsAdvance = story !== "website order" && random() < 0.3;
      const advance = wantsAdvance ? int(1, Math.floor(total / 4)) : 0;

      let id: string;
      if (story === "website order") {
        const order = await shop.websiteOrder(lines);
        id = order.id;
        expect(order.totalBdt).toBe(total);
      } else {
        const order = await shop.manualOrder(lines, {
          discount,
          freeDelivery: free,
          advance: () => advance,
          combos: withCombo
            ? [
                {
                  lineId: randomUUID(),
                  productId: combo.productId,
                  comboRevision: 1,
                  quantity: 1,
                  selections: choice.map(({ componentId, variantId }) => ({
                    componentId,
                    variantId,
                  })),
                },
              ]
            : [],
        });
        id = order.id;
        expect(order.totalBdt).toBe(total);
      }
      money.advance += advance;
      const day = await shop.backdate(id, int(0, 88 * 86_400));
      const truth: Truth = {
        day,
        value: total,
        units,
        state: "awaiting_dispatch",
        cancelled: false,
      };
      truths.push(truth);
      const leave = () => units.forEach((count, key) => add(gone, key, count));
      const lost = () => {
        truth.value = 0;
        truth.units = new Map();
      };
      const collect = async (amount: number) => {
        await shop.recordCod(id, amount);
        money.cod += amount;
      };

      const deliver = async () => {
        expect(await shop.recordOutcome(id, "delivered", lines)).toBe(201);
        await shop.acceptCombos(id);
      };

      switch (story) {
        case "website order":
          truth.state = "not_started";
          units.forEach((count, key) => add(reserved, key, count));
          break;
        case "open":
          units.forEach((count, key) => add(reserved, key, count));
          break;
        case "cancelled":
          await shop.cancel(id);
          truth.cancelled = true;
          truth.state = "cancelled";
          lost();
          break;
        case "on the way":
          await shop.handOver(id, "manual");
          truth.state = "dispatched";
          leave();
          break;
        case "delivered and paid":
          await shop.handOver(id, "manual");
          await deliver();
          await collect(total - advance);
          truth.state = "delivered";
          leave();
          break;
        case "partly accepted": {
          // Keeps one of the first item; discount is shared pro rata.
          const keptPrice = prices.get(lines[0]!.variantId)!;
          await shop.handOver(id, "manual");
          expect(
            await shop.recordOutcome(id, "partially_delivered", [
              { variantId: lines[0]!.variantId, quantity: 1 },
            ]),
          ).toBe(201);
          const owed =
            keptPrice +
            (free ? 0 : 80) -
            Math.round((discount * keptPrice) / merchandise);
          // The shop holds at least the advance until it refunds some of it.
          truth.value = Math.max(owed, advance);
          if (owed > advance) await collect(owed - advance);
          truth.state = "partially_delivered";
          leave();
          break;
        }
        case "returned and restocked":
          await shop.handOver(id, "manual");
          await shop.recordOutcome(id, "returned");
          await shop.recordInspectedReturn(
            id,
            [...units].map(([variantId, quantity]) => ({
              variantId,
              quantity,
            })),
          );
          await shop.orders.restock(id, shop.staff.id, {
            items: [...units].map(([variantId, quantity]) => ({
              variantId,
              quantity,
            })),
            expectedRestockedQuantity: 0,
          });
          truth.state = "returned";
          lost();
          break;
        case "delivery failed":
          await shop.handOver(id, "manual");
          await shop.recordOutcome(id, "delivery_failed");
          truth.state = "delivery_failed";
          leave();
          lost();
          break;
        case "refunded": {
          await shop.handOver(id, "manual");
          await deliver();
          await collect(total - advance);
          const refund = int(1, total);
          await shop.recordInspectedReturn(
            id,
            lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
            "refund_only",
          );
          await shop.recordPayment(id, "refund", refund, advance > 0 ? 1 : 0);
          money.refund += refund;
          truth.value -= SABOTAGE ? 0 : refund;
          truth.state = "delivered";
          leave();
          break;
        }
        case "exchanged": {
          await shop.handOver(id, "manual");
          await deliver();
          await collect(total - advance);
          truth.state = "delivered";
          leave();
          // Swapped for another item: credit moves across, no cash moves.
          const replacement = variants[int(0, variants.length - 1)]!;
          const nextTotal = prices.get(replacement)! + 80;
          const credit = int(1, Math.min(total, nextTotal));
          await shop.recordInspectedReturn(
            id,
            lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
            "exchange",
          );
          const next = await shop.manualOrder(
            [{ variantId: replacement, quantity: 1 }],
            { exchange: { orderId: id, creditBdt: credit } },
          );
          expect((await shop.orderRow(next.id)).codAmountDueBdt).toBe(
            nextTotal - credit,
          );
          truth.value -= credit;
          truths.push({
            day: await shop.backdate(next.id, int(0, 88 * 86_400)),
            value: nextTotal,
            units: new Map([[replacement, 1]]),
            state: "awaiting_dispatch",
            cancelled: false,
          });
          add(reserved, replacement, 1);
          break;
        }
        case "courier delivered":
        case "courier returned": {
          await shop.book(id, courier);
          await shop.syncCourier(id, courier, "picked");
          leave();
          if (story === "courier delivered") {
            const amount = total - advance;
            expect(
              await shop.deliverWebhook(
                id,
                courier,
                "order.delivered",
                "delivered",
                amount,
              ),
            ).toEqual(["verified", null]);
            money.courier += amount;
            truth.state = "delivered";
          } else {
            await shop.syncCourier(id, courier, "returned-to-merchant");
            truth.state = "returned";
            lost();
          }
        }
      }
    }

    const sum = (list: Truth[], pick: (truth: Truth) => number) =>
      list.reduce((total, truth) => total + pick(truth), 0);
    const count = (list: Truth[], ...states: string[]) =>
      list.filter(({ state: at }) => states.includes(at)).length;

    const overview = await shop.overview();
    expect(overview.summary).toMatchObject({
      ordersPlaced: truths.length,
      cancelledOrders: truths.filter(({ cancelled }) => cancelled).length,
      orderValueBdt: sum(truths, ({ value }) => value),
      codReconciledBdt: money.cod,
      advanceReceivedBdt: money.advance,
      refundedBdt: money.refund,
      pathaoCollectedBdt: money.courier,
    });
    expect(overview.operations).toMatchObject({
      delivered: count(truths, "delivered"),
      returned: count(truths, "returned"),
      inDelivery: count(truths, "dispatched"),
      awaitingDispatch: count(truths, "awaiting_dispatch"),
      awaitingStaffAction: count(truths, "not_started"),
      deliveryOutcomeOrders: count(
        truths,
        "partially_delivered",
        "delivery_failed",
      ),
      collectionDiscrepancies: 0,
    });

    const unitsSold = new Map<string, number>();
    for (const { units } of truths)
      units.forEach((quantity, key) => add(unitsSold, key, quantity));
    expect(
      overview.topProducts.map(({ orderedUnits }) => orderedUnits),
    ).toEqual([...unitsSold.values()].sort((a, b) => b - a).slice(0, 5));

    const report = await shop.reporting.getDailySummary({
      from: overview.from,
      to: overview.through,
    });
    for (const [index, day] of overview.daily.entries()) {
      const orders = truths.filter((truth) => truth.day === day.date);
      const value = sum(orders, (truth) => truth.value);
      expect(day).toMatchObject({
        ordersPlaced: orders.length,
        orderValueBdt: value,
      });
      expect(report.days[index]).toMatchObject({
        date: day.date,
        totalOrders: orders.length,
        grossValueBdt: value,
        delivered: count(orders, "delivered", "partially_delivered"),
        returned: count(orders, "returned"),
      });
    }

    for (const variantId of new Set([...gone.keys(), ...reserved.keys()])) {
      expect(await shop.stock(variantId)).toEqual({
        onHand: STOCK - (gone.get(variantId) ?? 0),
        reserved: reserved.get(variantId) ?? 0,
      });
    }
    console.log(
      `seed ${SEED}: ${truths.length} orders matched`,
      Object.fromEntries(played),
    );
  },
);
