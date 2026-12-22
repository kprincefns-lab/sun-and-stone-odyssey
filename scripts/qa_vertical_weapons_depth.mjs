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

  try {
    const ctx = await browser.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });
    page.on("pageerror", (err) => {
      errors.push(`pageerror: ${err.message}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("/api/coop")) {
        failedRequests.push(`HTTP ${res.status()} ${res.url()}`);
      }
    });

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('button:has-text("Start Expedition")', { timeout: 15000 });
    await page.click('button:has-text("Start Expedition")');
    await page.waitForFunction(() => !!window.__SUN_STONE__?.engine && !!window.__SUN_STONE__?.renderer, {
      timeout: 15000,
    });
    await page.waitForTimeout(700); // Allow textures & rigs to finish preloading

    // =========================================================================
    // 1. VERTICAL ROOM TRANSITION TEST: LOWER ROOM -> UPPER ROOM -> DESCENT
    //    Test both meroe_chamber -> meroe_vault AND meroe_vault -> zimbabwe_watch!
    // =========================================================================
    const vertReport = await page.evaluate(() => {
      const ss = window.__SUN_STONE__;
      const eng = ss.engine;
      const p = eng.players[0];

      // Helper to step N frames with a given PlayerInput
      const makeInput = (over = {}) => ({
        seq: 0,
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
        ...over,
      });

      const stepFrames = (n, inp = {}) => {
        for (let i = 0; i < n; i++) {
          eng.step(
            makeInput({ ...inp, jumpPressed: i === 0 ? !!inp.jumpPressed : false }),
            makeInput()
          );
        }
      };

      // A. Start in Royal Vault of Kush (meroe_vault), climb into openTop -> Savanna Watchtower (zimbabwe_watch)
      eng.loadRoom("meroe_vault", 620, 200, true);
      const vaultRoom = eng.getRoom();
      const upExit = vaultRoom.exits.find((e) => e.dir === "up");
      let topOpenCol = 15;
      for (let c = 2; c < vaultRoom.cols - 2; c++) {
        if (vaultRoom.grid[0][c] === ".") {
          topOpenCol = c + 1;
          break;
        }
      }
      const hasCeilingGrapple = vaultRoom.grappleRings.some((g) => g.y <= 140);

      p.x = topOpenCol * 40 + 20;
      p.y = 80; // standing on row-2 stepping ledge directly beneath ceiling opening
      p.vx = 0;
      p.vy = 0;
      p.onGround = true;

      // Single jump straight up into the ceiling opening!
      stepFrames(1, { jumpPressed: true, jumpHeld: true });
      let transitionedUp = false;
      let popUpVy = 0;
      let popUpLock = 0;
      for (let f = 0; f < 45; f++) {
        stepFrames(1, { jumpHeld: true });
        if (eng.roomId === "zimbabwe_watch") {
          transitionedUp = true;
          popUpVy = p.vy;
          popUpLock = p.downwardTransitionLock;
          break;
        }
      }

      // Let hero arc & land cleanly for 65 frames (~1.08s) with NO input — must stay in zimbabwe_watch!
      stepFrames(65, {});
      const stayedInUpperRoom = eng.roomId === "zimbabwe_watch";
      const landedSafely = p.onGround && p.y < 590;

      // Now walk toward the openBottom shaft and descend cleanly back into meroe_vault!
      const upperRoom = eng.getRoom();
      let botShaftX = 620;
      for (let c = 2; c < upperRoom.cols - 2; c++) {
        if (upperRoom.grid[15][c] === ".") {
          botShaftX = (c + 1.5) * 40;
          break;
        }
      }
      p.x = botShaftX;
      p.y = 540;
      p.vy = 120;
      p.onGround = false;
      p.downwardTransitionLock = 0;
      let descendedCleanly = false;
      for (let f = 0; f < 45; f++) {
        stepFrames(1, {});
        if (eng.roomId === "meroe_vault") {
          descendedCleanly = true;
          break;
        }
      }

      // B. Also verify Tikal Canopy Steps (tikal_canopy) -> Tenochtitlan Causeway (tenoch_causeway) climb!
      eng.loadRoom("tikal_canopy", 520, 120, true);
      const tkRoom = eng.getRoom();
      let tkTopCol = 13;
      for (let c = 2; c < tkRoom.cols - 2; c++) {
        if (tkRoom.grid[0][c] === ".") {
          tkTopCol = c + 1;
          break;
        }
      }
      p.x = tkTopCol * 40 + 20;
      p.y = 80;
      p.vx = 0;
      p.vy = 0;
      p.onGround = true;
      stepFrames(1, { jumpPressed: true, jumpHeld: true });
      let tikalToTenoch = false;
      for (let f = 0; f < 45; f++) {
        stepFrames(1, { jumpHeld: true });
        if (eng.roomId === "tenoch_causeway") {
          tikalToTenoch = true;
          break;
        }
      }
      stepFrames(65, {});
      const stayedInTenoch = eng.roomId === "tenoch_causeway";

      return {
        hasUpExit: !!upExit,
        hasCeilingGrapple,
        transitionedUp,
        popUpVy: Math.round(popUpVy),
        popUpLock: Number(popUpLock.toFixed(2)),
        stayedInUpperRoom,
        landedSafely,
        descendedCleanly,
        tikalToTenoch,
        stayedInTenoch,
      };
    });

    console.log("Vertical Transition Report:", JSON.stringify(vertReport));
    assert(vertReport.hasUpExit, "meroe_vault missing up exit");
    assert(vertReport.hasCeilingGrapple, "meroe_vault missing Silk-Grapple Ring beneath ceiling exit");
    assert(vertReport.transitionedUp, "Player failed to ascend from meroe_vault into zimbabwe_watch");
    assert(vertReport.popUpVy <= -450, `Expected ceiling pop-up boost vy <= -450, got ${vertReport.popUpVy}`);
    assert(vertReport.popUpLock >= 0.3, `Expected downwardTransitionLock >= 0.30s, got ${vertReport.popUpLock}`);
    assert(vertReport.stayedInUpperRoom && vertReport.landedSafely, "Player fell back down instead of landing safely on upper ledge!");
    assert(vertReport.descendedCleanly, "Player failed to descend cleanly back into meroe_vault");
    assert(vertReport.tikalToTenoch && vertReport.stayedInTenoch, "Failed Tikal Canopy -> Tenochtitlan Causeway climb!");

    // =========================================================================
    // 2. WEAPON-SPECIFIC COMBOS VERIFICATION + CONTACT SHEET (qa/weapon_combos_sheet.png)
    //    Capture LIVE mid-swing gameplay frames across all 6 weapon classes!
    // =========================================================================
    const comboResult = await page.evaluate(() => {
      const ss = window.__SUN_STONE__;
      const eng = ss.engine;
      const ren = ss.renderer;
      const p = eng.players[0];

      // Put hero on a clean flat sandstone platform in Royal Vault of Kush for vivid weapon contrast!
      eng.loadRoom("meroe_vault", 360, 560, true);
      eng.progress.unlockedRelics = ["dash", "grapple", "slam"];

      const blank = (over = {}) => ({
        seq: 0,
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
        ...over,
      });

      const triggerCombo = (weaponId, targetStep) => {
        p.primary = { id: weaponId, rarity: "Relic" };
        p.activeWeaponDisplay = weaponId;
        p.x = 340;
        p.y = 560;
        p.vx = 0;
        p.vy = 0;
        p.facing = 1;
        p.onGround = true;
        p.comboStep = 0;
        p.comboWindowTimer = 0;
        p.atkCooldown = 0;
        p.atkAnimTimer = 0;
        p.flurryHitsLeft = 0;
        p.isSliding = false;
        eng.slashArcs.length = 0;
        eng.projectiles.length = 0;
        eng.ringBursts.length = 0;
        eng.particles.length = 0;
        eng.hitStopTimer = 0;

        // Place target dummy enemy in front (and clone a second enemy behind for 360-degree Polearm test!)
        const eFront = eng.enemies[0];
        if (eFront) {
          eFront.dead = false;
          eFront.hp = 500;
          eFront.maxHp = 500;
          eFront.x = 435;
          eFront.y = 560;
          eFront.vx = 0;
          eFront.vy = 0;
          eFront.state = "idle";
          eFront.animPhase = "IDLE";
          eFront.stateTimer = 5;
        }
        if (eng.enemies.length < 2 && eFront) {
          eng.enemies.push({
            ...eFront,
            id: "qa_back_dummy",
            isBoss: false,
            x: 265,
            y: 560,
            hp: 500,
            maxHp: 500,
            statuses: [],
          });
        }
        const eBack = eng.enemies[1];
        if (eBack) {
          eBack.dead = false;
          eBack.hp = 500;
          eBack.maxHp = 500;
          eBack.x = 265;
          eBack.y = 560;
          eBack.vx = 0;
          eBack.vy = 0;
          eBack.state = "idle";
          eBack.animPhase = "IDLE";
          eBack.stateTimer = 5;
        }

        // Warm up idle pose
        for (let i = 0; i < 6; i++) eng.step(blank(), blank());

        // Chain combo hits up to targetStep
        for (let stepIdx = 1; stepIdx <= targetStep; stepIdx++) {
          p.atkCooldown = 0;
          p.x = 340;
          p.y = 560;
          p.onGround = true;
          eng.hitStopTimer = 0;
          if (eFront) {
            eFront.hp = 500;
            eFront.x = 435;
          }
          if (eBack) {
            eBack.hp = 500;
            eBack.x = 265;
          }
          eng.step(blank({ atk1Pressed: true }), blank());
          if (stepIdx < targetStep) {
            // Advance past active window to chain cleanly into next hit
            for (let f = 0; f < 10; f++) {
              eng.hitStopTimer = 0;
              eng.step(blank(), blank());
            }
          }
        }

        // Advance 4 frames into peak active swing snap!
        for (let f = 0; f < 4; f++) {
          eng.hitStopTimer = 0;
          eng.step(blank(), blank());
        }

        const metrics = {
          weaponId,
          step: p.comboStep,
          animState: p.animState,
          vfxKind: eng.slashArcs[eng.slashArcs.length - 1]?.vfxKind ?? "none",
          backEnemyDamaged: eBack ? eBack.hp < 500 : false,
          frontEnemyDamaged: eFront ? eFront.hp < 500 : false,
          flurryScheduled: (p.flurryHitsLeft ?? 0) > 0,
          boomerangSpawned: eng.projectiles.some((pr) => pr.boomerang),
          dashThroughVel: Math.round(p.vx),
        };

        // Render a clean snapshot at 360x220 centered on the hero & slash VFX
        const snap = document.createElement("canvas");
        snap.width = 360;
        snap.height = 220;
        const sctx = snap.getContext("2d");
        eng.cameraX = Math.max(0, p.x - 170);
        eng.cameraY = Math.max(0, p.y - 165);
        ren.render(sctx, 360, 220, eng, 1, 1 / 60);

        return { metrics, snap };
      };

      const panels = [
        { weaponId: "benin_halberd", step: 2, label: "BENIN HALBERD — HIT 2: 360° HELICOPTER CLEAVE" },
        { weaponId: "benin_halberd", step: 3, label: "BENIN HALBERD — HIT 3: VAULTING POLEARM SLAM" },
        { weaponId: "macuahuitl", step: 3, label: "AZTEC MACUAHUITL — HIT 3: OBSIDIAN EXECUTION" },
        { weaponId: "zulu_iklwa", step: 2, label: "ZULU IKLWA — HIT 2: TRIPLE-JAB FLURRY" },
        { weaponId: "zulu_iklwa", step: 3, label: "ZULU IKLWA — HIT 3: ARMOR-PIERCING LUNGE" },
        { weaponId: "jade_daggers", step: 3, label: "JADE TWIN-DAGGERS — HIT 3: CROSS-X REND" },
        { weaponId: "jade_daggers", step: 4, label: "JADE TWIN-DAGGERS — HIT 4: SPIN-DASH CUT" },
        { weaponId: "shango_oshe", step: 2, label: "SHANGO DOUBLE-AXE — HIT 2: THUNDER-SLAM" },
        { weaponId: "mambele_kpinga", step: 3, label: "MAMBELE KPINGA — HIT 3: BOOMERANG THROW" },
      ];

      const results = [];
      const cols = 3;
      const rows = 3;
      const pw = 360;
      const ph = 220;
      const pad = 8;
      const sheet = document.createElement("canvas");
      sheet.width = cols * pw + (cols + 1) * pad;
      sheet.height = rows * ph + (rows + 1) * pad + 34;
      const g = sheet.getContext("2d");
      g.fillStyle = "#080b16";
      g.fillRect(0, 0, sheet.width, sheet.height);
      g.fillStyle = "#fde047";
      g.font = "bold 16px sans-serif";
      g.textAlign = "center";
      g.fillText("SUN & STONE — 6 WEAPON-SPECIFIC COMBO TREES (LIVE ENGINE & SKELETAL VFX)", sheet.width / 2, 23);

      panels.forEach((cfg, idx) => {
        const { metrics, snap } = triggerCombo(cfg.weaponId, cfg.step);
        results.push(metrics);
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const dx = pad + col * (pw + pad);
        const dy = 34 + pad + row * (ph + pad);
        g.drawImage(snap, dx, dy);
        g.strokeStyle = "rgba(251, 191, 36, 0.55)";
        g.lineWidth = 2;
        g.strokeRect(dx, dy, pw, ph);
        g.fillStyle = "rgba(7, 10, 20, 0.84)";
        g.fillRect(dx, dy + ph - 24, pw, 24);
        g.fillStyle = "#f8fafc";
        g.font = "bold 11px sans-serif";
        g.textAlign = "left";
        g.fillText(cfg.label, dx + 8, dy + ph - 8);
      });

      return { results, dataUrl: sheet.toDataURL("image/png") };
    });

    const sheetBuf = Buffer.from(comboResult.dataUrl.replace(/^data:image\/png;base64,/, ""), "base64");
    fs.writeFileSync(path.join(OUT_DIR, "weapon_combos_sheet.png"), sheetBuf);
    console.log("Weapon Combo Metrics:", JSON.stringify(comboResult.results, null, 2));

    // Strictly assert every unique weapon combo mechanic!
    const halberd2 = comboResult.results.find((r) => r.weaponId === "benin_halberd" && r.step === 2);
    const mac3 = comboResult.results.find((r) => r.weaponId === "macuahuitl" && r.step === 3);
    const iklwa2 = comboResult.results.find((r) => r.weaponId === "zulu_iklwa" && r.step === 2);
    const daggers4 = comboResult.results.find((r) => r.weaponId === "jade_daggers" && r.step === 4);
    const shango2 = comboResult.results.find((r) => r.weaponId === "shango_oshe" && r.step === 2);
    const mambele3 = comboResult.results.find((r) => r.weaponId === "mambele_kpinga" && r.step === 3);

    assert(halberd2?.vfxKind === "polearm_360" && halberd2.backEnemyDamaged, "Halberd Hit 2 must be 360° hitting behind!");
    assert(mac3?.vfxKind === "macuahuitl_exec", "Macuahuitl Hit 3 must trigger macuahuitl_exec!");
    assert(iklwa2?.vfxKind === "iklwa_flurry" && iklwa2.flurryScheduled, "Iklwa Hit 2 must schedule triple-jab flurry!");
    assert(daggers4?.animState === "COMBO_4" && daggers4.vfxKind === "dagger_spindash", "Jade Daggers must reach COMBO_4 spin-dash!");
    assert(shango2?.vfxKind === "shango_thunder", "Shango Axe Hit 2 must trigger shango_thunder!");
    assert(mambele3?.vfxKind === "mambele_throw" && mambele3.boomerangSpawned, "Mambele Hit 3 must throw boomerang!");

    // =========================================================================
    // 3. SILKSONG LAYERED DEPTH IN ROYAL VAULT OF KUSH (qa/silksong_kush_depth.png) + >=55 FPS GATE
    // =========================================================================
    await page.evaluate(() => {
      const ss = window.__SUN_STONE__;
      const eng = ss.engine;
      eng.loadRoom("meroe_vault", 360, 560, true);
      eng.toasts.length = 0;
      const p = eng.players[0];
      p.primary = { id: "benin_halberd", rarity: "Relic" };
      p.activeWeaponDisplay = "benin_halberd";
      p.x = 360;
      p.y = 560;
      p.facing = 1;
      p.hp = p.maxHp;
      eng.cameraX = 120;
      eng.cameraY = 180;
    });

    // Allow 400ms for room cache bake & GC settle after contact sheet export, then measure steady-state FPS!
    await page.waitForTimeout(400);
    const fpsStats = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const times = [];
          const start = performance.now();
          function tick(now) {
            times.push(now);
            if (now - start >= 2200) {
              const deltas = [];
              for (let i = 1; i < times.length; i++) deltas.push(times[i] - times[i - 1]);
              const avgDelta = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
              const fps = 1000 / Math.max(1, avgDelta);
              resolve({ fps: Number(fps.toFixed(1)), frames: times.length });
            } else {
              requestAnimationFrame(tick);
            }
          }
          requestAnimationFrame(tick);
        })
    );
    console.log("Royal Vault of Kush Live FPS:", JSON.stringify(fpsStats));
    assert(fpsStats.fps >= 55, `Expected >= 55 FPS in Royal Vault of Kush, got ${fpsStats.fps}`);

    await page.screenshot({ path: path.join(OUT_DIR, "silksong_kush_depth.png") });
    console.log("Saved qa/weapon_combos_sheet.png and qa/silksong_kush_depth.png!");

    assert(errors.length === 0, `Console/Page errors detected: ${errors.join("; ")}`);
    assert(failedRequests.length === 0, `Failed HTTP requests: ${failedRequests.join("; ")}`);
    console.log("ALL VERTICAL TRANSITION, 6 WEAPON COMBO & SILKSONG DEPTH QA CHECKS PASSED!");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
