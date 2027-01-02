"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "./auth-client";

/**
 * Account security (P2-11): TOTP two-factor enrollment. Staff should
 * enroll; enforcement is an owner decision after enrollment.
 */
export function SecurityPanel() {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<string>) {
    setPending(true);
    setMessage(null);
    try {
      setMessage(await action());
    } catch {
      setMessage("Could not update two-factor settings. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="security-heading" className="grid gap-3">
      <h3 className="font-semibold" id="security-heading">
        Two-factor authentication
      </h3>
      <p className="text-sm text-muted-foreground">
        Protect this account with an authenticator app code at sign-in.
      </p>
      <Input
        autoComplete="current-password"
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Current password"
        type="password"
        value={password}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending || !password}
          onClick={() =>
            run(async () => {
              const result = await authClient.twoFactor.enable({ password });
              if (result.error) {
                return result.error.message ?? "Could not enable two-factor.";
              }
              if (result.data && "totpURI" in result.data) {
                setTotpUri(result.data.totpURI);
                setBackupCodes(result.data.backupCodes);
              }
              return "Scan the setup link with your authenticator app, save the backup codes, then enter a code to confirm.";
            })
          }
          type="button"
          variant="outline"
        >
          Enable two-factor
        </Button>
        <Button
          disabled={pending || !password}
          onClick={() =>
            run(async () => {
              const result = await authClient.twoFactor.disable({ password });
              return result.error
                ? (result.error.message ?? "Could not disable two-factor.")
                : "Two-factor authentication disabled.";
            })
          }
          type="button"
          variant="ghost"
        >
          Disable
        </Button>
      </div>
      {totpUri ? (
        <p className="break-all text-xs text-muted-foreground">{totpUri}</p>
      ) : null}
      {backupCodes.length > 0 ? (
        <p className="break-all text-xs">
          Backup codes: {backupCodes.join(", ")}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Input
          inputMode="numeric"
          onChange={(event) => setCode(event.target.value)}
          placeholder="Authenticator code"
          value={code}
        />
        <Button
          disabled={pending || code.trim().length < 6}
          onClick={() =>
            run(async () => {
              const result = await authClient.twoFactor.verifyTotp({
                code: code.trim(),
              });
              return result.error
                ? (result.error.message ?? "Code not accepted.")
                : "Two-factor authentication is active.";
            })
          }
          type="button"
        >
          Confirm code
        </Button>
      </div>
      {message ? <p className="text-sm">{message}</p> : null}
    </section>
  );
}
