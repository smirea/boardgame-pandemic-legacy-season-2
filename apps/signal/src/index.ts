import { handleSignal, SignalHub } from "@stefan.inc/game-networking/worker";

export { SignalHub };

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    // `/signal` is where the deployed site, which shares this Worker with the UI, sends players.
    if (pathname !== "/" && pathname !== "/signal")
      return new Response("Not found", { status: 404 });
    return handleSignal(request, env, { open: true });
  },
} satisfies ExportedHandler<Env>;
