// A stand-in for Ollama that follows its API, for testing without a real model.
import http from "node:http";
export function fakeOllama() {
  const state = { inMemory: [], unloads: 0, models: [{ name: "big:cloud", remote_host: "https://ollama.com" }], chats: [], aborted: 0, mode: "ok", pullMs: 1500 };
  const server = http.createServer(async (req, res) => {
    let s = ""; for await (const c of req) s += c;
    const b = s ? JSON.parse(s) : {};
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const line = (o) => res.write(JSON.stringify(o) + "\n");
    if (req.url === "/api/version") return res.end('{"version":"0"}');
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: state.models }));
    if (req.url === "/api/ps") return res.end(JSON.stringify({ models: state.inMemory.map((name) => ({ name })) }));
    if (req.url === "/api/generate") { if (b.keep_alive === 0) { state.unloads++; state.inMemory = state.inMemory.filter((m) => m !== b.model); } return res.end("{}"); }
    if (req.url === "/api/delete") { state.models = state.models.filter((m) => m.name !== b.model); return res.end(); }
    if (req.url === "/api/pull") {
      if (state.mode === "pullfail") { line({ status: "pulling manifest" }); return res.end(JSON.stringify({ error: "dial tcp: lookup registry.ollama.ai: no such host" })); }
      line({ status: "pulling manifest" });
      for (let i = 0; i <= 20 && !res.destroyed; i++) { line({ status: "pulling abc", digest: "abc", total: 4e9, completed: 2e8 * i }); await wait(state.pullMs / 20); }
      if (res.destroyed) return;
      line({ status: "verifying sha256 digest" }); line({ status: "success" });
      state.models.push({ name: b.model }); return res.end();
    }
    if (req.url === "/api/chat") {
      state.chats.push(b); state.inMemory = [b.model];
      if (state.mode === "nomem") { res.statusCode = 500; return res.end('{"error":"model requires more system memory (9 GiB) than is available"}'); }
      res.on("close", () => { if (!res.writableEnded) state.aborted++; });
      await wait(state.wait ?? 300);
      const reply = state.script?.shift() ?? state.reply ?? "Sure. Here is a **short** answer.";
      for (const w of reply.split(/(?<= )/)) { if (res.destroyed) return; line({ message: { role: "assistant", content: w }, done: false }); await wait(state.slow ?? 5); }
      if (state.mode === "drop") return res.destroy();
      line({ message: { role: "assistant", content: "" }, done: true, done_reason: state.mode === "length" ? "length" : "stop" });
      return res.end();
    }
    res.statusCode = 404; res.end('{"error":"nope"}');
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ state, port: server.address().port, close: () => { server.closeAllConnections(); server.close(); } })));
}
