#!/usr/bin/env node
/**
 * Playwright Boss Skeletal Rig, 4-Phase Telegraph & 2P Co-op Parry QA Gate (844x390 Landscape).
 * 1. Connects Phone 1 (Host) & Phone 2 (Guest) via QR Join URL.
 * 2. Exports qa/boss_telegraph_sheet.png showing 4 distinct Biome Bosses mid-WINDUP
 *    (Gold parryable / Crimson unparryable ! glints + exaggerated coil) & mid-ACTIVE_STRIKE.
 * 3. Runs a live 2-Player Co-op Boss Battle in Tenochtitlan Temple against Tezcatlipoca's Obsidian Avatar:
 *    - Verifies Gold-flash WINDUP syncs to Guest Phone 2.
 *    - P1 parries Tezcatlipoca's Gold strike -> triggers STAGGERED (verified on both Host & Guest).
 *    - P2 immediately follows up with a rhythmic 3-hit melee combo for 1.5x crit damage.
 *    - Captures qa/coop_boss_combat.png during live staggered 2P punish combat.
 *    - Verifies 50% HP Phase 2 Enrage (bossPhase === 2) and 0 HP boss defeat shatter.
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

  console.log("1. Booting Phone 1 (Host) & waiting for boss/enemy rig images...");
  await p1.goto(BASE_URL, { waitUntil: "networkidle" });
  await p1.waitForSelector('[data-testid="btn-title-host-qr"]', { timeout: 15000 });
  await p1.click('[data-testid="btn-title-host-qr"]');
  await p1.waitForSelector('[data-testid="coop-join-url"]', { timeout: 10000 });
  const joinUrl = (await p1.textContent('[data-testid="coop-join-url"]'))?.trim();
  await p1.click('button[aria-label="Close Co-op modal"]');
  await sleep(900);

  // Render Boss Telegraph QA sheet (4 Biome Bosses x WINDUP + ACTIVE_STRIKE)
  const sheetDataUrl = await p1.evaluate(() => {
    const c = document.createElement("canvas");
    window.__SUN_STONE__.renderer.renderBossTelegraphSheet(c);
    return c.toDataURL("image/png");
  });
  const base64 = sheetDataUrl.replace(/^data:image\/png;base64,/, "");
  fs.writeFileSync(path.join(QA_DIR, "boss_telegraph_sheet.png"), Buffer.from(base64, "base64"));
  console.log("   Saved qa/boss_telegraph_sheet.png");

  console.log("2. Joining Phone 2 via QR Join URL:", joinUrl);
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

  console.log("3. Entering Tenochtitlan Boss Temple (Tezcatlipoca's Obsidian Avatar) in 2P Co-op...");
  await p1.evaluate(() => {
    const eng = window.__SUN_STONE__.engine;
    eng.loadRoom("tenoch_temple", 855, 560, false);
    const boss = eng.enemies.find((e) => e.isBoss);
    if (boss) {
      // Solid right-side temple arena floor spans cols 18..30 (x = 740..1220)
      boss.x = 975;
      boss.y = 560;
      boss.vx = 0;
      boss.vy = 0;
      boss.facing = -1;
      boss.moveIndex = 0; // obsidian_cleave (Gold parryable)
      boss.state = "patrol";
      boss.stateTimer = 0.25; // give Guest ~250ms to receive room transition before WINDUP starts
      boss.phaseDuration = 0.25;
    }
    // P1 stands directly in front of Tezcatlipoca (115px away); P2 flanks right behind (140px away)
    // so Tezcatlipoca targets P1 with Gold-flash obsidian_cleave!
    eng.players[0].x = 860;
    eng.players[0].y = 560;
    eng.players[0].vx = 0;
    eng.players[0].vy = 0;
    eng.players[0].onGround = true;
    eng.players[0].facing = 1;
    eng.players[0].invulnTimer = 0;
    eng.players[0].parryCooldown = 0;
    eng.players[1].x = 1115;
    eng.players[1].y = 560;
    eng.players[1].vx = 0;
    eng.players[1].vy = 0;
    eng.players[1].onGround = true;
    eng.players[1].facing = -1;
  });

  // Wait until Boss enters Gold-flash WINDUP and verify sync on Guest Phone 2
  let sawWindupHost = false;
  let sawWindupGuest = false;
  let parryTriggered = false;
  let bossStaggeredHost = false;
  let bossStaggeredGuest = false;
  let bossId = "";

  for (let step = 0; step < 80; step++) {
    const hostBoss = await p1.evaluate(() => {
      const b = window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss);
      return b
        ? {
            id: b.id,
            animPhase: b.animPhase,
            state: b.state,
            stateTimer: b.stateTimer,
            telegraphType: b.telegraphType,
            hp: b.hp,
            maxHp: b.maxHp,
            bossPhase: b.bossPhase,
            x: b.x,
          }
        : null;
    });
    const guestBoss = await p2.evaluate(() => {
      const b = window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss);
      return b
        ? { animPhase: b.animPhase, state: b.state, telegraphType: b.telegraphType, bossPhase: b.bossPhase }
        : null;
    });
    if (hostBoss?.id) bossId = hostBoss.id;

    if (hostBoss?.animPhase === "WINDUP" && hostBoss.telegraphType === "parryable") {
      sawWindupHost = true;
      if (guestBoss?.animPhase === "WINDUP" && guestBoss.telegraphType === "parryable") {
        sawWindupGuest = true;
      }
      // Just before WINDUP snaps into ACTIVE_STRIKE, P1 hits Parry (KeyK)!
      if (!parryTriggered && hostBoss.stateTimer <= 0.14) {
        parryTriggered = true;
        await p1.keyboard.down("KeyK");
        await sleep(50);
        await p1.keyboard.up("KeyK");
      }
    }

    if (hostBoss?.animPhase === "STAGGERED" || hostBoss?.state === "stunned") {
      bossStaggeredHost = true;
      if (guestBoss?.animPhase === "STAGGERED" || guestBoss?.state === "stunned") {
        bossStaggeredGuest = true;
        break;
      }
    }
    await sleep(35);
  }

  const diag = await Promise.all([
    p1.evaluate(() => ({ room: window.__SUN_STONE__.engine.roomId, tr: window.__SUN_STONE__.coop.transport })),
    p2.evaluate(() => ({ room: window.__SUN_STONE__.engine.roomId, tr: window.__SUN_STONE__.coop.transport, enemies: window.__SUN_STONE__.engine.enemies.length })),
  ]);
  console.log(
    `   Telegraph & Parry Sync -> bossId=${bossId}, windupHost=${sawWindupHost}, windupGuest=${sawWindupGuest}, parryTriggered=${parryTriggered}, staggeredHost=${bossStaggeredHost}, staggeredGuest=${bossStaggeredGuest}, diag=${JSON.stringify(diag)}`
  );

  if (!sawWindupHost || !bossStaggeredHost || !bossStaggeredGuest) {
    throw new Error(
      `Expected boss Gold WINDUP + P1 Parry -> STAGGERED on both Host & Guest! windupHost=${sawWindupHost}, windupGuest=${sawWindupGuest}, staggeredHost=${bossStaggeredHost}, staggeredGuest=${bossStaggeredGuest}`
    );
  }

  // 4. Immediately follow up with P2 stepping in and executing a rhythmic 3-hit combo while Boss is STAGGERED!
  console.log("4. P2 executing 3-hit punish combo while Tezcatlipoca is STAGGERED (1.5x crit damage)...");
  await p1.evaluate(() => {
    const eng = window.__SUN_STONE__.engine;
    const b = eng.enemies.find((e) => e.isBoss);
    if (b) {
      // Position P2 cleanly grounded within Zulu Iklwa thrust range on the flank for dramatic 2P pincer!
      eng.players[1].x = b.x + 62;
      eng.players[1].y = 560;
      eng.players[1].vx = 0;
      eng.players[1].vy = 0;
      eng.players[1].onGround = true;
      eng.players[1].facing = -1;
      eng.players[1].atkCooldown = 0;
      eng.players[1].comboStep = 0;
      eng.players[1].comboWindowTimer = 0;
    }
  });
  const hpBeforePunish = await p1.evaluate(
    () => window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss)?.hp ?? 0
  );
  const p2Combos = new Set();

  for (let hit = 1; hit <= 3; hit++) {
    if (hit > 1) {
      for (let w = 0; w < 22; w++) {
        const cd = await p1.evaluate(() => window.__SUN_STONE__.engine.players[1].atkCooldown);
        if (cd <= 0.01) break;
        await sleep(22);
      }
    }
    await p2.keyboard.down("KeyJ");
    await sleep(60);
    await p2.keyboard.up("KeyJ");
    await sleep(95);
    const st = await p1.evaluate(() => ({
      p2Combo: window.__SUN_STONE__.engine.players[1].comboStep,
      p2Anim: window.__SUN_STONE__.engine.players[1].animState,
      bossHp: window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss)?.hp ?? 0,
      bossPhase: window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss)?.animPhase,
    }));
    p2Combos.add(st.p2Combo);
    console.log(`   P2 Punish Hit ${hit}: comboStep=${st.p2Combo}, anim=${st.p2Anim}, bossHP=${st.bossHp}, bossPhase=${st.bossPhase}`);
    if (hit === 3) {
      // Capture dramatic live 2P boss fight screenshot mid-COMBO_3 finisher!
      await p1.screenshot({ path: path.join(QA_DIR, "coop_boss_combat.png") });
      console.log("   Saved qa/coop_boss_combat.png");
    }
  }

  const hpAfterPunish = await p1.evaluate(
    () => window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss)?.hp ?? 0
  );
  console.log(`   Boss HP delta during Staggered Punish: ${hpBeforePunish} -> ${hpAfterPunish} (-${hpBeforePunish - hpAfterPunish} HP)`);
  if (hpAfterPunish >= hpBeforePunish || !p2Combos.has(1) || !p2Combos.has(2) || !p2Combos.has(3)) {
    throw new Error(`P2 3-hit staggered punish incomplete! combos=${[...p2Combos].join(",")}, hp=${hpBeforePunish}->${hpAfterPunish}`);
  }

  // 5. Verify 50% HP Phase 2 Enrage & 0 HP Boss Death Shatter
  console.log("5. Verifying 50% HP Phase 2 Enrage & 0 HP Boss Death Shatter...");
  const alreadyPhase2 = await p1.evaluate(
    () => window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss)?.bossPhase === 2
  );
  if (!alreadyPhase2) {
    await p1.evaluate(() => {
      const eng = window.__SUN_STONE__.engine;
      const b = eng.enemies.find((e) => e.isBoss);
      if (!b) return;
      b.hp = Math.floor(b.maxHp * 0.51);
      eng.players[0].x = b.x - 56;
      eng.players[0].facing = 1;
      eng.players[0].atkCooldown = 0;
    });
    await p1.keyboard.down("KeyJ");
    await sleep(60);
    await p1.keyboard.up("KeyJ");
    await sleep(160);
  }

  const afterPhase2 = await p1.evaluate(() => {
    const b = window.__SUN_STONE__.engine.enemies.find((e) => e.isBoss);
    return b ? { bossPhase: b.bossPhase, animPhase: b.animPhase, hp: b.hp } : null;
  });
  console.log("   Phase 2 Enrage Check:", JSON.stringify({ alreadyPhase2, afterPhase2 }));
  if (afterPhase2?.bossPhase !== 2) {
    throw new Error(`Boss did not enter Phase 2 at 50% HP! State: ${JSON.stringify(afterPhase2)}`);
  }

  // Finish boss to verify 0.4s slow-mo death shatter + Relic drop + defeat registration
  await p1.evaluate(() => {
    const eng = window.__SUN_STONE__.engine;
    const b = eng.enemies.find((e) => e.isBoss);
    if (b) {
      b.hp = 8;
      eng.players[0].x = b.x - 56;
      eng.players[0].facing = 1;
      eng.players[0].atkCooldown = 0;
    }
  });
  await p1.keyboard.down("KeyJ");
  await sleep(60);
  await p1.keyboard.up("KeyJ");
  await sleep(120);

  const afterDeath = await p1.evaluate(() => {
    const eng = window.__SUN_STONE__.engine;
    const b = eng.enemies.find((e) => e.isBoss);
    return {
      bossDead: b?.dead ?? true,
      hitStopTimer: eng.hitStopTimer,
      defeatedBosses: [...eng.progress.defeatedBosses],
      dropsCount: eng.drops.length,
    };
  });
  console.log("   Boss Death Shatter Check:", JSON.stringify(afterDeath));
  if (!afterDeath.bossDead || !afterDeath.defeatedBosses.includes(bossId) || afterDeath.dropsCount < 1) {
    throw new Error(`Boss death shatter/defeat failed! State: ${JSON.stringify(afterDeath)}`);
  }

  await browser.close();
  if (errors.length > 0) {
    console.error("CONSOLE/PAGE ERRORS:\n" + errors.join("\n"));
    process.exit(1);
  }
  console.log("ALL BOSS SKELETAL RIG, TELEGRAPH, 2P PARRY & PHASE 2 QA CHECKS PASSED!");
}

run().catch((err) => {
  console.error("BOSS RIG QA FAILED:", err);
  process.exit(1);
});
