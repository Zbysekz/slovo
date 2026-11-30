// Player accounts and saved progress in Supabase. The browser talks to Supabase directly;
// row level security on the server keeps each player to their own rows.

import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { Database } from "./db-types";
import { type GameStats, parseGameStats, parseRanking, type Ranking } from "./players";
import { type GameProgress, parseGuesses } from "./progress";

export interface RemoteConfig {
  url: string;
  publishableKey: string;
  /** Where e-mail links and Google send the player back to. */
  redirectTo: string;
}

export interface Account {
  id: string;
  anonymous: boolean;
  email: string | null;
}

/** Enough rows for years of play; a player who plays more loses only old rows from sync. */
const MAX_ROWS = 5000;

function toAccount(user: User): Account {
  return { id: user.id, anonymous: user.is_anonymous === true, email: user.email ?? null };
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`${what}: ${error.message}`);
}

export class Remote {
  private readonly client: SupabaseClient<Database>;

  constructor(private readonly cfg: RemoteConfig) {
    this.client = createClient<Database>(cfg.url, cfg.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    });
  }

  /** The signed-in account. Signs in anonymously when there is no session yet. */
  async ensureAccount(captchaToken: () => Promise<string | undefined>): Promise<Account> {
    const { data, error } = await this.client.auth.getSession();
    if (error) fail("Načtení přihlášení selhalo", error);
    if (data.session) return toAccount(data.session.user);
    const token = await captchaToken();
    const res = await this.client.auth.signInAnonymously(token === undefined ? undefined : { options: { captchaToken: token } });
    if (res.error) fail("Anonymní přihlášení selhalo", res.error);
    if (!res.data.user) throw new Error("Anonymní přihlášení nevrátilo uživatele.");
    return toAccount(res.data.user);
  }

  /** Calls back when the player signs in or out, for example after an e-mail link. */
  onAccountChange(cb: (account: Account | null) => void): void {
    this.client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "SIGNED_OUT") {
        cb(session ? toAccount(session.user) : null);
      }
    });
  }

  async loadGames(): Promise<GameProgress[]> {
    const { data, error } = await this.client
      .from("progress")
      .select("game, guesses, solved_at, gave_up_at")
      .order("updated_at", { ascending: false })
      .limit(MAX_ROWS);
    if (error) fail("Načtení postupu selhalo", error);
    return data.map((row) => ({
      game: row.game,
      guesses: parseGuesses(row.guesses),
      solvedAt: row.solved_at,
      gaveUpAt: row.gave_up_at,
    }));
  }

  async saveGame(accountId: string, p: GameProgress): Promise<void> {
    const { error } = await this.client.from("progress").upsert(
      {
        user_id: accountId,
        game: p.game,
        guesses: p.guesses.map((g) => ({ w: g.w, r: g.r, t: g.t })),
        solved_at: p.solvedAt,
        gave_up_at: p.gaveUpAt,
      },
      { onConflict: "user_id,game" },
    );
    if (error) fail("Uložení postupu selhalo", error);
  }

  /** The player's nickname, or null when none is set. */
  async getNickname(): Promise<string | null> {
    const { data, error } = await this.client.from("profiles").select("nickname").maybeSingle();
    if (error) fail("Načtení přezdívky selhalo", error);
    return data?.nickname ?? null;
  }

  async setNickname(accountId: string, nickname: string): Promise<void> {
    const { error } = await this.client
      .from("profiles")
      .upsert({ user_id: accountId, nickname }, { onConflict: "user_id" });
    // 23505: another player has this nickname (unique index on lower(nickname)).
    if (error?.code === "23505") throw new Error("Tuhle přezdívku už má někdo jiný. Zkus jinou.");
    if (error) fail("Uložení přezdívky selhalo", error);
  }

  /** Totals and the top 10 of all players in one game. */
  async gameStats(game: string): Promise<GameStats> {
    const { data, error } = await this.client.rpc("game_stats", { p_game: game });
    if (error) fail("Načtení statistiky hráčů selhalo", error);
    return parseGameStats(data);
  }

  /** Players by the number of solved words. */
  async playerRanking(): Promise<Ranking> {
    const { data, error } = await this.client.rpc("player_ranking");
    if (error) fail("Načtení žebříčku hráčů selhalo", error);
    return parseRanking(data);
  }

  /** Turns the anonymous account into one with an e-mail. Supabase sends a link to confirm. */
  async linkEmail(email: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({ email }, { emailRedirectTo: this.cfg.redirectTo });
    if (error) fail("Připojení e-mailu selhalo", error);
  }

  /** Links a Google identity to the current account. The page goes to Google and back. */
  async linkGoogle(): Promise<void> {
    const { error } = await this.client.auth.linkIdentity({
      provider: "google",
      options: { redirectTo: this.cfg.redirectTo },
    });
    if (error) fail("Připojení účtu Google selhalo", error);
  }

  /** Sends a sign-in link for an existing account. */
  async signInEmail(email: string): Promise<void> {
    const { error } = await this.client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: this.cfg.redirectTo },
    });
    if (error) fail("Odeslání přihlašovacího odkazu selhalo", error);
  }

  async signInGoogle(): Promise<void> {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: this.cfg.redirectTo },
    });
    if (error) fail("Přihlášení přes Google selhalo", error);
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) fail("Odhlášení selhalo", error);
  }

  /** Deletes the account and, by cascade, all its rows. */
  async deleteAccount(): Promise<void> {
    const { error } = await this.client.rpc("delete_my_account");
    if (error) fail("Smazání dat selhalo", error);
    // The account is gone on the server, so only drop the session in this browser.
    // A server sign-out would get a 403 for the deleted user.
    const { error: outError } = await this.client.auth.signOut({ scope: "local" });
    if (outError) fail("Odhlášení selhalo", outError);
  }
}
