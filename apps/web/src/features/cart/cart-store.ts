import { createStore } from "zustand/vanilla";
import {
  CART_CURRENCY,
  type Cart,
  type CartMergeResult,
  type CartAddComboInput,
} from "@lkfashionmart/contracts";
import {
  cartItem,
  sendEcommerceEvent,
} from "@/features/analytics/gtm-ecommerce";
import {
  CartRequestError,
  fetchCart,
  addCartCombo as addCartComboRequest,
  clearCart as clearCartRequest,
  mergeGuestCart,
  removeCartLine,
  removeCartCombo,
  setCartLine,
  setCartCombo,
} from "./cart-client";

type CartComboLine = Cart["combos"][number];

function comboEcommerceItem(line: CartComboLine, quantity: number) {
  return {
    item_id: line.productId,
    item_name: line.name,
    item_variant: line.selections
      .map(({ color, sizeLabel }) => `${color} / ${sizeLabel}`)
      .join(", "),
    price: line.unitPriceBdt,
    quantity,
  };
}

const EMPTY_CART: Cart = {
  schemaVersion: 1,
  currency: CART_CURRENCY,
  revision: 0,
  lines: [],
  combos: [],
};

export type CartStore = {
  cart: Cart;
  isReady: boolean;
  isLoading: boolean;
  isMutating: boolean;
  error: string | null;
  errorCode: string | null;
  refresh: () => Promise<void>;
  clear: () => Promise<boolean>;
  setLine: (variantId: string, quantity: number) => Promise<boolean>;
  removeLine: (variantId: string) => Promise<boolean>;
  addCombo: (input: Omit<CartAddComboInput, "revision">) => Promise<boolean>;
  setComboQuantity: (lineId: string, quantity: number) => Promise<boolean>;
  removeCombo: (lineId: string) => Promise<boolean>;
  merge: () => Promise<CartMergeResult>;
  replaceCart: (cart: Cart) => void;
};

export function createCartStore() {
  return createStore<CartStore>()((set, get) => ({
    cart: EMPTY_CART,
    isReady: false,
    isLoading: false,
    isMutating: false,
    error: null,
    errorCode: null,
    replaceCart: (cart) =>
      set({ cart, isReady: true, error: null, errorCode: null }),
    refresh: async () => {
      set({ isLoading: true, error: null, errorCode: null });
      try {
        const cart = await fetchCart();
        set({ cart, isReady: true, error: null, errorCode: null });
      } catch (error) {
        set({
          error: getErrorMessage(error),
          errorCode: getErrorCode(error),
        });
      } finally {
        set({ isLoading: false });
      }
    },
    clear: async () => {
      const previous = get().cart;
      set({ isMutating: true, error: null, errorCode: null });
      try {
        const cart = await clearCartRequest();
        set({ cart, isReady: true, error: null, errorCode: null });
        if (previous.lines.length || previous.combos.length) {
          sendEcommerceEvent("remove_from_cart", {
            currency: previous.currency,
            value:
              previous.lines.reduce(
                (total, line) =>
                  total + line.product.unitPriceBdt * line.quantity,
                0,
              ) +
              previous.combos.reduce(
                (total, combo) => total + combo.unitPriceBdt * combo.quantity,
                0,
              ),
            items: [
              ...previous.lines.map((line) => cartItem(line)),
              ...previous.combos.map((combo) =>
                comboEcommerceItem(combo, combo.quantity),
              ),
            ],
          });
        }
        return true;
      } catch (error) {
        set({
          error: getErrorMessage(error),
          errorCode: getErrorCode(error),
        });
        return false;
      } finally {
        set({ isMutating: false });
      }
    },
    setLine: async (variantId, quantity) => {
      if (!get().isReady) await get().refresh();
      if (get().error && !get().isReady) return false;
      const previousLine = get().cart.lines.find(
        (line) => line.variantId === variantId,
      );
      const previousQuantity = previousLine?.quantity ?? 0;
      set({ isMutating: true, error: null });
      try {
        const cart = await setCartLine(
          variantId,
          quantity,
          get().cart.revision,
        );
        set({ cart, isReady: true, error: null, errorCode: null });
        const currentLine = cart.lines.find(
          (line) => line.variantId === variantId,
        );
        if (currentLine && quantity > previousQuantity) {
          const delta = quantity - previousQuantity;
          sendEcommerceEvent("add_to_cart", {
            currency: cart.currency,
            value: currentLine.product.unitPriceBdt * delta,
            items: [cartItem(currentLine, delta)],
          });
        } else if (previousLine && quantity < previousQuantity) {
          const delta = previousQuantity - quantity;
          sendEcommerceEvent("remove_from_cart", {
            currency: cart.currency,
            value: previousLine.product.unitPriceBdt * delta,
            items: [cartItem(previousLine, delta)],
          });
        }
        return true;
      } catch (error) {
        set({
          error: getErrorMessage(error),
          errorCode: getErrorCode(error),
        });
        if (
          error instanceof CartRequestError &&
          error.errorCode === "CART_REVISION_CONFLICT"
        ) {
          await get().refresh();
          set({
            error: getErrorMessage(error),
            errorCode: getErrorCode(error),
          });
        }
        return false;
      } finally {
        set({ isMutating: false });
      }
    },
    removeLine: async (variantId) => {
      if (!get().isReady) await get().refresh();
      if (get().error && !get().isReady) return false;
      const previousLine = get().cart.lines.find(
        (line) => line.variantId === variantId,
      );
      set({ isMutating: true, error: null });
      try {
        const cart = await removeCartLine(variantId, get().cart.revision);
        set({ cart, isReady: true, error: null, errorCode: null });
        if (previousLine) {
          sendEcommerceEvent("remove_from_cart", {
            currency: cart.currency,
            value: previousLine.product.unitPriceBdt * previousLine.quantity,
            items: [cartItem(previousLine)],
          });
        }
        return true;
      } catch (error) {
        set({
          error: getErrorMessage(error),
          errorCode: getErrorCode(error),
        });
        if (
          error instanceof CartRequestError &&
          error.errorCode === "CART_REVISION_CONFLICT"
        ) {
          await get().refresh();
          set({
            error: getErrorMessage(error),
            errorCode: getErrorCode(error),
          });
        }
        return false;
      } finally {
        set({ isMutating: false });
      }
    },
    addCombo: async (input) => {
      if (!get().isReady) await get().refresh();
      if (get().error && !get().isReady) return false;
      set({ isMutating: true, error: null, errorCode: null });
      try {
        const cart = await addCartComboRequest({
          ...input,
          revision: get().cart.revision,
        });
        set({ cart, isReady: true, error: null, errorCode: null });
        const line = cart.combos.find(
          (combo) =>
            combo.productId === input.productId &&
            combo.comboRevision === input.comboRevision &&
            combo.selections.length === input.selections.length &&
            combo.selections.every(
              (selection, index) =>
                input.selections[index]?.componentId ===
                  selection.componentId &&
                input.selections[index]?.variantId === selection.variantId,
            ),
        );
        if (line) {
          sendEcommerceEvent("add_to_cart", {
            currency: cart.currency,
            value: line.unitPriceBdt * input.quantity,
            items: [comboEcommerceItem(line, input.quantity)],
          });
        }
        return true;
      } catch (error) {
        set({
          error: getErrorMessage(error),
          errorCode: getErrorCode(error),
        });
        if (
          error instanceof CartRequestError &&
          error.errorCode === "CART_REVISION_CONFLICT"
        ) {
          await get().refresh();
          set({
            error: getErrorMessage(error),
            errorCode: getErrorCode(error),
          });
        }
        return false;
      } finally {
        set({ isMutating: false });
      }
    },
    setComboQuantity: async (lineId, quantity) => {
      if (!get().isReady) await get().refresh();
      if (get().error && !get().isReady) return false;
      const previousLine = get().cart.combos.find(
        (combo) => combo.lineId === lineId,
      );
      set({ isMutating: true, error: null, errorCode: null });
      try {
        const cart = await setCartCombo(lineId, quantity, get().cart.revision);
        set({ cart, isReady: true, error: null, errorCode: null });
        if (previousLine && quantity !== previousLine.quantity) {
          const delta = Math.abs(quantity - previousLine.quantity);
          sendEcommerceEvent(
            quantity > previousLine.quantity
              ? "add_to_cart"
              : "remove_from_cart",
            {
              currency: cart.currency,
              value: previousLine.unitPriceBdt * delta,
              items: [comboEcommerceItem(previousLine, delta)],
            },
          );
        }
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error), errorCode: getErrorCode(error) });
        if (
          error instanceof CartRequestError &&
          error.errorCode === "CART_REVISION_CONFLICT"
        ) {
          await get().refresh();
          set({
            error: getErrorMessage(error),
            errorCode: getErrorCode(error),
          });
        }
        return false;
      } finally {
        set({ isMutating: false });
      }
    },
    removeCombo: async (lineId) => {
      if (!get().isReady) await get().refresh();
      if (get().error && !get().isReady) return false;
      const previousLine = get().cart.combos.find(
        (combo) => combo.lineId === lineId,
      );
      set({ isMutating: true, error: null, errorCode: null });
      try {
        const cart = await removeCartCombo(lineId, get().cart.revision);
        set({ cart, isReady: true, error: null, errorCode: null });
        if (previousLine) {
          sendEcommerceEvent("remove_from_cart", {
            currency: cart.currency,
            value: previousLine.unitPriceBdt * previousLine.quantity,
            items: [comboEcommerceItem(previousLine, previousLine.quantity)],
          });
        }
        return true;
      } catch (error) {
        set({ error: getErrorMessage(error), errorCode: getErrorCode(error) });
        if (
          error instanceof CartRequestError &&
          error.errorCode === "CART_REVISION_CONFLICT"
        ) {
          await get().refresh();
          set({
            error: getErrorMessage(error),
            errorCode: getErrorCode(error),
          });
        }
        return false;
      } finally {
        set({ isMutating: false });
      }
    },
    merge: async () => {
      set({ isMutating: true, error: null });
      try {
        const result = await mergeGuestCart();
        set({
          cart: result.cart,
          isReady: true,
          error: null,
          errorCode: null,
        });
        return result;
      } catch (error) {
        set({
          error: getErrorMessage(error),
          errorCode: getErrorCode(error),
        });
        throw error;
      } finally {
        set({ isMutating: false });
      }
    },
  }));
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The cart request could not be completed.";
}

function getErrorCode(error: unknown): string | null {
  return error instanceof CartRequestError ? (error.errorCode ?? null) : null;
}
