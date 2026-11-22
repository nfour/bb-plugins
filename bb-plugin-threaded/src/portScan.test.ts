import assert from "node:assert/strict";
import { test } from "node:test";
import { assignPorts, isAgentParent, isAgentTool, isBbInternal, ownerIn, parseCwds, parseDockerPorts, parseListeners, rootOf, statParent, type FoundPort } from "./portScan.ts";

test("listeners are read from lsof columns", () => {
  const output = ["COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME", "my\\x20app 12 me 20u IPv4 1 0t0 TCP *:3000 (LISTEN)", "node 13 me 21u IPv6 2 0t0 TCP [::1]:5173 (LISTEN)", "bad x me 1u IPv4 1 0t0 TCP *:1 (LISTEN)"].join("\n");
  assert.deepEqual(parseListeners(output), [
    { pid: 12, port: 3000, name: "my app" },
    { pid: 13, port: 5173, name: "node" },
  ]);
});

test("cwd rows pair with their pid", () => {
  assert.deepEqual([...parseCwds("p1\nfcwd\nn/a\np2\nfcwd\nn/b\n")], [[1, "/a"], [2, "/b"]]);
});

test("docker: only published TCP ports, one per family pair", () => {
  assert.deepEqual(parseDockerPorts("0.0.0.0:21785->6379/tcp, [::]:21785->6379/tcp, 8080/tcp, 0.0.0.0:53->53/udp"), [21785]);
});

test("the deepest root wins and a sibling prefix does not match", () => {
  const roots = [{ environmentId: "a", path: "/w" }, { environmentId: "b", path: "/w/nested" }];
  assert.equal(rootOf("/w/nested/x", roots)?.environmentId, "b");
  assert.equal(rootOf("/w2", roots), null);
});

test("bb's own processes are left out, a script it runs is not", () => {
  assert.ok(isBbInternal("node", "/opt/bb-app/server/dist/index.js"));
  assert.ok(isBbInternal("bb"));
  assert.equal(isBbInternal("bb", "/usr/bin/bb serve.js"), false);
  assert.equal(isBbInternal("node", "node vite"), false);
  assert.ok(isAgentParent("node /x/bb-provider-bridge-worker.mjs --a"));
});

test("the parent pid survives odd process names", () => {
  assert.equal(statParent("12 (we (ird) name) S 77 12 12 0"), 77);
  assert.equal(statParent("12 (cut) S 77"), undefined);
});

test("only a single well-formed thread marker counts", () => {
  assert.equal(ownerIn("A=1\0BB_THREAD_ID=thr_ab-1\0B=2", "nul"), "thr_ab-1");
  assert.equal(ownerIn("BB_THREAD_ID=thr_a\0BB_THREAD_ID=thr_b", "nul"), null);
  assert.equal(ownerIn("BB_THREAD_ID=$(x)", "space"), null);
});

const found = (port: number, environmentId: string, owner: string | null): FoundPort => ({ environmentId, port, pid: port, name: "node", owner, startedAt: "t" });

test("a port goes to its owner, or to the only thread in the workspace", () => {
  const threads = [{ id: "a", environmentId: "e" }, { id: "b", environmentId: "e" }, { id: "c", environmentId: "solo" }];
  const result = assignPorts([found(2, "e", "b"), found(1, "e", null), found(3, "solo", null), found(4, "solo", "gone")], threads);
  assert.deepEqual(Object.keys(result).sort(), ["b", "c"]);
  assert.deepEqual(result.b!.map((port) => port.port), [2]);
  assert.deepEqual(result.c!.map((port) => port.port), [3]);
});

test("the context proxy is an agent tool, a dev server is not", () => {
  assert.ok(isAgentTool("/usr/bin/node /x/node_modules/billion-context/dist/index.js start --port 18794"));
  assert.equal(isAgentTool("node /w/node_modules/vite/bin/vite.js"), false);
});
