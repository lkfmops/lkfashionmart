# Returns & inspection

Audit 2027-01-02 P2-9. A return is recorded when goods physically come
back (items, courier consignment ref if any, reason), then inspected
with an outcome: restockable, refund_only, exchange, or rejected, plus
the condition found.

Gates enforced in the API:

- Restock is capped at inspected-restockable quantities minus already
  restocked. No inspection, no restock.
- A return refund or exchange credit requires an inspected return whose
  outcome allows money back. Advance refunds (before delivery) are not
  gated.
- Inspection is one-shot per return parcel; a new parcel is a new return.

Staff flow: order detail → Returns & inspection → Record returned
parcel → enter condition → choose outcome → then restock/refund as usual.
