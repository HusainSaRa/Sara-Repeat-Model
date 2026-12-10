import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { AuthUser } from '../types';

interface LoginCelebrationOverlayProps {
  user: AuthUser;
  onComplete: () => void;
}

const WELCOME_LOGO_SRC = '/assets/aistudio/WhatsApp_Image_2026-12-09_at_3.37.23_PM_7979aeec.jpeg';
const DURATION_MS = 3000;

export function LoginCelebrationOverlay({ user, onComplete }: LoginCelebrationOverlayProps) {
  const [secondsLeft, setSecondsLeft] = useState(3);
  const [imgError, setImgError] = useState(false);
  const shouldReduceMotion = useReducedMotion();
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

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome screen"
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-gradient-to-br from-indigo-100 via-violet-100 to-teal-100 text-indigo-950 overflow-y-auto"
    >
      {/* Top-Right Corner Countdown */}
      <div className="fixed top-5 right-6 z-20 text-sm font-mono font-semibold tabular-nums text-indigo-700">
        {secondsLeft}s
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-xl rounded-3xl border border-indigo-200/80 bg-white/80 backdrop-blur-xl px-6 py-10 sm:px-10 sm:py-12 text-center shadow-xl"
      >
        <motion.div
          initial={shouldReduceMotion ? { scale: 1 } : { rotate: 0, scale: 0.88 }}
          animate={shouldReduceMotion ? { scale: 1 } : { rotate: 360, scale: 1 }}
          transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mb-7 w-48 h-48 sm:w-56 sm:h-56 rounded-full bg-white border-4 border-indigo-200/70 shadow-lg p-6 flex items-center justify-center overflow-hidden"
        >
          {!imgError ? (
            <img
              src={WELCOME_LOGO_SRC}
              alt="Sara Logo"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="max-w-full max-h-full w-auto h-auto object-contain"
            />
          ) : (
            <span className="font-display text-4xl font-extrabold text-blue-600">Sara</span>
          )}
        </motion.div>

        <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-indigo-950 leading-tight text-balance mb-3">
          Welcome to Sara Repeat Model Requirements
        </h1>

        <p className="text-xl sm:text-2xl font-bold text-violet-700 tracking-tight">
          Welcome, {user.userId}!
        </p>
      </motion.div>
    </motion.div>
  );
}
