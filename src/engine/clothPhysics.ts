export interface ClothNode {
  x: number;
  y: number;
  ox: number;
  oy: number;
}

export interface CapeStyle {
  topColor: string;
  midColor: string;
  hemColor: string;
  trimColor: string;
  glowColor: string;
  featheredHem: boolean;
}

export const P1_CAPE_STYLE: CapeStyle = {
  topColor: "#0f766e",
  midColor: "#14b8a6",
  hemColor: "#2dd4bf",
  trimColor: "#fbbf24",
  glowColor: "rgba(45, 212, 191, 0.55)",
  featheredHem: true,
};

export const P2_CAPE_STYLE: CapeStyle = {
  topColor: "#7f1d1d",
  midColor: "#b91c1c",
  hemColor: "#dc2626",
  trimColor: "#f59e0b",
  glowColor: "rgba(251, 191, 36, 0.5)",
  featheredHem: false,
};

/**
 * 6-Node Verlet spring-chain cloth simulator for expressive Dead Cells / Silksong capes.
 * Responds dynamically to idle breeze, sprint flutter, jump/fall billowing, and dash streams.
 */
export class CapeClothChain {
  public nodes: ClothNode[] = [];
  private readonly nodeCount = 6;
  private readonly segLen = 7.4;
  private initialized = false;
  private phase = Math.random() * Math.PI * 2;
  private prevAnchorX = 0;
  private prevAnchorY = 0;
  private prevFacing: 1 | -1 = 1;

  public reset(anchorX: number, anchorY: number, facing: 1 | -1) {
    this.nodes = [];
    for (let i = 0; i < this.nodeCount; i++) {
      const x = anchorX - facing * i * this.segLen * 0.72;
      const y = anchorY + i * this.segLen * 0.68;
      this.nodes.push({ x, y, ox: x, oy: y });
    }
    this.prevAnchorX = anchorX;
    this.prevAnchorY = anchorY;
    this.prevFacing = facing;
    this.initialized = true;
  }

  public update(
    anchorX: number,
    anchorY: number,
    vx: number,
    vy: number,
    facing: 1 | -1,
    dashingOrGrappling: boolean,
    dt: number,
    opts?: { isSprinting?: boolean; isSliding?: boolean; jumpPhase?: string; slashImpulse?: number }
  ) {
    if (!this.initialized || Math.hypot(anchorX - this.prevAnchorX, anchorY - this.prevAnchorY) > 120) {
      this.reset(anchorX, anchorY, facing);
      return;
    }

    const stepDt = Math.min(dt, 1 / 30);
    const speedX = Math.abs(vx);
    const isSliding = !!opts?.isSliding;
    const isSprinting = !!opts?.isSprinting || speedX >= 330;
    const jumpPhase = opts?.jumpPhase ?? "none";
    const slashImpulse = opts?.slashImpulse ?? 0;
    const speedNorm = Math.min(1.45, speedX / 300);

    this.phase +=
      stepDt *
      (3.4 + speedNorm * (isSliding ? 21.0 : isSprinting ? 18.5 : 12.5) + (dashingOrGrappling ? 12 : 0));

    // Direction-flip forward whip impulse
    const flipped = facing !== this.prevFacing;
    this.prevFacing = facing;

    // Pin root node 0 to exact shoulder cape_anchor
    this.nodes[0].x = anchorX;
    this.nodes[0].y = anchorY;
    this.nodes[0].ox = anchorX;
    this.nodes[0].oy = anchorY;

    const damping = dashingOrGrappling || isSliding ? 0.83 : isSprinting ? 0.86 : 0.89;
    // Dynamic vertical gravity: flat horizontal whip on slide, stream on sprint, float at apex, billow in fast fall!
    let gravity = 540;
    if (isSliding) gravity = -65;
    else if (dashingOrGrappling) gravity = 90;
    else if (jumpPhase === "fall" || vy > 180) gravity = -420;
    else if (jumpPhase === "apex") gravity = -160;
    else if (isSprinting) gravity = 155;

    // Wind + aerodynamic drag behind character
    const idleWindX = -facing * (95 + Math.sin(this.phase) * 32);
    const sprintBoost = isSliding ? 480 : isSprinting ? 320 : 0;
    const runDragX =
      -vx * (isSliding ? 2.0 : isSprinting ? 1.75 : 1.35) -
      facing * (speedNorm * 240 + sprintBoost + (dashingOrGrappling ? 580 : 0));
    const totalWindX = speedX > 24 || dashingOrGrappling || isSliding ? runDragX : idleWindX;

    // Vertical billow during freefall vs downward trail on explosive jump launch
    const fallLiftY =
      jumpPhase === "fall" || vy > 180
        ? -Math.min(720, Math.max(360, vy * 1.25))
        : jumpPhase === "apex"
          ? -240
          : vy < -120
            ? Math.min(420, -vy * 0.65)
            : 0;

    for (let i = 1; i < this.nodeCount; i++) {
      const n = this.nodes[i];
      const frac = i / (this.nodeCount - 1);
      const curVx = (n.x - n.ox) * damping;
      const curVy = (n.y - n.oy) * damping;

      n.ox = n.x;
      n.oy = n.y;

      // Sinusoidal ribbon wave flutter scaled by horizontal speed + violent snap during sprint/combo/slide
      const waveAmp = (48 + speedNorm * (isSliding ? 140 : isSprinting ? 235 : 165) + (dashingOrGrappling ? 120 : 0)) * frac;
      const waveY = Math.sin(this.phase - i * (isSprinting || isSliding ? 1.25 : 1.0)) * waveAmp;
      const waveX = Math.cos(this.phase * 0.7 - i * 0.9) * (22 + speedNorm * 48) * frac;
      const flipWhipX = flipped ? facing * 120 * frac : 0;
      const slashWhipX = slashImpulse !== 0 ? -facing * slashImpulse * 540 * frac : 0;

      const ax = totalWindX * (0.68 + 0.58 * frac) + flipWhipX + slashWhipX + waveX;
      const ay = gravity + fallLiftY * frac + waveY;

      n.x += curVx + ax * stepDt * stepDt;
      n.y += curVy + ay * stepDt * stepDt;
    }

    // Distance constraint solver (5 iterations = silky smooth zero-kink cloth)
    const targetLen = dashingOrGrappling || isSliding ? this.segLen * 1.15 : isSprinting ? this.segLen * 1.08 : this.segLen;
    for (let iter = 0; iter < 5; iter++) {
      this.nodes[0].x = anchorX;
      this.nodes[0].y = anchorY;

      for (let i = 0; i < this.nodeCount - 1; i++) {
        const a = this.nodes[i];
        const b = this.nodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const diff = (dist - targetLen) / dist;

        if (i === 0) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.35;
          a.y += dy * diff * 0.35;
          b.x -= dx * diff * 0.65;
          b.y -= dy * diff * 0.65;
        }
      }
    }

    this.prevAnchorX = anchorX;
    this.prevAnchorY = anchorY;
  }

  /**
   * Renders the 6-node Verlet chain as a smooth quadratic-spline dual-layer flowing cloth ribbon
   * with dark ink outline, cultural color gradient, and glowing inner trim stripe.
   */
  public render(
    ctx: CanvasRenderingContext2D,
    style: CapeStyle,
    facing: 1 | -1,
    dashing: boolean
  ) {
    if (this.nodes.length < 2) return;

    const topEdge: Array<{ x: number; y: number }> = [];
    const botEdge: Array<{ x: number; y: number }> = [];
    const trimTop: Array<{ x: number; y: number }> = [];
    const trimBot: Array<{ x: number; y: number }> = [];

    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const prev = this.nodes[Math.max(0, i - 1)];
      const next = this.nodes[Math.min(this.nodes.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;

      let nx = -ty;
      let ny = tx;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
      }

      const frac = i / (this.nodes.length - 1);
      // Graceful billowing S-curve width: narrow at shoulder collar, flowing at mid-cape, tapered tip
      const billow = Math.sin(frac * Math.PI * 0.85);
      const halfW = (dashing ? 3.4 : 4.2) + billow * (dashing ? 4.2 : 8.0);
      const topW = halfW * 0.34;
      const botW = halfW * 1.1;

      topEdge.push({ x: n.x - nx * topW, y: n.y - ny * topW });
      botEdge.push({ x: n.x + nx * botW, y: n.y + ny * botW });

      trimTop.push({ x: n.x + nx * (botW * 0.58), y: n.y + ny * (botW * 0.58) });
      trimBot.push({ x: n.x + nx * (botW * 0.92), y: n.y + ny * (botW * 0.92) });
    }

    const traceSmoothForward = (pts: Array<{ x: number; y: number }>, moveFirst: boolean) => {
      if (moveFirst) ctx.moveTo(pts[0].x, pts[0].y);
      else ctx.lineTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const end = pts[pts.length - 1];
      ctx.lineTo(end.x, end.y);
    };

    const traceSmoothReverse = (pts: Array<{ x: number; y: number }>) => {
      const rev = [...pts].reverse();
      ctx.lineTo(rev[0].x, rev[0].y);
      for (let i = 1; i < rev.length - 1; i++) {
        const mx = (rev[i].x + rev[i + 1].x) * 0.5;
        const my = (rev[i].y + rev[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(rev[i].x, rev[i].y, mx, my);
      }
      ctx.lineTo(rev[rev.length - 1].x, rev[rev.length - 1].y);
    };

    const first = this.nodes[0];
    const last = this.nodes[this.nodes.length - 1];

    ctx.save();
    if (dashing) {
      ctx.shadowColor = style.glowColor;
      ctx.shadowBlur = 12;
    }

    const grad = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    grad.addColorStop(0, style.topColor);
    grad.addColorStop(0.55, style.midColor);
    grad.addColorStop(1, style.hemColor);

    const buildCapePath = () => {
      ctx.beginPath();
      traceSmoothForward(topEdge, true);
      if (style.featheredHem) {
        const tipTop = topEdge[topEdge.length - 1];
        const tipBot = botEdge[botEdge.length - 1];
        ctx.lineTo((tipTop.x + tipBot.x) * 0.5 - facing * 4.5, (tipTop.y + tipBot.y) * 0.5);
      }
      traceSmoothReverse(botEdge);
      ctx.closePath();
    };

    buildCapePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner gold/marigold trim stripe along lower edge
    ctx.beginPath();
    traceSmoothForward(trimTop, true);
    traceSmoothReverse(trimBot);
    ctx.closePath();
    ctx.fillStyle = style.trimColor;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Bold Dead Cells dark ink outline
    buildCapePath();
    ctx.strokeStyle = "#090c14";
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round";
    ctx.stroke();

    ctx.restore();
  }
}
