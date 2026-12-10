/**
 * Section 15 automated signaling verification (no browser mic required).
 */
import { io } from "socket.io-client";

const URL = "http://localhost:3000";
const results = [];

function ok(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
}

function once(socket, event, ms = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`timeout waiting for ${event}`)),
      ms,
    );
    socket.once(event, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

function connect(name) {
  return new Promise((resolve, reject) => {
    const s = io(URL, { transports: ["websocket"], forceNew: true });
    s._label = name;
    const timer = setTimeout(
      () => reject(new Error(`connect timeout (${name})`)),
      8000,
    );
    s.once("connect", () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.once("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function register(socket, userId) {
  socket.emit("user:register", { userId });
  return once(socket, "user:registered");
}

function closeAll(...sockets) {
  for (const s of sockets) {
    try {
      s.removeAllListeners();
      s.close();
    } catch {
      /* ignore */
    }
  }
}

async function testDuplicateReject() {
  const a1 = await connect("a1");
  const a2 = await connect("a2");
  try {
    await register(a1, "v_alice");
    a2.emit("user:register", { userId: "v_alice" });
    const err = await once(a2, "user:error");
    ok("1. duplicate userId rejected", err.message.includes("already online"), err.message);
  } finally {
    closeAll(a1, a2);
  }
}

async function testAcceptHangup() {
  const alice = await connect("alice");
  const bob = await connect("bob");
  try {
    await register(alice, "v_alice2");
    await register(bob, "v_bob2");

    const incomingP = once(bob, "call:incoming");
    const ringingP = once(alice, "call:ringing");
    alice.emit("call:initiate", { to: "v_bob2" });
    const [incoming, ringing] = await Promise.all([incomingP, ringingP]);
    ok(
      "2. ringing + incoming",
      ringing.callId === incoming.callId && incoming.from === "v_alice2",
      ringing.callId,
    );

    const accA = once(alice, "call:accepted");
    const accB = once(bob, "call:accepted");
    bob.emit("call:accept", { callId: incoming.callId });
    await Promise.all([accA, accB]);
    ok("3. accept → call:accepted both sides", true);

    const health = await fetch(`${URL}/health`).then((r) => r.json());
    ok("4. health shows active call", health.activeCalls >= 1, JSON.stringify(health));

    const ended = once(alice, "call:ended");
    bob.emit("call:end", { callId: incoming.callId });
    const endPayload = await ended;
    ok("5. hangup → call:ended", endPayload.reason === "hangup", endPayload.reason);
  } finally {
    closeAll(alice, bob);
  }
}

async function testReject() {
  const alice = await connect("alice");
  const bob = await connect("bob");
  try {
    await register(alice, "v_alice3");
    await register(bob, "v_bob3");
    const incoming = once(bob, "call:incoming");
    alice.emit("call:initiate", { to: "v_bob3" });
    const inc = await incoming;
    const rejected = once(alice, "call:rejected");
    bob.emit("call:reject", { callId: inc.callId });
    const r = await rejected;
    ok("6. reject → call:rejected", r.by === "v_bob3", JSON.stringify(r));
  } finally {
    closeAll(alice, bob);
  }
}

async function testCancel() {
  const alice = await connect("alice");
  const bob = await connect("bob");
  try {
    await register(alice, "v_alice4");
    await register(bob, "v_bob4");
    const incoming = once(bob, "call:incoming");
    alice.emit("call:initiate", { to: "v_bob4" });
    const inc = await incoming;
    const rejected = once(bob, "call:rejected");
    alice.emit("call:reject", { callId: inc.callId });
    const r = await rejected;
    ok("7. caller cancel → callee call:rejected", r.by === "v_alice4", JSON.stringify(r));
  } finally {
    closeAll(alice, bob);
  }
}

async function testBusyUnavailable() {
  const alice = await connect("alice");
  const bob = await connect("bob");
  const carol = await connect("carol");
  try {
    await register(alice, "v_alice5");
    await register(bob, "v_bob5");
    await register(carol, "v_carol5");

    alice.emit("call:initiate", { to: "nobody_xyz" });
    const unavail = await once(alice, "call:unavailable");
    ok("8. unavailable (offline)", unavail.to === "nobody_xyz");

    const incoming = once(bob, "call:incoming");
    alice.emit("call:initiate", { to: "v_bob5" });
    const inc = await incoming;

    const busy = once(carol, "call:busy");
    carol.emit("call:initiate", { to: "v_bob5" });
    const b = await busy;
    ok("9. busy while ringing", b.to === "v_bob5");

    alice.emit("call:reject", { callId: inc.callId });
    await once(bob, "call:rejected").catch(() => null);
  } finally {
    closeAll(alice, bob, carol);
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function testDisconnectMidRing() {
  const alice = await connect("alice");
  const bob = await connect("bob");
  try {
    await register(alice, "v_a7");
    await register(bob, "v_b7");
    const incoming = once(bob, "call:incoming");
    alice.emit("call:initiate", { to: "v_b7" });
    await incoming;
    const rejected = once(bob, "call:rejected");
    alice.close();
    const r = await rejected;
    ok("10. caller disconnect mid-ring → callee rejected", r.by === "v_a7");
  } finally {
    closeAll(bob);
  }
}

async function testTimeout() {
  const alice = await connect("alice");
  const bob = await connect("bob");
  try {
    await register(alice, "v_a8");
    await register(bob, "v_b8");
    const incoming = once(bob, "call:incoming");
    alice.emit("call:initiate", { to: "v_b8" });
    await incoming;
    console.log("    (waiting up to 35s for ring timeout…)");
    const tA = once(alice, "call:timeout", 35000);
    const tB = once(bob, "call:timeout", 35000);
    await Promise.all([tA, tB]);
    ok("11. 30s unanswered → call:timeout both sides", true);
  } finally {
    closeAll(alice, bob);
  }
}

async function testRecordingsApi() {
  const anon = await fetch(`${URL}/api/recordings`);
  const bad = await fetch(`${URL}/api/recordings`, {
    headers: { Authorization: "Bearer not-a-real-token" },
  });
  const unsigned = await fetch(
    `${URL}/api/recordings/00000000-0000-4000-8000-000000000000/merged.webm`,
  );
  const legacy = await fetch(`${URL}/recordings/x/merged.webm`);
  const legacyIsApp = (legacy.headers.get("content-type") || "").includes("text/html");
  ok(
    "12. Recordings are private (401 without/with bad token, 404 unsigned, no static route)",
    anon.status === 401 && bad.status === 401 && unsigned.status === 404 && legacyIsApp,
    `anon=${anon.status} bad=${bad.status} unsigned=${unsigned.status} legacy=${legacy.status}`,
  );
}

async function main() {
  console.log("\n=== PLAN §15 Verification ===\n");
  await testDuplicateReject();
  await testAcceptHangup();
  await testReject();
  await testCancel();
  await testBusyUnavailable();
  await testDisconnectMidRing();
  await testRecordingsApi();
  await testTimeout();

  const failed = results.filter((r) => !r.pass);
  console.log("\n--- Summary ---");
  console.log(`Passed: ${results.filter((r) => r.pass).length}/${results.length}`);
  if (failed.length) {
    console.log("Failed:");
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
    process.exit(1);
  }
  console.log("All automated checks passed.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
