"use client";

import React, { memo, useRef } from "react";
import {
  ArrowUp,
  Crosshair,
  Flame,
  Hand,
  Heart,
  Link2,
  Sword,
  Wind,
} from "lucide-react";

export interface TouchInputRef {
  moveX: number;
  moveY: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  dashPressed: boolean;
  slidePressed?: boolean;
  atk1Pressed: boolean;
  atk2Pressed: boolean;
  grapplePressed: boolean;
  interactHeld: boolean;
  interactPressed: boolean;
  healPressed: boolean;
}

interface Props {
  inputRef: React.MutableRefObject<TouchInputRef>;
  interactHint: string | null;
  gourdCharges: number;
  hasGrapple: boolean;
  hasSlam: boolean;
  onUnlockAudio: () => void;
}

const KNOB_IDLE_CLASS =
  "absolute h-12 w-12 rounded-full border-2 border-amber-200/50 bg-slate-800/70 will-change-transform";
const KNOB_ACTIVE_CLASS =
  "absolute h-12 w-12 rounded-full border-2 border-amber-300 bg-amber-400/50 shadow-[0_0_16px_rgba(251,191,36,0.6)] will-change-transform";

export const TouchControls = memo(function TouchControls({
  inputRef,
  interactHint,
  gourdCharges,
  hasGrapple,
  hasSlam,
  onUnlockAudio,
}: Props) {
  const stickPointerId = useRef<number | null>(null);
  const stickCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const wasDownRef = useRef(false);
  const lastDownFlickMs = useRef(0);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const knobActiveRef = useRef(false);

  const maxRadius = 38;

  const setKnobDom = (x: number, y: number, active: boolean) => {
    const el = knobRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    if (knobActiveRef.current !== active) {
      knobActiveRef.current = active;
      el.className = active ? KNOB_ACTIVE_CLASS : KNOB_IDLE_CLASS;
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    onUnlockAudio();
    if (stickPointerId.current !== null) return;
    stickPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    stickCenter.current = { x: cx, y: cy };
    updateStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.preventDefault();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stickPointerId.current) return;
    e.preventDefault();
    stickPointerId.current = null;
    wasDownRef.current = false;
    inputRef.current.moveX = 0;
    inputRef.current.moveY = 0;
    setKnobDom(0, 0, false);
  };

  const updateStick = (clientX: number, clientY: number) => {
    const dx = clientX - stickCenter.current.x;
    const dy = clientY - stickCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 2 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 2 ? Math.sin(ang) * clamped : 0;
    const nx = Math.abs(kx / maxRadius) > 0.14 ? kx / maxRadius : 0;
    const ny = Math.abs(ky / maxRadius) > 0.22 ? ky / maxRadius : 0;

    // Quick double-flick Down: triggers Slide when sprinting sideways, or snappy Drop-Through when centered!
    const isDown = ny > 0.65;
    if (isDown && !wasDownRef.current) {
      const now = performance.now();
      if (now - lastDownFlickMs.current < 280) {
        if (Math.abs(nx) >= 0.3) {
          inputRef.current.slidePressed = true;
        } else {
          inputRef.current.jumpPressed = true;
        }
        lastDownFlickMs.current = 0;
      } else {
        lastDownFlickMs.current = now;
      }
    }
    wasDownRef.current = isDown;

    inputRef.current.moveX = nx;
    inputRef.current.moveY = ny;
    setKnobDom(kx, ky, true);
  };

  const pressBtn = (key: keyof TouchInputRef, holdKey?: keyof TouchInputRef) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onUnlockAudio();
      (inputRef.current[key] as boolean) = true;
      if (holdKey) (inputRef.current[holdKey] as boolean) = true;
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      if (holdKey) (inputRef.current[holdKey] as boolean) = false;
    },
    onPointerCancel: () => {
      if (holdKey) (inputRef.current[holdKey] as boolean) = false;
    },
    onPointerLeave: () => {
      if (holdKey) (inputRef.current[holdKey] as boolean) = false;
    },
  });

  const handleInteractOrHeal = {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onUnlockAudio();
      if (interactHint) {
        inputRef.current.interactPressed = true;
        inputRef.current.interactHeld = true;
      } else {
        inputRef.current.healPressed = true;
      }
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      inputRef.current.interactHeld = false;
    },
    onPointerCancel: () => {
      inputRef.current.interactHeld = false;
    },
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none touch-none">
      {/* LEFT ZONE: Virtual Analog Stick (Zero React re-renders on pointermove!) */}
      <div
        data-testid="touch-stick"
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        className="pointer-events-auto absolute bottom-4 left-4 sm:bottom-5 sm:left-6 flex h-28 w-28 items-center justify-center rounded-full border border-amber-300/30 bg-slate-950/55"
        style={{
          marginLeft: "env(safe-area-inset-left)",
          marginBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <div className="h-14 w-14 rounded-full border border-amber-200/20" />
        <div
          ref={knobRef}
          className={KNOB_IDLE_CLASS}
          style={{ transform: "translate3d(0px, 0px, 0)" }}
        />
        <span className="pointer-events-none absolute -top-4 whitespace-nowrap text-[9px] font-bold tracking-wider text-amber-200/60 uppercase">
          Move / Slide ↓+Dash
        </span>
      </div>

      {/* Context Interact Toast above center-bottom when near shrine/chest/tablet */}
      {interactHint && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-amber-400/60 bg-slate-950/85 px-3.5 py-1 text-[11px] font-bold tracking-wide text-amber-200 shadow-lg">
          {interactHint}
        </div>
      )}

      {/* RIGHT ZONE: Ergonomic Action Arc */}
      <div
        className="pointer-events-auto absolute bottom-3 right-3 sm:bottom-5 sm:right-6 h-36 w-52"
        style={{
          marginRight: "env(safe-area-inset-right)",
          marginBottom: "env(safe-area-inset-bottom)",
        }}
      >
        {/* Grapple / Sun-Slam (Top Left of arc) */}
        <button
          type="button"
          data-testid="btn-grapple"
          aria-label="Grapple or Sun-Slam"
          {...pressBtn("grapplePressed")}
          className="absolute left-3 top-0 flex h-12 w-12 flex-col items-center justify-center rounded-full border border-violet-300/50 bg-violet-950/60 text-violet-100 active:scale-90 active:bg-violet-500/70"
        >
          {hasSlam ? <Flame className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
          <span className="text-[8px] font-extrabold uppercase">
            {hasGrapple ? "Silk" : "Hook"}
          </span>
        </button>

        {/* Secondary Ranged / Parry (Top Center-Right) */}
        <button
          type="button"
          data-testid="btn-secondary"
          aria-label="Ranged or Parry"
          {...pressBtn("atk2Pressed")}
          className="absolute left-[72px] top-1 flex h-12 w-12 flex-col items-center justify-center rounded-full border border-sky-300/55 bg-sky-950/60 text-sky-100 active:scale-90 active:bg-sky-500/70"
        >
          <Crosshair className="h-4 w-4" />
          <span className="text-[8px] font-extrabold uppercase">Bow/Pry</span>
        </button>

        {/* Heal / Context Interact (Top Far Right) */}
        <button
          type="button"
          data-testid="btn-interact"
          aria-label={interactHint ? "Interact" : "Healing Gourd"}
          {...handleInteractOrHeal}
          className={`absolute right-1 top-3 flex h-12 w-12 flex-col items-center justify-center rounded-full border active:scale-90 ${
            interactHint
              ? "animate-pulse border-amber-300 bg-amber-500/80 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.85)]"
              : "border-emerald-300/55 bg-emerald-950/60 text-emerald-100"
          }`}
        >
          {interactHint ? (
            <>
              <Hand className="h-4 w-4" />
              <span className="text-[8px] font-black uppercase">Use</span>
            </>
          ) : (
            <>
              <Heart className="h-4 w-4" />
              <span className="text-[8px] font-extrabold">{gourdCharges}</span>
            </>
          )}
        </button>

        {/* Dash (Bottom Left) */}
        <button
          type="button"
          data-testid="btn-dash"
          aria-label="Jaguar Wind-Dash"
          {...pressBtn("dashPressed")}
          className="absolute bottom-2 left-0 flex h-13 w-13 flex-col items-center justify-center rounded-full border border-teal-300/60 bg-teal-950/65 text-teal-100 active:scale-90 active:bg-teal-500/70"
        >
          <Wind className="h-5 w-5" />
          <span className="text-[8px] font-extrabold uppercase">Dash</span>
        </button>

        {/* Primary Attack (Center-Bottom Large) */}
        <button
          type="button"
          data-testid="btn-attack"
          aria-label="Primary Attack"
          {...pressBtn("atk1Pressed")}
          className="absolute bottom-1 left-[64px] flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-amber-300/80 bg-gradient-to-br from-amber-600/75 to-rose-700/75 text-amber-50 shadow-[0_0_18px_rgba(245,158,11,0.45)] active:scale-90"
        >
          <Sword className="h-6 w-6" />
          <span className="text-[9px] font-black uppercase">Strike</span>
        </button>

        {/* Jump (Bottom Right Large) */}
        <button
          type="button"
          data-testid="btn-jump"
          aria-label="Jump"
          {...pressBtn("jumpPressed", "jumpHeld")}
          className="absolute bottom-1 right-1 flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-emerald-300/80 bg-gradient-to-br from-emerald-600/70 to-teal-800/75 text-emerald-50 shadow-[0_0_18px_rgba(16,185,129,0.4)] active:scale-90"
        >
          <ArrowUp className="h-6 w-6" />
          <span className="text-[9px] font-black uppercase">Jump</span>
        </button>
      </div>
    </div>
  );
});
