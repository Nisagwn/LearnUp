import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RotateCcw, CheckCircle2, XCircle, BookOpen, ChevronDown } from 'lucide-react';
import { auth, db } from '../firebase';
import { collection, query, where, onSnapshot, getDoc, doc } from 'firebase/firestore';
import { useUserStats } from '../contexts/UserStatsContext';
import Header from '../components/Header';
import MathMarkdown from '../components/MathMarkdown';
import { toDate, formatDate } from '../utils/formatDate';
import { SkeletonCard } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import Spinner from '../components/ui/Spinner';

const MAX_REVIEW = 20; // tek tekrar oturumunda en fazla soru

export default function WrongAnswers() {
  const navigate = useNavigate();
  const { userProfile, currentUser } = useUserStats();
  const [logs, setLogs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [expandedId, setExpandedId] = useState(null);
  const [explanations, setExplanations] = useState({}); // questionId -> metin
  const [explLoadingId, setExplLoadingId] = useState(null);

  const loading = !loaded;

  // Öğrencinin tüm cevap kayıtları (tek alanlı sorgu — composite index gerekmez)
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const qL = query(collection(db, 'user_logs'), where('studentId', '==', uid));
    const unsub = onSnapshot(
      qL,
      (snap) => {
        setLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLoadError(false);
        setLoaded(true);
      },
      (err) => { console.warn('Yanlışlar yüklenemedi:', err); setLoadError(true); setLoaded(true); }
    );
    return () => unsub();
  }, [reloadKey]);

  // Yanlış cevaplar: isCorrect===false & atlanmamış, tarihe göre, soruya göre tekil
  const wrongList = useMemo(() => {
    const wrong = logs.filter(l => l.isCorrect === false && !l.skipped && l.questionId);
    wrong.sort((a, b) => (toDate(b.timestamp)?.getTime() || 0) - (toDate(a.timestamp)?.getTime() || 0));
    const seen = new Set();
    const out = [];
    for (const l of wrong) {
      if (seen.has(l.questionId)) continue;
      seen.add(l.questionId);
      out.push(l);
    }
    return out;
  }, [logs]);

  const toggleExplanation = async (questionId) => {
    if (expandedId === questionId) { setExpandedId(null); return; }
    setExpandedId(questionId);
    if (explanations[questionId] !== undefined) return; // önbellekte
    setExplLoadingId(questionId);
    try {
      const snap = await getDoc(doc(db, 'questions', questionId));
      const exp = snap.exists() ? (snap.data().explanation || '') : '';
      setExplanations(prev => ({ ...prev, [questionId]: exp }));
    } catch (err) {
      console.warn('Çözüm yüklenemedi:', err);
      setExplanations(prev => ({ ...prev, [questionId]: '' }));
    } finally {
      setExplLoadingId(null);
    }
  };

  const startReview = () => {
    const ids = wrongList.slice(0, MAX_REVIEW).map(l => l.questionId);
    if (ids.length === 0) return;
    navigate(`/student/quiz?mode=review&ids=${ids.join(',')}`);
  };

  return (
    <div className="dashboard student-dashboard animate-fade-in pb-8">
      <Header userData={userProfile || currentUser} />

      <div className="dashboard-header mb-6 mt-4 flex flex-col md:flex-row md:items-end md:justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><RotateCcw size={26} /> Yanlışlarım</h1>
          <p className="page-subtitle">Yanlış çözdüğün soruları gözden geçir ve yeniden çöz.</p>
        </div>
        {wrongList.length > 0 && (
          <button onClick={startReview} className="ds-btn-primary flex items-center gap-1.5">
            <RotateCcw size={16} /> Yanlışlarımı Tekrar Çöz
          </button>
        )}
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
            title="Yanlışlar yüklenemedi"
            description="Cevap geçmişin alınırken bir sorun oluştu. Lütfen tekrar deneyin."
            onRetry={() => { setLoaded(false); setLoadError(false); setReloadKey(k => k + 1); }}
          />
        </div>
      ) : wrongList.length === 0 ? (
        <div className="ds-card">
          <EmptyState
            icon={CheckCircle2}
            title="Yanlışın Yok! 🎉"
            description="Henüz yanlış çözdüğün bir soru yok. Çözmeye devam ettikçe gelişimini buradan takip edebilirsin."
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-xs text-slate-400">{wrongList.length} farklı soruda hata yaptın.</p>
          {wrongList.map(l => {
            const isOpen = expandedId === l.questionId;
            const exp = explanations[l.questionId];
            return (
              <div key={l.id} className="ds-card">
                <div className="flex items-center gap-2 mb-3 text-xs flex-wrap">
                  <span className="px-2 py-0.5 bg-indigo-500/15 text-indigo-300 rounded">{l.subject || 'Genel'}</span>
                  {l.difficulty && <span className="text-slate-400">{l.difficulty}</span>}
                  <span className="text-slate-500">· {formatDate(l.timestamp)}</span>
                </div>

                <div className="text-sm text-slate-100 font-medium mb-3">
                  <MathMarkdown>{l.questionText || 'Soru metni kayıtlı değil.'}</MathMarkdown>
                </div>

                <div className="flex flex-col gap-1.5 text-sm">
                  {l.selectedOption != null && (
                    <div className="flex items-start gap-1.5 text-red-400">
                      <XCircle size={16} className="flex-shrink-0 mt-0.5" />
                      <span className="text-slate-400">Senin cevabın:</span>
                      <MathMarkdown inline>{String(l.selectedOption)}</MathMarkdown>
                    </div>
                  )}
                  {l.correctAnswer != null && (
                    <div className="flex items-start gap-1.5 text-emerald-400">
                      <CheckCircle2 size={16} className="flex-shrink-0 mt-0.5" />
                      <span className="text-slate-400">Doğru cevap:</span>
                      <MathMarkdown inline>{String(l.correctAnswer)}</MathMarkdown>
                    </div>
                  )}
                </div>

                <button
                  onClick={() => toggleExplanation(l.questionId)}
                  className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200"
                >
                  <BookOpen size={14} />
                  {isOpen ? 'Çözümü Gizle' : 'Çözümü Gör'}
                  <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {isOpen && (
                  <div className="mt-2 p-3 bg-indigo-500/5 border border-indigo-500/15 rounded-xl text-sm text-slate-200">
                    {explLoadingId === l.questionId ? (
                      <Spinner size="sm" label="Çözüm yükleniyor" />
                    ) : exp ? (
                      <MathMarkdown>{exp}</MathMarkdown>
                    ) : (
                      <span className="text-slate-400">Bu soru için detaylı çözüm bulunmuyor.</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
