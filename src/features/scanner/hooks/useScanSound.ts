import { useCallback, useRef } from 'react';
import type { MealType } from '../../../domain/schemas';

export function useScanSound() {
  const audioCtxRef = useRef<AudioContext | null>(null);

  const getContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtxRef.current = new AudioCtx();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const playTone = useCallback(
    (
      ctx: AudioContext,
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = 'sine',
      gainLevel = 0.25,
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

      gain.gain.setValueAtTime(gainLevel, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + startOffset + duration,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration);
    },
    [],
  );

  const feedbackApproved = useCallback(
    (mealType: MealType) => {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(75);
      }
      const ctx = getContext();
      if (!ctx) return;

      if (mealType === 'almuerzo') {
        playTone(ctx, 880, 0, 0.09, 'sine', 0.28);
        playTone(ctx, 1318.5, 0.08, 0.14, 'sine', 0.3);
      } else {
        playTone(ctx, 740, 0, 0.07, 'triangle', 0.28);
        playTone(ctx, 987.7, 0.07, 0.07, 'triangle', 0.28);
        playTone(ctx, 1480, 0.14, 0.12, 'triangle', 0.3);
      }
    },
    [getContext, playTone],
  );

  const feedbackChoiceNeeded = useCallback(() => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(50);
    }
    const ctx = getContext();
    if (!ctx) return;
    playTone(ctx, 587.3, 0, 0.12, 'sine', 0.22);
  }, [getContext, playTone]);

  const feedbackRejected = useCallback(() => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([180, 70, 220]);
    }
    const ctx = getContext();
    if (!ctx) return;
    playTone(ctx, 195, 0, 0.18, 'sawtooth', 0.32);
    playTone(ctx, 145, 0.18, 0.24, 'sawtooth', 0.35);
  }, [getContext, playTone]);

  return {
    feedbackApproved,
    feedbackChoiceNeeded,
    feedbackRejected,
  };
}
