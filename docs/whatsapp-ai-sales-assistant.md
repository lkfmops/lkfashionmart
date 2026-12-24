# LKFM WhatsApp AI Sales Assistant

Status: **planned, not built and not enabled** (2026-12-24).
Connection foundation: see [whatsapp-coexistence.md](./whatsapp-coexistence.md).

This document is the source of truth for the WhatsApp AI feature. Update it
in the same PR as any AI behaviour, prompt, training, tool, or rollout change.
Do not describe the AI as live until the rollout gates below are met and
verified on a real connected number.

## Goal

A human-like **sales and order-taking assistant** for LK Fashion Mart on
WhatsApp — not a generic FAQ bot and not a menu tree.

It should hold a natural Bangla / Banglish / English conversation, understand
what the customer wants, answer from live store data, help choose size/colour,
collect the details needed for a cash-on-delivery (COD) order, create the
order in the existing order system, and hand over to staff whenever a human
should take over.

Illustrative flow only — every price, stock, size, and delivery figure in a
real reply must come from the database at reply time, never from this doc,
the prompt, or model memory:

> Customer: Pink Bow set ta 5-6 years hobe? dam koto?
> AI: Hobe apu, 5-6 years available ache. Dam ৳<live price>. Delivery shoho
> order korte chaile naam, full address ar phone number ta din.
> Customer: <name, address, phone>
> AI: Dhonnobad. <product, size> — product ৳<live price> + delivery
> ৳<live tariff> = mot ৳<live total>, cash on delivery. Confirm korbo?
> Customer: Ha confirm
> AI: Order confirm hoyeche. Order number <real order id>. Delivery te
> <live estimate> lagte pare.

## Current state (2026-12-24)

- Built and deployed: WhatsApp Coexistence foundation — webhook ingest,
  admin inbox at `/admin/whatsapp`, staff-phone echo detection with AI
  auto-pause, Embedded Signup connect flow, encrypted token storage,
  contacts/history sync request. Inert until a number is connected.
- Meta app "LK Fashion Mart" created (App ID 1689320932929064), WhatsApp use
  case, Tech Provider path confirmed, basic settings saved, unpublished.
- Blocked: Business Verification — trade licence/documents not ready yet.
  App Review, Embedded Signup configuration, webhook subscription, WABA
  payment method, and number connection all wait behind verification.
- Not built: the AI itself. No model call, prompt, training set, or
  auto-reply exists in the codebase yet. AI work starts only after the
  connection is verified end to end on a secondary test number, then the
  main public number.

## Non-negotiable rules

1. **Data-driven only.** Price, compare-at price, stock, sizes, colours,
   fabric/GSM, delivery charge/estimate, COD terms, refund policy, order
   status, and tracking come from the server/database/admin settings through
   tools (below). The model must never invent, remember, or hardcode a
   business fact. If a tool returns nothing, the AI says it will check /
   escalates — it does not guess.
2. **Selling price only in chat.** No per-piece pricing and no crossed-out
   "was" price in WhatsApp replies, matching the social-post rule.
3. **Human always wins.** A staff reply from the WhatsApp Business app
   (echo) or from the admin inbox pauses AI for that conversation (24h,
   already implemented); staff can resume manually. The AI never talks over
   a human.
4. **Escalate, don't improvise.** Complaints, refunds/exchanges beyond the
   published policy, payment disputes, damaged/defective claims, angry
   customers, low confidence, or anything outside catalogue/orders/policies
   go to a human with a short summary. The AI never promises a refund,
   discount, delivery exception, or delivery date the system did not give.
5. **Meta policy.** Free-form AI replies only inside the 24-hour service
   window. Outside it, approved utility templates only (order confirmation,
   shipped/tracking, delivery attempt, COD reminder, review request).
   Marketing only with explicit opt-in; STOP/opt-out honoured in code
   (already implemented). No unofficial WhatsApp Web/Baileys automation.
6. **Privacy.** Customer names, phone numbers, and addresses are order data:
   never put them in prompts sent for training examples, logs beyond the
   existing audit trail, or any third-party dataset. Training examples are
   anonymised before use (below).

## How it talks like a human

Tone is trained, not wished into existence:

- Mirror the customer's language: Bangla script → Bangla script, Banglish →
  Banglish, English → English. Short messages, one question at a time, no
  robotic menus ("Press 1 for…"), no repeating the customer's full question
  back, no over-formal corporate phrasing.
- Sales behaviour, in order: understand intent → confirm product/size/colour
  from live data → answer the actual question first → remove the buying
  blocker (size help, delivery charge, COD) → ask for order details →
  summarise and get explicit confirmation before creating the order.
- Size help uses the admin size guide only; if garment measurements are not
  confirmed in admin, the AI does not invent them.
- It remembers conversation context (product discussed, size chosen, details
  already given) and never asks twice for the same detail.

## Training pipeline

"Training" here means curated examples + retrieval + feedback, versioned in
this repo — not fine-tuning on raw customer chats.

1. **Collect.** After Coexistence history sync (up to 180 days, requested
   once within 24h of onboarding) and from the admin inbox going forward,
   export real conversations where staff handled the customer well.
2. **Anonymise and clean.** Strip names, phone numbers, addresses, order IDs.
   Keep the customer's wording (including Banglish spelling) and the staff
   reply. Remove chats with wrong prices/old offers so stale facts never
   teach the model.
3. **Label.** Tag each example: intent (price, size, stock, delivery, order,
   tracking, complaint…), outcome (ordered / not / escalated), and the tool
   facts the reply depended on. Gold examples = replies that led to a
   confirmed order with no correction.
4. **Knowledge retrieval (RAG).** Product/policy answers are retrieved from
   the live catalogue and admin settings at reply time via tools, not baked
   into a static knowledge file. The prompt holds only voice, behaviour, and
   rules — never prices or stock.
5. **Prompt versioning.** System prompt and few-shot examples live in the
   repo (proposed: `apps/api/src/whatsapp/ai/`), reviewed in PRs like code.
   Every prompt change bumps a version recorded on each AI reply for audit.
6. **Feedback loop.** In the admin inbox, staff can mark an AI reply
   good / corrected / wrong. Corrections become new labelled examples.
   Review the queue weekly at first; a repeated correction must become a
   prompt/example/tool fix, not a one-off edit.
7. **Evaluation before release.** A fixed eval set of anonymised real
   conversations (including tricky Banglish, size confusion, out-of-stock,
   complaint, and STOP cases) must pass: zero invented facts, correct tool
   use, correct escalation, natural tone. No prompt/model change ships
   without re-running it.

## Architecture (to build, phase 2)

```text
WhatsApp webhook (existing ingest)
  -> conversation state + AI pause check (existing)
  -> AI service: intent + context -> tool calls -> draft reply
  -> guardrail check (facts match tool output, window/opt-out, escalation)
  -> send via Cloud API, store reply + prompt version + tool trace
```

Tools the model may call — each reads/writes the existing system, nothing is
duplicated or hardcoded:

| Tool | Source of truth |
| --- | --- |
| `search_products` / `get_product` | Catalogue API (title, selling price, images, slug) |
| `get_variant_stock` | Inventory (size/colour availability) |
| `get_size_guide` | Admin size guide |
| `delivery_quote` | Admin delivery tariff (zone charge + estimate) |
| `create_draft_order` / `confirm_order` | Existing order system; explicit customer confirmation required; idempotent per conversation |
| `get_order_status` | Orders + Pathao tracking |
| `escalate_to_human` | Admin inbox assignment + AI pause |

Admin controls to build with it: AI on/off per number, suggest-only mode,
pause/resume per conversation (exists), training/feedback queue, reply audit
(prompt version, tools called, facts used), and metrics (below).

Model choice is an implementation decision to record here when made
(provider, model, cost per conversation, data-retention terms). Customer
message content sent to any model provider must be covered by the privacy
policy before enabling auto-reply.

## Rollout gates

Enable in stages; do not skip a stage because it "looks fine":

1. **Suggest-only.** AI drafts replies in the admin inbox; staff send/edit.
   Gate: staff accept rate and correction reasons reviewed; zero invented
   facts in accepted drafts.
2. **FAQ auto-reply.** Price/size/stock/delivery/COD questions only, inside
   the service window, secondary number first, then main number.
   Gate: eval set green, wrong-fact rate zero, escalation works.
3. **Order-taking.** Collect details, summarise, confirm, create COD order.
   Gate: test orders end to end (create → confirm → Pathao → tracking
   template), duplicate-order protection verified.
4. **Utility notifications.** Order/shipping/delivery templates from order
   events. Marketing remains opt-in only and is a separate decision.

Kill switch: one admin toggle stops all AI sending immediately, leaving the
human inbox and WhatsApp Business app fully working.

## Metrics

Track per week: conversations handled, auto-reply rate, staff correction
rate, escalation rate and reasons, orders created via WhatsApp, conversion
from AI-handled chats, wrong-fact incidents (target zero), first-response
time, and template cost. Review alongside the feedback queue; record
decisions in this doc.

## Open decisions

- Trade licence / Business Verification documents (blocks everything Meta).
- Model provider + budget, and privacy-policy update for AI processing.
- Which staff own the feedback queue and escalation inbox, and response SLA.
- Whether AI may confirm orders directly or staff confirm every AI order
  first (start with staff confirmation if order quality is unproven).
