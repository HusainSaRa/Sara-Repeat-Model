import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Award } from 'lucide-react';
import { motion } from 'motion/react';
import type { AuthUser } from '../types';

interface LoginCelebrationOverlayProps {
  user: AuthUser;
  onComplete: () => void;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
}

const CONFETTI_COLORS = [
  '#fbbf24', // amber-400
  '#f472b6', // pink-400
  '#34d399', // emerald-400
  '#38bdf8', // sky-400
  '#a78bfa', // violet-400
  '#fb7185', // rose-400
  '#fde047', // yellow-300
];

const DURATION_MS = 5000;

export function LoginCelebrationOverlay({ user, onComplete }: LoginCelebrationOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const remaining = Math.max(0, Math.ceil((DURATION_MS - elapsed) / 1000));
      setSecondsLeft(remaining);
      if (elapsed >= DURATION_MS) {
        window.clearInterval(timer);
        onCompleteRef.current();
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const pieces: ConfettiPiece[] = [];
    const spawnBurst = (originX: number, originY: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
        const speed = 5 + Math.random() * 11;
        pieces.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          width: 7 + Math.random() * 6,
          height: 11 + Math.random() * 7,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          rotationSpeed: (Math.random() - 0.5) * 0.22,
          opacity: 0.95,
        });
      }
    };

    const w = window.innerWidth;
    const h = window.innerHeight;
    spawnBurst(w * 0.2, h * 0.72, 48);
    spawnBurst(w * 0.5, h * 0.68, 64);
    spawnBurst(w * 0.8, h * 0.72, 48);

    // Top confetti shower pieces
    for (let i = 0; i < 65; i++) {
      pieces.push({
        x: Math.random() * w,
        y: -20 - Math.random() * h * 0.6,
        vx: (Math.random() - 0.5) * 2.2,
        vy: 2.2 + Math.random() * 3.4,
        width: 7 + Math.random() * 6,
        height: 10 + Math.random() * 6,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.16,
        opacity: 0.9,
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.16; // gentle gravity
        p.vx *= 0.992;
        p.rotation += p.rotationSpeed;

        if (p.y > window.innerHeight + 30) {
          p.y = -20;
          p.x = Math.random() * window.innerWidth;
          p.vy = 2.2 + Math.random() * 2.5;
          p.vx = (Math.random() - 0.5) * 2;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
        ctx.restore();
      }

      animationFrameId = window.requestAnimationFrame(render);
    };

    animationFrameId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome celebration"
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-gradient-to-br from-indigo-950 via-violet-950 to-teal-950 text-white overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-2xl rounded-3xl border border-white/20 bg-white/10 backdrop-blur-xl px-6 py-10 sm:px-12 sm:py-14 text-center shadow-2xl"
      >
        <div className="mx-auto mb-6 w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 flex items-center justify-center shadow-xl shadow-amber-500/30">
          <Award className="w-8 h-8 text-indigo-950" />
        </div>

        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight text-balance mb-4">
          Welcome to Sara Repeat Model Requirements
        </h1>

        <p className="text-2xl sm:text-3xl font-bold text-amber-300 tracking-tight mb-5">
          Welcome, {user.userId}!
        </p>

        <div className="flex items-center justify-center gap-2.5 text-sm font-medium text-indigo-200 mb-8">
          <span>Signed in as {user.userId}</span>
          <span aria-hidden="true">&middot;</span>
          <span>Role: {user.role}</span>
          <span aria-hidden="true">&middot;</span>
          <span>Shop: {user.shop}</span>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <button
            type="button"
            onClick={onComplete}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm text-indigo-950 bg-gradient-to-r from-amber-300 to-amber-400 hover:from-amber-200 hover:to-amber-300 shadow-lg shadow-amber-500/25 transition-transform active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Continue to Workspace</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <span className="text-xs font-mono tabular-nums text-indigo-200">
            Entering workspace in {secondsLeft}s
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
}
