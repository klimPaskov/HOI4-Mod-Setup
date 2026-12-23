// The relay's counters (one Durable Object): what Workers AI has used today, which models refused lately, and how
// often one visitor asked.
//
// Workers AI is free up to 10,000 neurons a day. The relay stops below that by its own count, so it never costs
// money on any Cloudflare plan. The visitor limits keep one person or script from using up everybody's day.
// An address is kept only as a hash with a salt that is thrown away each day.

export const NEURONS_A_DAY = 9_000;
/** What tests with real models may use of that. Above it they are refused, so that visitors keep the rest. */
export const TEST_NEURONS_A_DAY = 900;
/** One setup asks one to three times. Twenty answers are about a sixteenth of the day, so no visitor uses it up alone. */
export const VISITS_AN_HOUR = 10;
export const VISITS_A_DAY = 20;
/** How long a model that refused as overloaded is shown as busy. */
export const BUSY_FOR = 5 * 60_000;
/** The same for "used up". Cloudflare counts the last 24 hours, not our calendar day, so it can refuse earlier and come back sooner. */
export const SPENT_FOR = 15 * 60_000;

export class Meter {
  constructor(ctx) {
    this.storage = ctx.storage;
    this.now = () => Date.now();
    this.queue = Promise.resolve();
  }

  /** One request at a time, so that two reservations can never both take the last of the day. */
  fetch(request) {
    const work = this.queue.then(async () => Response.json(await this.handle(await request.json())));
    this.queue = work.catch(() => {});
    return work;
  }

  async handle({ op, visitor, neurons = 0, reserved = 0, model, state, test = false }) {
    const time = new Date(this.now()).toISOString();
    const day = time.slice(0, 10);
    const hour = time.slice(0, 13);
    let today = await this.storage.get("today");
    if (today?.day !== day) {
      await this.storage.deleteAll();
      today = { day, neurons: 0, salt: crypto.randomUUID() };
      await this.storage.put("today", today);
    }
    if (op === "visit") {
      const key = `visitor:${await hash(`${today.salt}:${visitor}`)}`;
      const seen = (await this.storage.get(key)) ?? { hour, inHour: 0, inDay: 0 };
      if (seen.hour !== hour) Object.assign(seen, { hour, inHour: 0 });
      if (seen.inHour >= VISITS_AN_HOUR || seen.inDay >= VISITS_A_DAY) return { ok: false };
      seen.inHour += 1;
      seen.inDay += 1;
      await this.storage.put(key, seen);
      return { ok: true };
    }
    if (op === "reserve") {
      if (!(neurons > 0) || today.neurons + neurons > NEURONS_A_DAY) return { ok: false };
      if (test && (today.tests ?? 0) + neurons > TEST_NEURONS_A_DAY) return { ok: false };
      today.neurons += neurons;
      if (test) today.tests = (today.tests ?? 0) + neurons;
      await this.storage.put("today", today);
      return { ok: true, day };
    }
    if (op === "settle") {
      today.neurons = Math.max(0, today.neurons - reserved + neurons);
      if (test) today.tests = Math.max(0, (today.tests ?? 0) - reserved + neurons);
      if (model) delete today.trouble?.[model];
      await this.storage.put("today", today);
      return { ok: true };
    }
    if (op === "trouble") {
      today.trouble = { ...today.trouble, [model]: { state, since: this.now() } };
      await this.storage.put("today", today);
      return { ok: true };
    }
    if (op === "today") {
      const lasting = Object.entries(today.trouble ?? {}).filter(([, entry]) => this.now() - entry.since < (entry.state === "spent" ? SPENT_FOR : BUSY_FOR));
      return { ok: true, neurons: today.neurons, trouble: Object.fromEntries(lasting.map(([name, entry]) => [name, entry.state])) };
    }
    return { ok: false };
  }
}

async function hash(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest).slice(0, 12)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Ask the one Meter. */
export async function meter(env, message) {
  const stub = env.METER.get(env.METER.idFromName("all"));
  return (await stub.fetch("https://meter/", { method: "POST", body: JSON.stringify(message) })).json();
}
