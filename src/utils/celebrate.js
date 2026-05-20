// Merkezi kutlama yardımcısı — doğru ses + konfeti varyantını birlikte tetikler.
// prefers-reduced-motion açıksa konfeti atlanır (ses kalır).
import confetti from 'canvas-confetti';
import { playSound } from './sound';

const NEON = ['#8B5CF6', '#06B6D4', '#10B981', '#EC4899'];

function reducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

function burst(opts) {
  if (reducedMotion()) return;
  try {
    confetti({ colors: NEON, ...opts });
  } catch {
    /* canvas-confetti yüklenemedi */
  }
}

/**
 * @param {'correct'|'wrong'|'milestone'|'levelup'|'quest'|'badge'|'league'|'session'} type
 */
export function celebrate(type) {
  switch (type) {
    case 'correct':
      playSound('correct');
      burst({ particleCount: 60, spread: 70, origin: { y: 0.7 } });
      break;
    case 'wrong':
      playSound('wrong');
      break;
    case 'milestone':
      playSound('streak');
      burst({ particleCount: 160, spread: 110, origin: { y: 0.6 } });
      break;
    case 'levelup':
      playSound('levelup');
      burst({ particleCount: 140, spread: 100 });
      break;
    case 'quest':
      playSound('quest');
      burst({ particleCount: 50, spread: 60, scalar: 0.85, origin: { y: 0.7 } });
      break;
    case 'badge':
      playSound('levelup');
      burst({ particleCount: 120, spread: 90 });
      break;
    case 'league':
      playSound('league');
      burst({ particleCount: 120, spread: 100 });
      break;
    case 'session':
      playSound('levelup');
      burst({ particleCount: 100, spread: 90, origin: { y: 0.5 } });
      break;
    default:
      break;
  }
}
