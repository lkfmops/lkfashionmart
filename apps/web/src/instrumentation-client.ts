import { z } from "zod";

// Runs in the browser before the app becomes interactive.
//
// Zod probes whether `new Function` is allowed so it can compile faster
// object parsers. The storefront's Content Security Policy forbids eval, so
// every page load reported a script-src "eval" violation even though Zod
// catches the error. `jitless` skips the probe (and the compiled parsers,
// which the CSP would block anyway), keeping CSP reports meaningful.
z.config({ jitless: true });
