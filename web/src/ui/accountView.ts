// The account view: link an e-mail or Google, sign in elsewhere, sign out, delete data.

import type { Account } from "../remote";
import { byId } from "./dom";
import { reportError, showStatus } from "./status";

export interface AccountActions {
  linkEmail(email: string): Promise<void>;
  linkGoogle(): Promise<void>;
  signInEmail(email: string): Promise<void>;
  signInGoogle(): Promise<void>;
  signOut(): Promise<void>;
  deleteData(): Promise<void>;
}

/** Draws the view. remote is false when the app runs without Supabase. */
export function renderAccount(remote: boolean, account: Account | null): void {
  const state = byId("account-state", HTMLParagraphElement);
  byId("account-local", HTMLDivElement).hidden = remote;
  byId("account-anon", HTMLDivElement).hidden = !remote || account?.anonymous !== true;
  byId("account-user", HTMLDivElement).hidden = !remote || account === null || account.anonymous;
  byId("account-delete", HTMLDivElement).hidden = !remote || account === null;
  if (!remote) state.textContent = "Hraješ bez účtu.";
  else if (account === null) state.textContent = "Přihlašuji…";
  else if (account.anonymous) state.textContent = "Hraješ anonymně. Postup je uložený na serveru pro toto zařízení.";
  else state.textContent = `Přihlášen jako ${account.email ?? "uživatel bez e-mailu"}.`;
}

function run(task: () => Promise<void>, done?: string): void {
  task().then(
    () => {
      if (done !== undefined) showStatus(done);
    },
    (err: unknown) => {
      reportError(err);
    },
  );
}

function onEmailForm(formId: string, inputId: string, action: (email: string) => Promise<void>, done: string): void {
  byId(formId, HTMLFormElement).addEventListener("submit", (ev) => {
    ev.preventDefault();
    const email = byId(inputId, HTMLInputElement).value.trim();
    if (email !== "") run(() => action(email), done);
  });
}

export function setupAccount(actions: AccountActions): void {
  onEmailForm(
    "link-email-form",
    "link-email",
    (e) => actions.linkEmail(e),
    "Poslali jsme ti e-mail. Potvrď ho odkazem a účet bude uložený.",
  );
  onEmailForm(
    "signin-email-form",
    "signin-email",
    (e) => actions.signInEmail(e),
    "Poslali jsme ti přihlašovací odkaz. Otevři ho v tomto prohlížeči.",
  );
  byId("link-google", HTMLButtonElement).addEventListener("click", () => {
    run(() => actions.linkGoogle());
  });
  byId("signin-google", HTMLButtonElement).addEventListener("click", () => {
    run(() => actions.signInGoogle());
  });
  byId("signout", HTMLButtonElement).addEventListener("click", () => {
    run(() => actions.signOut());
  });
  byId("delete-data", HTMLButtonElement).addEventListener("click", () => {
    if (window.confirm("Opravdu smazat účet a všechny tipy? Nejde to vrátit.")) run(() => actions.deleteData());
  });
}
