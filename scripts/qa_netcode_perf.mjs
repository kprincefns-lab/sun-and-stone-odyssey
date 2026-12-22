import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.env.QA_URL || "http://127.0.0.1:3000";
const OUT_DIR = path.resolve(process.cwd(), "qa");
fs.mkdirSync(OUT_DIR, { recursive: true });

function assert(cond, msg) {
  if (!cond) throw new Error(`QA ASSERTION FAILED: ${msg}`);
}

async function run() {
  // Launch two independent browser instances to accurately simulate 2 separate phones
  // (avoiding artificial single-process software-compositor contention on headless VMs)
  const browser1 = await chromium.launch({ headless: true });
  const browser2 = await chromium.launch({ headless: true });
  const errors = [];
  const failedRequests = [];

  const attachLogs = (page, tag) => {
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`[${tag}] console.error: ${msg.text()}`);
    });
    page.on("pageerror", (err) => {
      errors.push(`[${tag}] pageerror: ${err.message}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("/api/coop")) {
        failedRequests.push(`[${tag}] HTTP ${res.status()} ${res.url()}`);
      }
    });
  };

  try {
    // Use deviceScaleFactor: 3 (flagship phone) to also verify our 1.5x 2P DPR cap!
    const ctx1 = await browser1.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
    });
    const ctx2 = await browser2.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
    });

    const p1Page = await ctx1.newPage();
    const p2Page = await ctx2.newPage();
    attachLogs(p1Page, "HOST");
    attachLogs(p2Page, "GUEST");

    await p1Page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await p1Page.waitForSelector('[data-testid="btn-title-host-qr"]', { timeout: 15000 });
    await p1Page.click('[data-testid="btn-title-host-qr"]');
    await p1Page.waitForSelector('[data-testid="coop-join-url"]', { timeout: 15000 });

    // Switch Host to 1v1 DUEL mode
    await p1Page.click('[data-testid="btn-mode-duel"]');
    await p1Page.waitForTimeout(150);
    const joinUrl = (await p1Page.textContent('[data-testid="coop-join-url"]'))?.trim();
    assert(joinUrl && joinUrl.includes("?join=SUN-"), `Invalid QR join URL: ${joinUrl}`);
    await p1Page.click('button[aria-label="Close Co-op modal"]');

    // Phone 2 joins via exact QR URL
    await p2Page.goto(joinUrl, { waitUntil: "domcontentloaded" });
    await p2Page.waitForFunction(
      () => {
        const st = window.__SUN_STONE__?.getState();
        return st && st.coopConnected && st.p2.active && st.pvpMode === "duel";
      },
      { timeout: 18000 }
    );
    await p1Page.waitForFunction(
      () => {
        const st = window.__SUN_STONE__?.getState();
        return st && st.coopConnected && st.p2.active && st.roomId === "duel_arena";
      },
      { timeout: 18000 }
    );

    // Wait 1.2s for initial connection warmup & telemetry pill hydration
    await p1Page.waitForTimeout(1200);

    // 1. Verify Live Netcode Telemetry Pill on both Host & Guest (and toggle behavior)
    await p1Page.waitForSelector('[data-testid="net-telemetry-pill"]', { timeout: 5000 });
    await p2Page.waitForSelector('[data-testid="net-telemetry-pill"]', { timeout: 5000 });
    const p1PillText = (await p1Page.textContent('[data-testid="net-telemetry-text"]'))?.trim() || "";
    const p2PillText = (await p2Page.textContent('[data-testid="net-telemetry-text"]'))?.trim() || "";
    assert(
      /FPS\s*\|\s*\d+\s*ms\s*\|\s*[\d.]+\s*KB\/s/.test(p1PillText),
      `Unexpected Host telemetry text: "${p1PillText}"`
    );
    assert(
      /FPS\s*\|\s*\d+\s*ms\s*\|\s*[\d.]+\s*KB\/s/.test(p2PillText),
      `Unexpected Guest telemetry text: "${p2PillText}"`
    );
    console.log("Telemetry Pills:", { host: p1PillText, guest: p2PillText });

    // Verify pill collapses to "NET" and re-expands cleanly
    await p1Page.click('[data-testid="net-telemetry-pill"]');
    const collapsedText = (await p1Page.textContent('[data-testid="net-telemetry-pill"]'))?.trim();
    assert(collapsedText === "NET", `Expected collapsed telemetry pill "NET", got "${collapsedText}"`);
    await p1Page.click('[data-testid="net-telemetry-pill"]');
    await p1Page.waitForSelector('[data-testid="net-telemetry-text"]', { timeout: 2000 });

    // 2. Verify 1.5x Mobile 2P DPR Cap despite deviceScaleFactor=3
    const initMetricsHost = await p1Page.evaluate(() => window.__SUN_STONE__.getNetMetrics());
    const initMetricsGuest = await p2Page.evaluate(() => window.__SUN_STONE__.getNetMetrics());
    assert(
      initMetricsHost.canvasDpr <= 1.5 && initMetricsGuest.canvasDpr <= 1.5,
      `Expected 2P canvasDpr <= 1.5, got host=${initMetricsHost.canvasDpr} guest=${initMetricsGuest.canvasDpr}`
    );
    console.log("2P Mobile DPR Cap Verified:", {
      hostDpr: initMetricsHost.canvasDpr,
      guestDpr: initMetricsGuest.canvasDpr,
    });

    // 3. Verify ZERO React HUD re-renders during rapid virtual joystick pointermove dragging!
    const rendersBeforeStick = await p1Page.evaluate(() => window.__SUN_STONE__.getNetMetrics().hudRenders);
    const stickBox = await p1Page.locator('[data-testid="touch-stick"]').boundingBox();
    assert(stickBox, "Touch stick bounding box missing");
    const cx = stickBox.x + stickBox.width / 2;
    const cy = stickBox.y + stickBox.height / 2;
    await p1Page.mouse.move(cx, cy);
    await p1Page.mouse.down();
    for (let i = 0; i < 25; i++) {
      const ang = (i / 25) * Math.PI * 2;
      await p1Page.mouse.move(cx + Math.cos(ang) * 32, cy + Math.sin(ang) * 20);
    }
    await p1Page.mouse.up();
    const rendersAfterStick = await p1Page.evaluate(() => window.__SUN_STONE__.getNetMetrics().hudRenders);
    assert(
      rendersAfterStick - rendersBeforeStick <= 1,
      `Joystick drag triggered excessive React HUD re-renders: ${rendersBeforeStick} -> ${rendersAfterStick}`
    );
    console.log("Zero-Re-Render Joystick Verified:", {
      before: rendersBeforeStick,
      after: rendersAfterStick,
    });

    // 4. Verify Guest Local 60 FPS Client-Side Prediction responds immediately on input
    const guestPred = await p2Page.evaluate(async () => {
      const eng = window.__SUN_STONE__.engine;
      const startX = eng.players[1].x;
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
      await new Promise((r) => setTimeout(r, 80));
      const movedX = eng.players[1].x;
      window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyA" }));
      return { startX, movedX, delta: Math.abs(movedX - startX) };
    });
    assert(guestPred.delta > 4, `Guest local prediction did not move P2 immediately: ${JSON.stringify(guestPred)}`);
    console.log("Guest 60 FPS Client-Side Prediction Verified:", guestPred);

    // 5. Install accurate 10-second rAF FPS monitors on BOTH Host & Guest!
    const startFpsProbe = async (page) => {
      await page.evaluate(() => {
        const w = window;
        w.__FPS_PROBE__ = {
          running: true,
          buckets: [],
          framesInSec: 0,
          totalFrames: 0,
          startTs: performance.now(),
          secStartTs: performance.now(),
        };
        const tick = (now) => {
          const p = w.__FPS_PROBE__;
          if (!p.running) return;
          p.framesInSec++;
          p.totalFrames++;
          const elapsed = now - p.secStartTs;
          if (elapsed >= 1000) {
            p.buckets.push(Math.round((p.framesInSec * 1000) / elapsed));
            p.framesInSec = 0;
            p.secStartTs = now;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    };

    await Promise.all([startFpsProbe(p1Page), startFpsProbe(p2Page)]);

    // 6. Actively move, jump, slide, and clash blades on BOTH phones for 10 continuous seconds!
    console.log("Running 10-second active 2P 1v1 Duel stress test (move, slide, jump, blade clash)...");
    const testStart = Date.now();
    let cycle = 0;

    while (Date.now() - testStart < 10200) {
      cycle++;
      const p1Dir = cycle % 2 === 1 ? "KeyD" : "KeyA";
      const p2Dir = cycle % 2 === 1 ? "KeyA" : "KeyD";

      // Move both toward center and slide/jump/clash
      await Promise.all([p1Page.keyboard.down(p1Dir), p2Page.keyboard.down(p2Dir)]);
      await p1Page.waitForTimeout(260);

      // Slide! (Down + ShiftLeft)
      await Promise.all([
        p1Page.keyboard.down("KeyS"),
        p2Page.keyboard.down("KeyS"),
      ]);
      await Promise.all([
        p1Page.keyboard.press("ShiftLeft"),
        p2Page.keyboard.press("ShiftLeft"),
      ]);
      await p1Page.waitForTimeout(220);
      await Promise.all([
        p1Page.keyboard.up("KeyS"),
        p2Page.keyboard.up("KeyS"),
      ]);

      // Position near each other every 2nd cycle and trigger live Blade Clash + combo swings!
      if (cycle % 2 === 0) {
        await p1Page.evaluate(() => {
          const [p1, p2] = window.__SUN_STONE__.engine.players;
          p1.x = 530;
          p1.y = 400;
          p1.facing = 1;
          p1.hp = 100;
          p2.x = 584;
          p2.y = 400;
          p2.facing = -1;
          p2.hp = 100;
        });
        await p1Page.waitForTimeout(70);
        await Promise.all([p1Page.keyboard.press("KeyJ"), p2Page.keyboard.press("KeyJ")]);
        await p1Page.waitForTimeout(140);
      } else {
        // Jump & aerial strike
        await Promise.all([p1Page.keyboard.press("Space"), p2Page.keyboard.press("Space")]);
        await p1Page.waitForTimeout(160);
        await Promise.all([p1Page.keyboard.press("KeyJ"), p2Page.keyboard.press("KeyJ")]);
        await p1Page.waitForTimeout(160);
      }

      await Promise.all([p1Page.keyboard.up(p1Dir), p2Page.keyboard.up(p2Dir)]);
      await p1Page.waitForTimeout(80);
    }

    // Stop probes & collect results BEFORE encoding PNG screenshots!
    const readProbe = async (page) =>
      page.evaluate(() => {
        const p = window.__FPS_PROBE__;
        p.running = false;
        const totalSec = Math.max(0.1, (performance.now() - p.startTs) / 1000);
        const avgFps = Math.round(p.totalFrames / totalSec);
        const minBucket = p.buckets.length > 0 ? Math.min(...p.buckets) : avgFps;
        const net = window.__SUN_STONE__.getNetMetrics();
        return { avgFps, minBucket, buckets: p.buckets, totalSec: Number(totalSec.toFixed(2)), net };
      });

    const [hostRes, guestRes] = await Promise.all([readProbe(p1Page), readProbe(p2Page)]);

    // Capture live mid-clash duel screenshots with telemetry pill visible for visual QA
    await p1Page.evaluate(() => {
      const [p1, p2] = window.__SUN_STONE__.engine.players;
      p1.x = 532;
      p1.y = 400;
      p1.facing = 1;
      p2.x = 582;
      p2.y = 400;
      p2.facing = -1;
    });
    await p1Page.waitForTimeout(80);
    await Promise.all([p1Page.keyboard.press("KeyJ"), p2Page.keyboard.press("KeyJ")]);
    await p1Page.waitForTimeout(70);
    await Promise.all([
      p1Page.screenshot({ path: path.join(OUT_DIR, "netcode_perf_host.png") }),
      p2Page.screenshot({ path: path.join(OUT_DIR, "netcode_perf_guest.png") }),
    ]);

    console.log("HOST 10s Perf Report:", JSON.stringify(hostRes));
    console.log("GUEST 10s Perf Report:", JSON.stringify(guestRes));

    // Check telemetry pill layout zero overlap with touch controls & header
    const layoutCheck = await p1Page.evaluate(() => {
      const pill = document.querySelector('[data-testid="net-telemetry-pill"]')?.getBoundingClientRect();
      const mapBtn = document.querySelector('[data-testid="btn-open-map"]')?.getBoundingClientRect();
      const grappleBtn = document.querySelector('[data-testid="btn-grapple"]')?.getBoundingClientRect();
      if (!pill || !mapBtn || !grappleBtn) return { ok: false, reason: "missing elements" };
      const overlapsMap = !(pill.top >= mapBtn.bottom - 1 || pill.right <= mapBtn.left);
      const overlapsControls = pill.bottom > grappleBtn.top;
      return {
        ok: !overlapsMap && !overlapsControls && pill.right <= 844,
        pill: { top: Math.round(pill.top), bottom: Math.round(pill.bottom), left: Math.round(pill.left), right: Math.round(pill.right) },
        mapBottom: Math.round(mapBtn.bottom),
        grappleTop: Math.round(grappleBtn.top),
      };
    });
    console.log("Telemetry Pill Layout Check:", JSON.stringify(layoutCheck));
    assert(layoutCheck.ok, `Telemetry pill overlaps HUD or controls: ${JSON.stringify(layoutCheck)}`);

    // STRICT PERFORMANCE & NETCODE ASSERTIONS
    assert(
      hostRes.avgFps >= 50,
      `Host average FPS below 50: ${hostRes.avgFps} (buckets: ${hostRes.buckets.join(",")})`
    );
    assert(
      guestRes.avgFps >= 50,
      `Guest average FPS below 50: ${guestRes.avgFps} (buckets: ${guestRes.buckets.join(",")})`
    );
    assert(
      hostRes.minBucket >= 40,
      `Host FPS dipped below 40 FPS: min=${hostRes.minBucket} (buckets: ${hostRes.buckets.join(",")})`
    );
    assert(
      guestRes.minBucket >= 40,
      `Guest FPS dipped below 40 FPS: min=${guestRes.minBucket} (buckets: ${guestRes.buckets.join(",")})`
    );
    assert(
      hostRes.net.avgSnapBytes > 0 && hostRes.net.avgSnapBytes < 1500,
      `Host average snapshot payload out of range (<1500B expected): ${hostRes.net.avgSnapBytes}B`
    );
    assert(
      guestRes.net.avgSnapBytes > 0 && guestRes.net.avgSnapBytes < 1500,
      `Guest received snapshot payload out of range (<1500B expected): ${guestRes.net.avgSnapBytes}B`
    );
    assert(
      hostRes.net.maxBufferedAmount <= 16384 && guestRes.net.maxBufferedAmount <= 16384,
      `WebRTC bufferedAmount spiked above 16KB: host=${hostRes.net.maxBufferedAmount} guest=${guestRes.net.maxBufferedAmount}`
    );
    assert(errors.length === 0, `Console/page errors detected:\n${errors.join("\n")}`);
    assert(failedRequests.length === 0, `Failed HTTP requests:\n${failedRequests.join("\n")}`);

    console.log("ALL 2P NETCODE & 10-SECOND FPS QA GATES PASSED!");
  } finally {
    await Promise.all([browser1.close(), browser2.close()]);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
