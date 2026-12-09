// Ties the local cache to the player's account on the server.

import type { LocalCache } from "./storage";
import { type GameProgress, reconcile } from "./progress";
import type { GameStats, Ranking } from "./players";
import type { Account, Remote } from "./remote";
import { SyncQueue } from "./sync";
import type { AccountActions } from "./ui/accountView";

export class Online implements AccountActions {
  account: Account | null = null;
  private readonly queue: SyncQueue;
  private chain: Promise<void> = Promise.resolve();
  /** Settles when the first sign-in is over, with or without success. */
  private readonly signedIn: Promise<void>;
  private signInOver: () => void = () => undefined;

  constructor(
    private readonly remote: Remote,
    private readonly cache: LocalCache,
    /** Runs after the cache or the account changed, to redraw the page. */
    private readonly onChange: () => void,
    private readonly onError: (err: unknown) => void,
  ) {
    this.signedIn = new Promise((resolve) => {
      this.signInOver = resolve;
    });
    this.queue = new SyncQueue(
      (p) => this.saveNow(p),
      (err) => {
        onError(err);
      },
    );
  }

  /** Signs in (anonymously if needed), then merges the cache with the server. */
  async start(captchaToken: () => Promise<string | undefined>): Promise<void> {
    this.remote.onAccountChange((acc) => {
      this.accountChanged(acc);
    });
    let acc: Account;
    try {
      acc = await this.remote.ensureAccount(captchaToken);
    } finally {
      this.signInOver();
    }
    this.account = acc;
    this.onChange();
    await this.fullSync();
  }

  /** Queues a changed game for the server. */
  save(p: GameProgress): void {
    if (this.account !== null) this.queue.push(p);
  }

  /** Merges every game in the cache with the server. Runs one at a time. */
  fullSync(): Promise<void> {
    const run = async (): Promise<void> => {
      const account = this.account;
      if (account === null) return;
      const { merged, toPush } = reconcile(this.cache.all(), await this.remote.loadGames());
      for (const p of merged) this.cache.save(p);
      this.onChange();
      for (const p of toPush) await this.remote.saveGame(account.id, p);
    };
    this.chain = this.chain.then(run, run);
    return this.chain;
  }

  private async saveNow(p: GameProgress): Promise<void> {
    if (this.account === null) return;
    await this.remote.saveGame(this.account.id, p);
  }

  private accountChanged(acc: Account | null): void {
    if (acc === null) {
      // Signed out: the cache belongs to the old account, so it goes.
      this.cache.clear();
      window.location.reload();
      return;
    }
    const switched = this.account?.id !== acc.id;
    this.account = acc;
    this.onChange();
    // A new account (for example after an e-mail link) gets this device's guesses too.
    if (switched) this.fullSync().catch(this.onError);
  }

  getNickname(): Promise<string | null> {
    return this.remote.getNickname();
  }

  async setNickname(nickname: string): Promise<void> {
    if (this.account === null) throw new Error("Nejsi přihlášen.");
    await this.remote.setNickname(this.account.id, nickname);
  }

  /** Statistics of all players in a game. Sends pending saves first, so the player's own
   * game counts. The server answers only a signed-in player, so a call made while the
   * page is still signing in waits for that. */
  async gameStats(game: string): Promise<GameStats> {
    await this.signedIn;
    await this.queue.flush();
    return this.remote.gameStats(game);
  }

  async playerRanking(): Promise<Ranking> {
    await this.signedIn;
    await this.queue.flush();
    return this.remote.playerRanking();
  }

  linkEmail(email: string): Promise<void> {
    return this.remote.linkEmail(email);
  }

  async signInEmail(email: string): Promise<void> {
    await this.queue.flush();
    await this.remote.signInEmail(email);
  }

  signOut(): Promise<void> {
    return this.remote.signOut();
  }

  async deleteData(): Promise<void> {
    await this.remote.deleteAccount();
    this.cache.clear();
    window.location.reload();
  }
}
