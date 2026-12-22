// Only for the daily check (check-routes.mjs): one word from one Workers AI model, through the same binding.
export default {
  async fetch(request, env) {
    const model = new URL(request.url).searchParams.get("model");
    try {
      const response = await env.AI.run(model, { messages: [{ role: "user", content: "Say ok" }], max_tokens: 5 }, { returnRawResponse: true });
      return new Response(await response.text(), { status: response.status });
    } catch (error) {
      return new Response(String(error?.message ?? error), { status: 500 });
    }
  },
};
