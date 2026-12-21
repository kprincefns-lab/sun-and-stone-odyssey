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
  const browser = await chromium.launch({ headless: true });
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
    // =========================================================================
    // 1. LAUNCH TWO MOBILE LANDSCAPE PHONES (844x390) & CONNECT IN 1v1 DUEL
    // =========================================================================
    const ctx1 = await browser.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const ctx2 = await browser.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });

    const p1Page = await ctx1.newPage();
    const p2Page = await ctx2.newPage();
    attachLogs(p1Page, "P1-HOST");
    attachLogs(p2Page, "P2-GUEST");

    await p1Page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await p1Page.waitForSelector('[data-testid="btn-title-host-qr"]', { timeout: 15000 });
    await p1Page.click('[data-testid="btn-title-host-qr"]');
    await p1Page.waitForSelector('[data-testid="coop-join-url"]', { timeout: 15000 });

    // Switch Host to 1v1 DUEL (Bo5) inside QR Lobby Modal!
    await p1Page.click('[data-testid="btn-mode-duel"]');
    await p1Page.waitForTimeout(150);

    const joinUrl = (await p1Page.textContent('[data-testid="coop-join-url"]'))?.trim();
    assert(joinUrl && joinUrl.includes("?join=SUN-"), `Invalid QR join URL: ${joinUrl}`);
    console.log("Host 1v1 Duel QR Join URL:", joinUrl);

    // Close modal on P1 so gameplay canvas + Duel Scoreboard are live
    await p1Page.click('button[aria-label="Close Co-op modal"]');

    // Phone 2 opens exact QR join URL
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

    // Verify top-center Duel Scoreboard visible on both phones (0 — 0)
    await p1Page.waitForSelector('[data-testid="duel-scoreboard"]', { timeout: 6000 });
    await p2Page.waitForSelector('[data-testid="duel-scoreboard"]', { timeout: 6000 });
    await p1Page.waitForTimeout(350); // Let WebRTC peer-connect reset settle cleanly!
    const initP1Score = await p1Page.textContent('[data-testid="duel-score-p1"]');
    const initP2Score = await p1Page.textContent('[data-testid="duel-score-p2"]');
    assert(initP1Score?.trim() === "0" && initP2Score?.trim() === "0", `Expected 0-0 scoreboard, got ${initP1Score}-${initP2Score}`);
    console.log("Both phones live in 1v1 DUEL (Bo5) with scoreboard 0 — 0!");

    // =========================================================================
    // 2. VERIFY SLIDE UNDER 1-TILE STONE TUNNEL + DUCKING INCOMING PROJECTILE
    // =========================================================================
    const slideReport = await p1Page.evaluate(() => {
      const ss = window.__SUN_STONE__;
      const eng = ss.engine;
      const p1 = eng.players[0];
      const p2 = eng.players[1];

      p1.x = 418;
      p1.y = 560;
      p1.vx = 0;
      p1.vy = 0;
      p1.facing = 1;
      p1.onGround = true;
      p1.hp = 100;
      p1.invulnTimer = 0;
      p1.isSliding = false;
      p1.crouchUnderCeiling = false;
      p1.slideCooldown = 0;

      p2.x = 735;
      p2.y = 560;
      p2.vx = 0;
      p2.vy = 0;
      p2.facing = -1;
      p2.onGround = true;
      p2.hp = 100;
      p2.invulnTimer = 0;

      const empty = () => ({
        seq: 1,
        moveX: 0,
        moveY: 0,
        sprintHeld: false,
        jumpHeld: false,
        jumpPressed: false,
        dashPressed: false,
        slidePressed: false,
        parryPressed: false,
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

      // Step A: Prove standing P1 (54px tall) CANNOT walk through the 40px 1-tile stone tunnel!
      for (let i = 0; i < 18; i++) {
        eng.step({ ...empty(), moveX: 1, sprintHeld: true }, empty());
      }
      const blockedX = Math.round(p1.x);

      // Step B: Trigger Tactical Slide (Down + Dash) into the 1-tile tunnel while a mid-height projectile flies overhead!
      p1.x = 416;
      p1.y = 560;
      p1.vx = 0;
      p1.hp = 100;
      p1.invulnTimer = 0;
      eng.projectiles = [
        {
          id: 9001,
          owner: "p2",
          x: 640,
          y: 525, // 35px above floor -> hits standing (54px), flies cleanly over sliding (27px)!
          vx: -460,
          vy: 0,
          radius: 7,
          damage: 20,
          affix: "solar",
          color: "#fbbf24",
          life: 1.5,
          maxLife: 1.5,
          pierce: false,
          boomerang: false,
          ricochet: false,
          originX: 720,
          originY: 525,
          hitIds: [],
          bounces: 0,
        },
      ];

      eng.step({ ...empty(), moveX: 1, moveY: 1, dashPressed: true }, empty());
      let sawSliding = p1.isSliding;
      let sawUnderCeiling = false;
      let midSlideX = 0;
      let midSlideAnim = "";

      for (let i = 0; i < 30; i++) {
        eng.step({ ...empty(), moveX: 1 }, empty());
        if (p1.isSliding) sawSliding = true;
        if (p1.x > 460 && p1.x < 660 && !eng.hasStandingHeadroom(p1)) {
          sawUnderCeiling = true;
        }
        if (i === 14) {
          midSlideX = Math.round(p1.x);
          midSlideAnim = p1.animState;
        }
      }
      const projPassedSafely = p1.hp === 100;

      // Stage crystal-clear mid-tunnel slide + overhead arrow visual state for screenshot!
      p1.x = 535;
      p1.y = 560;
      p1.vx = 420;
      p1.facing = 1;
      p1.isSliding = true;
      p1.slideTimer = 0.25;
      p1.crouchUnderCeiling = true;
      p1.animState = "SLIDE";
      p2.x = 735;
      p2.y = 560;
      p2.facing = -1;
      p2.animState = "RANGED_SHOT";
      p2.rangedAnimTimer = 0.2;
      eng.projectiles = [
        {
          id: 9002,
          owner: "p2",
          x: 560,
          y: 525,
          vx: -380,
          vy: 0,
          radius: 9,
          damage: 20,
          affix: "solar",
          color: "#fbbf24",
          life: 1.0,
          maxLife: 1.0,
          pierce: false,
          boomerang: false,
          ricochet: false,
          originX: 730,
          originY: 525,
          hitIds: [],
          bounces: 0,
        },
      ];
      eng.floatingTexts = [];
      eng.addFloatingText(535, 494, "SLIDE UNDER!", "#38bdf8", 1.25);
      eng.cameraX = 160;
      eng.cameraY = 175;
      eng.hitStopTimer = 0.25; // Freeze briefly on exact showcase frame for crisp screenshot

      return {
        blockedX,
        sawSliding,
        sawUnderCeiling,
        midSlideX,
        midSlideAnim,
        projPassedSafely,
        p1Hp: p1.hp,
      };
    });

    console.log("Slide Tunnel & Projectile Duck Report:", slideReport);
    assert(slideReport.blockedX < 442, `Standing player should be blocked by 1-tile tunnel, got x=${slideReport.blockedX}`);
    assert(slideReport.sawSliding && slideReport.midSlideAnim === "SLIDE", `Expected SLIDE anim, got ${slideReport.midSlideAnim}`);
    assert(slideReport.sawUnderCeiling && slideReport.midSlideX > 460, `Expected player to slide inside 1-tile tunnel, midSlideX=${slideReport.midSlideX}`);
    assert(slideReport.projPassedSafely && slideReport.p1Hp === 100, `Sliding player should duck projectile with 0 dmg, hp=${slideReport.p1Hp}`);

    await p1Page.waitForTimeout(60);
    await p1Page.screenshot({ path: path.join(OUT_DIR, "slide_tunnel_combat.png") });
    console.log("Saved qa/slide_tunnel_combat.png");

    // =========================================================================
    // 3. VERIFY SLIDE-JUMP WAVE-DASH, UP-SLASH & SLIDE-UPPERCUT JUGGLE
    // =========================================================================
    const techReport = await p1Page.evaluate(() => {
      const ss = window.__SUN_STONE__;
      const eng = ss.engine;
      const p1 = eng.players[0];
      const p2 = eng.players[1];
      eng.hitStopTimer = 0;

      const empty = () => ({
        seq: 1,
        moveX: 0,
        moveY: 0,
        sprintHeld: false,
        jumpHeld: false,
        jumpPressed: false,
        dashPressed: false,
        slidePressed: false,
        parryPressed: false,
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

      // A) Slide-Jump ("Wave-Dash" 1.25x horizontal boost)
      p1.x = 240;
      p1.y = 560;
      p1.vx = 0;
      p1.vy = 0;
      p1.facing = 1;
      p1.onGround = true;
      p1.isSliding = false;
      p1.crouchUnderCeiling = false;
      p1.slideCooldown = 0;
      p1.invulnTimer = 0;
      eng.projectiles = [];

      eng.step({ ...empty(), moveX: 1, slidePressed: true }, empty());
      eng.step({ ...empty(), moveX: 1 }, empty());
      eng.step({ ...empty(), moveX: 1, jumpPressed: true, jumpHeld: true }, empty());
      const waveDashVx = Math.round(p1.vx);
      const waveDashVy = Math.round(p1.vy);

      // B) Up-Slash check
      p1.x = 260;
      p1.y = 560;
      p1.vx = 0;
      p1.vy = 0;
      p1.onGround = true;
      p1.atkCooldown = 0;
      p1.atkAnimTimer = 0;
      eng.step({ ...empty(), moveY: -1, atk1Pressed: true }, empty());
      const upSlashAnim = p1.animState;
      const upSlashDir = p1.attackDir;

      // C) Slide-Uppercut Launcher + Aerial Juggle on P2!
      p1.x = 260;
      p1.y = 560;
      p1.vx = 0;
      p1.vy = 0;
      p1.facing = 1;
      p1.onGround = true;
      p1.isSliding = false;
      p1.crouchUnderCeiling = false;
      p1.slideCooldown = 0;
      p1.atkCooldown = 0;
      p1.atkAnimTimer = 0;
      p1.activeMeleeTimer = 0;

      p2.x = 342;
      p2.y = 560;
      p2.vx = 0;
      p2.vy = 0;
      p2.facing = -1;
      p2.onGround = true;
      p2.hp = 100;
      p2.invulnTimer = 0;
      p2.parryTimer = 0;
      p2.activeMeleeTimer = 0;
      eng.slashArcs = [];
      eng.floatingTexts = [];

      eng.step({ ...empty(), moveX: 1, slidePressed: true }, empty());
      eng.step({ ...empty(), moveX: 1 }, empty());
      eng.step({ ...empty(), moveX: 1 }, empty());
      // Cancel slide directly into SLIDE_UPPERCUT!
      eng.step({ ...empty(), moveX: 1, atk1Pressed: true }, empty());
      const uppercutAnim = p1.animState;
      const uppercutDir = p1.attackDir;
      const p2LaunchedVy = Math.round(p2.vy);
      const p2HpAfterLaunch = p2.hp;

      // Step 5 ticks so P2 rockets visibly airborne while the blazing 3-layer Slide-Uppercut crescent is at peak glow!
      eng.hitStopTimer = 0;
      for (let i = 0; i < 5; i++) {
        eng.step(empty(), empty());
      }
      const p2AirY = Math.round(p2.y);
      eng.hitStopTimer = 0.25; // Hold peak uppercut crescent + airborne P2 frame for screenshot!

      return {
        waveDashVx,
        waveDashVy,
        upSlashAnim,
        upSlashDir,
        uppercutAnim,
        uppercutDir,
        p2LaunchedVy,
        p2AirY,
        p2HpAfterLaunch,
      };
    });

    console.log("Slide-Jump, Up-Slash & Uppercut Juggle Report:", techReport);
    assert(techReport.waveDashVx >= 395, `Expected Wave-Dash >= 395 px/s, got ${techReport.waveDashVx}`);
    assert(techReport.upSlashAnim === "UP_SLASH" && techReport.upSlashDir === "up", `Expected UP_SLASH, got ${techReport.upSlashAnim}/${techReport.upSlashDir}`);
    assert(techReport.uppercutAnim === "SLIDE_UPPERCUT" && techReport.uppercutDir === "slide_uppercut", `Expected SLIDE_UPPERCUT, got ${techReport.uppercutAnim}`);
    assert(techReport.p2LaunchedVy <= -400 && techReport.p2AirY < 535, `Expected P2 launched high into air, vy=${techReport.p2LaunchedVy}, y=${techReport.p2AirY}`);

    await p1Page.waitForTimeout(50);
    await p1Page.screenshot({ path: path.join(OUT_DIR, "slide_uppercut_juggle.png") });
    console.log("Saved qa/slide_uppercut_juggle.png");

    // =========================================================================
    // 4. VERIFY BLADE-ON-BLADE CLASH + P1 KO -> ROUND SCOREBOARD (1 — 0) -> R2
    // =========================================================================
    const clashReport = await p1Page.evaluate(() => {
      const ss = window.__SUN_STONE__;
      const eng = ss.engine;
      const p1 = eng.players[0];
      const p2 = eng.players[1];

      const empty = () => ({
        seq: 1,
        moveX: 0,
        moveY: 0,
        sprintHeld: false,
        jumpHeld: false,
        jumpPressed: false,
        dashPressed: false,
        slidePressed: false,
        parryPressed: false,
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

      p1.x = 248;
      p1.y = 560;
      p1.vx = 0;
      p1.vy = 0;
      p1.facing = 1;
      p1.onGround = true;
      p1.hp = 100;
      p1.invulnTimer = 0;
      p1.atkCooldown = 0;
      p1.atkAnimTimer = 0;
      p1.isSliding = false;
      p1.crouchUnderCeiling = false;

      p2.x = 308;
      p2.y = 560;
      p2.vx = 0;
      p2.vy = 0;
      p2.facing = -1;
      p2.onGround = true;
      p2.hp = 100;
      p2.invulnTimer = 0;
      p2.atkCooldown = 0;
      p2.atkAnimTimer = 0;
      p2.isSliding = false;
      p2.crouchUnderCeiling = false;

      eng.hitStopTimer = 0;
      eng.clashEvent = null;
      eng.slashArcs = [];
      eng.floatingTexts = [];
      eng.impactStarbursts = [];
      eng.ringBursts = [];

      // Simultaneous P1 & P2 melee swings!
      eng.step({ ...empty(), atk1Pressed: true }, { ...empty(), atk1Pressed: true });
      const actualHitStopMs = Math.round(eng.hitStopTimer * 1000);
      eng.hitStopTimer = 0.25; // Keep peak blinding clash starburst + shockwave ring visible for screenshot!

      return {
        clashTriggered: eng.clashEvent !== null,
        clashId: eng.clashEvent?.id ?? 0,
        p1Hp: p1.hp,
        p2Hp: p2.hp,
        p1RecoilVx: Math.round(p1.vx),
        p2RecoilVx: Math.round(p2.vx),
        hitStopMs: actualHitStopMs,
      };
    });

    console.log("Blade Clash Report:", clashReport);
    assert(clashReport.clashTriggered, "Expected Blade-on-Blade Clash event!");
    assert(clashReport.p1Hp === 100 && clashReport.p2Hp === 100, `Expected 0 damage on Blade Clash, got P1=${clashReport.p1Hp}, P2=${clashReport.p2Hp}`);
    assert(clashReport.p1RecoilVx < -200 && clashReport.p2RecoilVx > 200, `Expected mutual recoil knockback, got ${clashReport.p1RecoilVx}/${clashReport.p2RecoilVx}`);

    await p1Page.waitForTimeout(50);
    await p1Page.screenshot({ path: path.join(OUT_DIR, "pvp_duel_clash.png") });
    console.log("Saved qa/pvp_duel_clash.png");

    // Now have P1 land a lethal finishing blow to KO P2 and verify Round Scoreboard increments (1 — 0) on BOTH phones!
    await p1Page.evaluate(() => {
      const eng = window.__SUN_STONE__.engine;
      const p1 = eng.players[0];
      const p2 = eng.players[1];
      eng.hitStopTimer = 0;
      p1.x = 260;
      p1.y = 560;
      p1.facing = 1;
      p1.onGround = true;
      p1.atkCooldown = 0;
      p1.invulnTimer = 0;
      p1.activeMeleeTimer = 0;

      p2.x = 305;
      p2.y = 560;
      p2.facing = -1;
      p2.onGround = true;
      p2.hp = 10; // 1 hit away from KO!
      p2.invulnTimer = 0;
      p2.parryTimer = 0;
      p2.activeMeleeTimer = 0;

      eng.step(
        {
          seq: 1,
          moveX: 0,
          moveY: 0,
          jumpHeld: false,
          jumpPressed: false,
          dashPressed: false,
          atk1Pressed: true,
          atk2Pressed: false,
          grapplePressed: false,
          interactHeld: false,
          interactPressed: false,
          healPressed: false,
          dropPressed: false,
          warpPressed: false,
          ping: null,
        },
        {
          seq: 1,
          moveX: 0,
          moveY: 0,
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
        }
      );
    });

    // Wait for KO slow-mo freeze (0.42s) AND React HUD scoreboard DOM flush to show 1 — 0 on BOTH Host & Guest!
    await p1Page.waitForFunction(
      () => document.querySelector('[data-testid="duel-score-p1"]')?.textContent?.trim() === "1",
      { timeout: 6000 }
    );
    await p2Page.waitForFunction(
      () => document.querySelector('[data-testid="duel-score-p1"]')?.textContent?.trim() === "1",
      { timeout: 6000 }
    );

    const hostScoreAfterKo = await p1Page.textContent('[data-testid="duel-score-p1"]');
    const guestScoreAfterKo = await p2Page.textContent('[data-testid="duel-score-p1"]');
    console.log(`Scoreboard synced after KO -> Host P1=${hostScoreAfterKo}, Guest P1=${guestScoreAfterKo}`);
    assert(hostScoreAfterKo?.trim() === "1" && guestScoreAfterKo?.trim() === "1", "Round scoreboard should be 1 — 0 on both phones!");

    // Wait for 2.0s Round-End banner to auto-reset into Round 2 with refilled HP!
    await p1Page.waitForFunction(
      () => {
        const st = window.__SUN_STONE__?.getState();
        return st && st.duelState.round === 2 && st.duelState.phase === "fighting" && st.p1.hp === 100 && st.p2.hp === 100;
      },
      { timeout: 7000 }
    );
    console.log("Round 2 auto-started cleanly with both fighters refilled to 100 HP!");

    assert(errors.length === 0, `Console/page errors detected:\n${errors.join("\n")}`);
    assert(failedRequests.length === 0, `Failed requests detected:\n${failedRequests.join("\n")}`);

    console.log("ALL 2P PVP DUEL, BLADE CLASH & TACTICAL SLIDE QA CHECKS PASSED!");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
