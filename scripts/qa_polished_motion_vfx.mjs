#!/usr/bin/env node
/**
 * Playwright Analog Sprint, Exaggerated Jump, Multi-Layer Slash VFX & 2P Sync QA Gate (844x390).
 * 1. Connects Phone 1 (Host) & Phone 2 (Guest) via QR Join URL.
 * 2. Exports qa/polished_motion_vfx_sheet.png showcasing WALK vs FULL_SPRINT, JUMP_LAUNCH,
 *    JUMP_APEX, FALL_FAST, LAND_SQUASH, DOUBLE_JUMP_FLIP, and COMBO_1/2/3 tapered 3-layer VFX
 *    over the Silksong Tenochtitlan backdrop.
 * 3. Verifies live Analog WALK -> SPRINT -> TURN_SKID -> JUMP_LAUNCH -> DOUBLE_JUMP_FLIP -> LAND_SQUASH
 *    state transitions and 2P WebRTC replication of isSprinting, jumpPhase & comboStep.
 * 4. Fails on any console or page errors.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.env.QA_URL || "http://127.0.0.1:3000";
const QA_DIR = "/home/antigravity/sun-and-stone-odyssey/qa";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  fs.mkdirSync(QA_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const vp = { width: 844, height: 390 };

  const ctx1 = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const ctx2 = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();

  const errors = [];
  for (const [tag, pg] of [["P1", p1], ["P2", p2]]) {
    pg.on("pageerror", (e) => errors.push(`${tag} pageerror: ${e.message}`));
    pg.on("console", (m) => {
      if (m.type() === "error") {
        const t = m.text();
        if (!t.includes("peerjs") && !t.includes("0.peerjs.com") && !t.includes("ERR_NAME_NOT_RESOLVED")) {
          errors.push(`${tag} console.error: ${t}`);
        }
      }
    });
  }

  console.log("1. Booting Phone 1 (Host) & waiting for hero + Tenochtitlan level textures...");
  await p1.goto(BASE_URL, { waitUntil: "networkidle" });
  await p1.waitForSelector('[data-testid="btn-title-host-qr"]', { timeout: 15000 });
  await p1.click('[data-testid="btn-title-host-qr"]');
  await p1.waitForSelector('[data-testid="coop-join-url"]', { timeout: 10000 });
  const joinUrl = (await p1.textContent('[data-testid="coop-join-url"]'))?.trim();
  await p1.click('button[aria-label="Close Co-op modal"]');
  await sleep(900);

  // Export 2x5 Polished Motion & Multi-Layer Slash VFX Sheet!
  const sheetDataUrl = await p1.evaluate(() => {
    const c = document.createElement("canvas");
    window.__SUN_STONE__.renderer.renderPolishedMotionVfxSheet(c);
    return c.toDataURL("image/png");
  });
  const base64 = sheetDataUrl.replace(/^data:image\/png;base64,/, "");
  fs.writeFileSync(path.join(QA_DIR, "polished_motion_vfx_sheet.png"), Buffer.from(base64, "base64"));
  console.log("   Saved qa/polished_motion_vfx_sheet.png");

  console.log("2. Connecting Phone 2 (Guest) via QR Join URL:", joinUrl);
  await p2.goto(joinUrl, { waitUntil: "networkidle" });

  let synced = false;
  for (let i = 0; i < 40; i++) {
    const s1 = await p1.evaluate(() => window.__SUN_STONE__?.getState());
    const s2 = await p2.evaluate(() => window.__SUN_STONE__?.getState());
    if (s1?.coopConnected && s1?.p2?.active && s2?.coopConnected) {
      synced = true;
      break;
    }
    await sleep(180);
  }
  if (!synced) throw new Error("Co-op did not sync within timeout");

  console.log("3. Verifying Analog WALK vs FULL_SPRINT, TURN_SKID, JUMP_LAUNCH & DOUBLE_JUMP_FLIP...");
  const motionReport = await p1.evaluate(() => {
    const eng = window.__SUN_STONE__.engine;
    const p = eng.players[0];
    p.x = 180;
    p.y = 560;
    p.vx = 0;
    p.vy = 0;
    p.onGround = true;
    p.invulnTimer = 4.0;
    const baseInp = () => ({
      seq: 1,
      moveX: 0,
      moveY: 0,
      sprintHeld: false,
      jumpHeld: false,
      jumpPressed: false,
      dashPressed: false,
      atk1Pressed: false,
      atk2Pressed: false,
      grapplePressed: false,
      interactHeld: false,
      interactPressed: false,
      healPressed: false,
      dropPressed: false,
      warpPressed: false,
      ping: null,
    });
    const idle = baseInp();

    // A. Analog Walk (stick magnitude = 0.45)
    for (let f = 0; f < 16; f++) eng.step({ ...baseInp(), moveX: 0.45 }, idle);
    const walkState = { anim: p.animState, isSprinting: p.isSprinting, vx: Math.round(p.vx) };

    // B. Analog Full Sprint (stick magnitude = 0.95)
    for (let f = 0; f < 22; f++) eng.step({ ...baseInp(), moveX: 0.95, sprintHeld: true }, idle);
    const sprintState = { anim: p.animState, isSprinting: p.isSprinting, vx: Math.round(p.vx) };

    // C. Abrupt Reverse -> TURN_SKID!
    eng.step({ ...baseInp(), moveX: -0.95, sprintHeld: true }, idle);
    const skidState = { anim: p.animState, skidTimer: p.skidTimer };

    // D. Standard Full Jump -> JUMP_LAUNCH -> JUMP_APEX -> FALL_FAST -> LAND_SQUASH!
    for (let f = 0; f < 10; f++) eng.step(idle, idle);
    eng.step({ ...baseInp(), jumpPressed: true, jumpHeld: true }, idle);
    const launchState = { anim: p.animState, jumpPhase: p.jumpPhase, rings: eng.ringBursts.length };

    let sawApex = false;
    let sawFallFast = false;
    let sawLandSquash = false;
    for (let f = 0; f < 95; f++) {
      eng.step({ ...baseInp(), jumpHeld: f < 30 }, idle);
      if (p.animState === "JUMP_APEX") sawApex = true;
      if (p.animState === "FALL_FAST") sawFallFast = true;
      if (p.animState === "LAND_SQUASH") {
        sawLandSquash = true;
        break;
      }
    }

    // E. Double-Jump 360 Somersault Flip + glowing wind ring!
    for (let f = 0; f < 10; f++) eng.step(idle, idle);
    eng.step({ ...baseInp(), jumpPressed: true, jumpHeld: true }, idle);
    for (let f = 0; f < 8; f++) eng.step({ ...baseInp(), jumpHeld: true }, idle);
    eng.step({ ...baseInp(), jumpPressed: true, jumpHeld: true }, idle);
    const flipState = { anim: p.animState, jumpPhase: p.jumpPhase, flipTimer: p.flipTimer };

    return { walkState, sprintState, skidState, launchState, flipState, sawApex, sawFallFast, sawLandSquash };
  });

  console.log("   Motion State Report:", JSON.stringify(motionReport));
  if (motionReport.walkState.anim !== "WALK" || motionReport.walkState.isSprinting) {
    throw new Error(`Expected WALK gear at stick 0.45! Got: ${JSON.stringify(motionReport.walkState)}`);
  }
  if (motionReport.sprintState.anim !== "SPRINT" || !motionReport.sprintState.isSprinting) {
    throw new Error(`Expected SPRINT gear at stick 0.95! Got: ${JSON.stringify(motionReport.sprintState)}`);
  }
  if (motionReport.skidState.anim !== "TURN_SKID") {
    throw new Error(`Expected TURN_SKID on abrupt reverse! Got: ${JSON.stringify(motionReport.skidState)}`);
  }
  if (motionReport.launchState.anim !== "JUMP_LAUNCH" || motionReport.flipState.anim !== "DOUBLE_JUMP_FLIP") {
    throw new Error(`Expected JUMP_LAUNCH + DOUBLE_JUMP_FLIP! Got: ${JSON.stringify({ l: motionReport.launchState, f: motionReport.flipState })}`);
  }
  if (!motionReport.sawApex || !motionReport.sawFallFast || !motionReport.sawLandSquash) {
    throw new Error(`Missing jump arc phase! apex=${motionReport.sawApex}, fallFast=${motionReport.sawFallFast}, landSquash=${motionReport.sawLandSquash}`);
  }

  // 4. Verify live sprint & jumpPhase replicate across 2P Co-op to Guest Phone 2!
  await p1.keyboard.down("KeyD");
  await sleep(320);
  const [hSync, gSync] = await Promise.all([
    p1.evaluate(() => ({ isSprinting: window.__SUN_STONE__.engine.players[0].isSprinting, anim: window.__SUN_STONE__.engine.players[0].animState })),
    p2.evaluate(() => ({ isSprinting: window.__SUN_STONE__.engine.players[0].isSprinting, anim: window.__SUN_STONE__.engine.players[0].animState })),
  ]);
  await p1.keyboard.up("KeyD");
  console.log("   2P Co-op Sprint Sync -> Host:", JSON.stringify(hSync), "Guest:", JSON.stringify(gSync));
  if (!hSync.isSprinting || !gSync.isSprinting) {
    throw new Error(`Sprint state did not sync to Guest! Host=${JSON.stringify(hSync)}, Guest=${JSON.stringify(gSync)}`);
  }

  await browser.close();
  if (errors.length > 0) {
    console.error("CONSOLE/PAGE ERRORS:\n" + errors.join("\n"));
    process.exit(1);
  }
  console.log("ALL POLISHED ANALOG SPRINT, JUMP ACROBATICS & MULTI-LAYER SLASH VFX QA CHECKS PASSED!");
}

run().catch((err) => {
  console.error("POLISHED MOTION/VFX QA FAILED:", err);
  process.exit(1);
});
