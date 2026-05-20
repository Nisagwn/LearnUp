import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, Trash2, Eye, ChevronRight } from 'lucide-react';
import { auth, db } from '../firebase';
import { collection, query, where, onSnapshot, deleteDoc, doc } from 'firebase/firestore';
import { useUserStats } from '../contexts/UserStatsContext';
import { useToast } from '../components/ToastProvider';
import Header from '../components/Header';
import MathMarkdown from '../components/MathMarkdown';
import Modal from '../components/ui/Modal';
import { toDate, formatDate } from '../utils/formatDate';
import { SkeletonCard } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export default function BookmarksList() {
  const navigate = useNavigate();
  const { userProfile, currentUser } = useUserStats();
  const { success, error } = useToast();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [reviewItem, setReviewItem] = useState(null);

  const loading = !loaded;

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const qB = query(collection(db, 'bookmarks'), where('studentId', '==', uid));
    const unsub = onSnapshot(
      qB,
      (snap) => { setItems(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoadError(false); setLoaded(true); },
      (err) => { console.warn('Favoriler yüklenemedi:', err); setLoadError(true); setLoaded(true); }
    );
    return () => unsub();
  }, [reloadKey]);

  const sorted = useMemo(() => (
    [...items].sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0))
  ), [items]);

  const handleRemove = async (id) => {
    try {
      await deleteDoc(doc(db, 'bookmarks', id));
      success('Kaldırıldı', 'Soru favorilerden çıkarıldı.');
    } catch (err) {
      console.error('Favori silinemedi:', err);
      error('Hata', 'Soru kaldırılamadı.');
    }
  };

  return (
    <div className="dashboard student-dashboard animate-fade-in pb-8">
      <Header userData={userProfile || currentUser} />

      <div className="dashboard-header mb-6 mt-4">
        <h1 className="page-title flex items-center gap-2"><Star size={26} /> Favori Sorularım</h1>
        <p className="page-subtitle">Yıldızladığın soruları buradan inceleyebilirsin.</p>
      </div>

      {loading ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : loadError ? (
        <div className="ds-card">
          <ErrorState
            title="Favoriler yüklenemedi"
            description="Favori soruların alınırken bir sorun oluştu. Lütfen tekrar deneyin."
            onRetry={() => { setLoaded(false); setLoadError(false); setReloadKey(k => k + 1); }}
          />
        </div>
      ) : sorted.length === 0 ? (
        <div className="ds-card">
          <EmptyState
            icon={Star}
            title="Henüz Favori Yok"
            description="Quiz çözerken bir sorunun sağ üstündeki yıldıza dokunarak favorilerine ekleyebilirsin."
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {sorted.map(b => (
            <div key={b.id} className="ds-card">
              <div className="flex items-center gap-2 mb-2 text-xs">
                <span className="px-2 py-0.5 bg-indigo-500/15 text-indigo-300 rounded">{b.subject || 'Genel'}</span>
                <span className="text-slate-500">· {formatDate(b.createdAt)}</span>
              </div>
              <div className="text-sm text-slate-100 font-medium mb-3">
                <MathMarkdown>{b.questionText || 'Soru metni kayıtlı değil.'}</MathMarkdown>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setReviewItem(b)}
                  className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 transition-colors"
                >
                  <Eye size={14} /> İncele
                </button>
                <button
                  onClick={() => handleRemove(b.id)}
                  className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                >
                  <Trash2 size={14} /> Kaldır
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Soru inceleme modalı (salt-okuma) */}
      <Modal
        isOpen={!!reviewItem}
        onClose={() => setReviewItem(null)}
        size="lg"
        title="Soru İncelemesi"
        footer={
          <>
            <button type="button" className="ds-btn-ghost" onClick={() => setReviewItem(null)}>Kapat</button>
            {reviewItem && (
              <button
                type="button"
                className="ds-btn-primary"
                onClick={() => navigate(`/student/quiz?subject=${encodeURIComponent(reviewItem.subject || 'Genel')}`)}
              >
                Konuyu Çöz <ChevronRight size={16} />
              </button>
            )}
          </>
        }
      >
        {reviewItem && (
          <div className="flex flex-col gap-4">
            <div className="text-sm text-slate-100 font-medium">
              <MathMarkdown>{reviewItem.questionText || ''}</MathMarkdown>
            </div>
            <ul className="flex flex-col gap-2">
              {(reviewItem.options || []).map((o, i) => {
                const correct = o === reviewItem.correctAnswer;
                return (
                  <li
                    key={i}
                    className={`flex gap-2 items-start p-2.5 rounded-lg border text-sm ${
                      correct
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 font-semibold'
                        : 'border-white/8 bg-white/5 text-slate-300'
                    }`}
                  >
                    <span className="font-mono font-bold flex-shrink-0">{LETTERS[i]}</span>
                    <MathMarkdown inline>{String(o)}</MathMarkdown>
                    {correct && <span className="ml-auto flex-shrink-0">✓</span>}
                  </li>
                );
              })}
            </ul>
            {reviewItem.explanation && (
              <div className="p-3 bg-indigo-500/8 border border-indigo-500/20 rounded-xl text-sm text-slate-200">
                <div className="font-semibold text-indigo-300 mb-1">Çözüm</div>
                <MathMarkdown>{reviewItem.explanation}</MathMarkdown>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
