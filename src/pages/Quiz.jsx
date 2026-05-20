import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CheckCircle2, XCircle, BrainCircuit, Lightbulb, Loader2, Award, BookOpen, Star } from 'lucide-react';
import { InlineMath, BlockMath } from 'react-katex';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import { auth, db } from '../firebase';
import { doc, getDoc, setDoc, deleteDoc, collection, addDoc, getDocs, query as fsQuery, where, limit } from 'firebase/firestore';
import { safeServerTimestamp } from '../utils/safeTimestamp';
import { useToast } from '../components/ToastProvider';
import { useUserStats } from '../contexts/UserStatsContext';
import FloatingAI from '../components/FloatingAI';
import { generateDynamicHint } from '../utils/aiService';
import { recordAnswer } from '../utils/gamificationApi';
import { celebrate } from '../utils/celebrate';
import { autoWrapLatex } from '../utils/latex';
import { Skeleton } from '../components/ui/Skeleton';
import SessionSummary from '../components/quiz/SessionSummary';

const IS_DEV = import.meta.env.DEV;
const FIREBASE_PROJECT_ID = "learnup-3cdb7";
const BACKEND_BASE = import.meta.env.VITE_BACKEND_BASE_URL || (IS_DEV ? `http://127.0.0.1:5001/${FIREBASE_PROJECT_ID}/us-central1` : `https://us-central1-${FIREBASE_PROJECT_ID}.cloudfunctions.net`);
const SUBMIT_ANSWER_URL = `${BACKEND_BASE.replace(/\/$/, '')}/submitAnswer`;

// Farkli soru semalarini tek bicime indirger: {text|question_text|question},
// {options|choices}, {correctAnswer|correct_answer|answer}.
const normalizeQuestion = (raw) => {
  if (!raw) return null;
  const options = Array.isArray(raw.options)
    ? raw.options
    : Array.isArray(raw.choices)
      ? raw.choices
      : Object.values(raw.options || {});
  let correctAnswer = raw.correctAnswer ?? raw.correct_answer ?? null;
  if (
    correctAnswer != null &&
    typeof correctAnswer === 'string' &&
    correctAnswer.length === 1 &&
    raw.options &&
    !Array.isArray(raw.options) &&
    raw.options[correctAnswer] != null
  ) {
    correctAnswer = raw.options[correctAnswer];
  }
  if (correctAnswer == null && typeof raw.answer === 'number' && options[raw.answer] != null) {
    correctAnswer = options[raw.answer];
  }
  return {
    ...raw,
    text: raw.text || raw.question_text || raw.question || '',
    options,
    correctAnswer,
  };
};

export default function Quiz() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const subject = searchParams.get('subject') || 'Genel';
  const assignmentId = searchParams.get('assignmentId');
  const reviewMode = searchParams.get('mode') === 'review';
  const reviewIds = (searchParams.get('ids') || '').split(',').map(s => s.trim()).filter(Boolean);
  const { error, success } = useToast();
  const { userProfile, stats } = useUserStats();
  const [userData, setUserData] = useState(null);
  const [learningStats, setLearningStats] = useState({
    currentLevel: 2,
    correctStreak: 0,
  });

  const [loading, setLoading] = useState(true);
  const [isChangingQuestion, setIsChangingQuestion] = useState(false);
  
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionSource, setQuestionSource] = useState(null); // 'db' | 'ai' | null
  const [questionCount, setQuestionCount] = useState(1);
  const [solvedQuestionIds, setSolvedQuestionIds] = useState([]);
  const [assignment, setAssignment] = useState(null);
  // Favori (bookmark) durumu
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);

  const [selectedOption, setSelectedOption] = useState(null);
  const [isAnswering, setIsAnswering] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [questionStartTime, setQuestionStartTime] = useState(Date.now());
  const [showSuccess, setShowSuccess] = useState(false);
  const [wrongAnswered, setWrongAnswered] = useState(false);
  const [wrongAttempts, setWrongAttempts] = useState(0); 
  const [firstWrongOption, setFirstWrongOption] = useState(null); 

  // Hint states
  const [showHint, setShowHint] = useState(false);
  const [hintText, setHintText] = useState('');
  const [hintLoading, setHintLoading] = useState(false);

  // AI context & wrong count
  const [quizContext, setQuizContext] = useState(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [autoOpenAI, setAutoOpenAI] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  // DB cooldown/backoff: prevent rapid repeated fetches when DB is empty or transient errors occur
  const [dbCooldownUntil, setDbCooldownUntil] = useState(0);

  // FIX: Refs that mirror volatile state so useCallback can read latest values
  // without needing them in its dependency array (which would cause infinite re-creation).
  const solvedQuestionIdsRef = useRef([]);
  const fetchFailureCountRef = useRef(0);
  const userProfileRef = useRef(null);
  const dbCooldownUntilRef = useRef(0);
  // FIX: questionCount/currentQuestion/selectedOption de ref'e yansitiliyor;
  // aksi halde fetchAdaptiveQuestion bunlari eski (stale) degerleriyle okuyordu.
  const questionCountRef = useRef(1);
  const currentQuestionRef = useRef(null);
  const selectedOptionRef = useRef(null);
  // Ödev modu: hedef soru sayisi assignmentRef'te, ilerleme assignmentStateRef'te tutulur
  const assignmentRef = useRef(null);
  const assignmentStateRef = useRef({ answered: 0, correct: 0, finalized: false });
  // Tekrar modu: çözülecek soru id listesi + ilerleme
  const reviewIdsRef = useRef([]);
  const reviewIndexRef = useRef(0);
  const reviewStateRef = useRef({ answered: 0, correct: 0, total: 0, finalized: false });
  const [, setFetchFailureCount] = useState(0);
  // Mastery UI state
  const [topicMasteryValue, setTopicMasteryValue] = useState(null);
  const [topicMasteryLevelName, setTopicMasteryLevelName] = useState(null);
  const [showLevelUpBanner, setShowLevelUpBanner] = useState(false);

  // Oturum (tur) istatistikleri — recordAnswer delta'larından birikir, SessionSummary'de gösterilir
  const sessionRef = useRef({ answered: 0, correct: 0, xp: 0, streakCount: 0, streakMilestone: null, questsCompleted: [], newBadges: [] });
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryData, setSummaryData] = useState(null);

  // FIX: Keep refs in sync with state on every render (no re-render cost)
  useEffect(() => { solvedQuestionIdsRef.current = solvedQuestionIds; }, [solvedQuestionIds]);
  useEffect(() => { userProfileRef.current = userProfile; }, [userProfile]);
  useEffect(() => { dbCooldownUntilRef.current = dbCooldownUntil; }, [dbCooldownUntil]);
  useEffect(() => { questionCountRef.current = questionCount; }, [questionCount]);
  useEffect(() => { currentQuestionRef.current = currentQuestion; }, [currentQuestion]);
  useEffect(() => { selectedOptionRef.current = selectedOption; }, [selectedOption]);
  useEffect(() => {
    setUserData(userProfile || null);
  }, [userProfile]);
  useEffect(() => {
    setLearningStats((prev) => ({
      ...prev,
      currentLevel: stats?.level || prev.currentLevel || 2,
    }));
  }, [stats?.level]);

  const fetchAdaptiveQuestion = useCallback(async (isCorrect = null, givenAnswer = null, duration = null) => {
    // Read volatile values from refs — no stale closures, no dependency array issues
    const _solvedIds = solvedQuestionIdsRef.current;
    const _failCount = fetchFailureCountRef.current;
    const _userProfile = userProfileRef.current;
    const _cooldownUntil = dbCooldownUntilRef.current;
    const _questionCount = questionCountRef.current;
    const _currentQuestion = currentQuestionRef.current;
    const _selectedOption = selectedOptionRef.current;
    // If a cooldown is active, skip attempting to fetch to avoid spamming the DB or backend
    if (_cooldownUntil && Date.now() < _cooldownUntil) {
      console.warn('Skipping fetchAdaptiveQuestion due to cooldown until', new Date(_cooldownUntil).toISOString());
      return;
    }

    setIsChangingQuestion(true);
    if (isCorrect === null) setLoading(true);
    
    try {
      const user = auth.currentUser;
      if (!user) {
        navigate('/login');
        return;
      }

      const getSubjectMapping = (tr_subject) => {
        switch(tr_subject) {
          case 'Matematik': return 'Mathematics'; 
          case 'Fizik': return 'Physics';
          case 'Kimya': return 'Chemistry';
          case 'Biyoloji': return 'Biology';
          case 'Edebiyat': return 'Turkish Language and Literature';
          case 'Coğrafya': return 'Geography';
          case 'Din Kültürü': return 'Religion and Ethics';
          case 'Felsefe': return 'Philosophy';
          default: return tr_subject;
        }
      };
      const dbCategory = getSubjectMapping(subject);

      // First: try to fetch a ready question from Firestore to avoid calling AI when possible
      try {
        const gradeStr = (_userProfile && _userProfile.grade) ? String(_userProfile.grade) : '10';

        const qCol = collection(db, 'questions');
        // Keep the Firestore query single-field to avoid composite index failures.
        const q = fsQuery(qCol,
          where('category', '==', dbCategory),
          limit(10)
        );

        const snap = await getDocs(q);
        let picked = null;
        for (const docSnap of snap.docs) {
          const docData = { id: docSnap.id, ...docSnap.data() };
          if (String(docData.grade || '') === gradeStr && !_solvedIds.includes(docData.id)) {
            picked = docData;
            break;
          }
        }

        // If not found with grade filter, try without grade filter to keep it offline
        if (!picked) {
          const qAnyGrade = fsQuery(qCol,
            where('category', '==', dbCategory),
            limit(10)
          );
          const snapAny = await getDocs(qAnyGrade);
          for (const docSnap of snapAny.docs) {
            const docData = { id: docSnap.id, ...docSnap.data() };
            if (!_solvedIds.includes(docData.id)) {
              picked = docData;
              break;
            }
          }
        }

        // If still not found and index <= 10, pick any question from category even if solved to avoid calling Gemini
        if (!picked && _questionCount <= 10) {
          const qAnySolved = fsQuery(qCol,
            where('category', '==', dbCategory),
            limit(10)
          );
          const snapAnySolved = await getDocs(qAnySolved);
          if (!snapAnySolved.empty) {
            const docSnap = snapAnySolved.docs[Math.floor(Math.random() * snapAnySolved.docs.length)];
            picked = { id: docSnap.id, ...docSnap.data() };
          }
        }

        if (picked) {
          // Found a DB question — use it and skip AI/backend generation
          setCurrentQuestion(normalizeQuestion(picked));
          setQuestionSource('db');
          if (!_solvedIds.includes(picked.id)) setSolvedQuestionIds(prev => [...prev, picked.id]);
          // reset any backoff counters since DB served content
          fetchFailureCountRef.current = 0;
          setFetchFailureCount(0);
          setDbCooldownUntil(0);
          return;
        }
      } catch (dbErr) {
        console.warn('Firestore lookup failed:', dbErr);
      }

      // If we are on first 10 questions and couldn't find anything in DB, do NOT call Gemini!
      if (_questionCount <= 10) {
        setCurrentQuestion(null);
        setQuestionSource(null);
        error('Soru Bulunamadı', 'İlk 10 soru havuzdan yükleniyor fakat uygun soru bulunamadı.');
        return;
      }
      // Include the user's ID token in Authorization header so the backend can verify identity
      let idToken = null;
      try {
        idToken = await user.getIdToken();
      } catch (e) {
        console.warn('Failed to get ID token for submitAnswer:', e);
      }
      const headers = { 'Content-Type': 'application/json' };
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;

      const res = await fetch(SUBMIT_ANSWER_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId: user.uid,
          subject: dbCategory,
          topic: _currentQuestion?.topic || dbCategory,
          sub_topic: _currentQuestion?.sub_topic || null,
          isCorrect: isCorrect,
          givenAnswer: givenAnswer || _selectedOption || null,
          duration: duration || null,
          questionId: _currentQuestion?.id || null,
          solvedQuestionIds: _solvedIds,
          questionText: _currentQuestion?.text || null
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Sunucu hatası");
      }

      // If the functions proxy returned a graceful fallback (quota or model error),
      // surface that message to the user and apply a small cooldown so the UI doesn't spam retries.
      if (data && data.fallback) {
        console.warn('Backend returned fallback:', data);
        error('API Kotası', data.message || 'Üzgünüm, API kotası aşıldığı için soru üretilemedi. Lütfen birkaç dakika sonra tekrar deneyin.');
        setCurrentQuestion(null);
        setQuestionSource('ai');

        // lightweight backoff on fallback
        const nextFailCount = _failCount + 1;
        const cooldownSec = Math.min(120, 8 * nextFailCount);
        fetchFailureCountRef.current = nextFailCount;
        setFetchFailureCount(nextFailCount);
        setDbCooldownUntil(Date.now() + cooldownSec * 1000);
        // update mastery UI if available
        if (data.mastery) {
          setTopicMasteryValue(data.mastery.value ?? null);
          setTopicMasteryLevelName(data.mastery.levelName ?? null);
          if (data.mastery.levelUp) {
            confetti({ particleCount: 120, spread: 90 });
            setShowLevelUpBanner(true);
            setTimeout(() => setShowLevelUpBanner(false), 3500);
          }
        }
      } else if (data.nextQuestion) {
        // Success: reset any backoff counters
        setCurrentQuestion(normalizeQuestion(data.nextQuestion));
        setQuestionSource((data.nextQuestion?.isAI || data.nextQuestion?.is_ai_generated) ? 'ai' : 'db');
        if (!_solvedIds.includes(data.nextQuestion.id)) {
           setSolvedQuestionIds(prev => [...prev, data.nextQuestion.id]);
        }
        if (data.stats) {
          setLearningStats(data.stats);
        }
        if (data.pedagogicalHint) {
          setHintText(data.pedagogicalHint);
          setShowHint(true);
        }
        fetchFailureCountRef.current = 0;
        setFetchFailureCount(0);
        setDbCooldownUntil(0);

        // update mastery UI if available
        if (data.mastery) {
          setTopicMasteryValue(data.mastery.value ?? null);
          setTopicMasteryLevelName(data.mastery.levelName ?? null);
          if (data.mastery.levelUp) {
            confetti({ particleCount: 120, spread: 90 });
            setShowLevelUpBanner(true);
            setTimeout(() => setShowLevelUpBanner(false), 3500);
          }
        }

      } else {
        // No question returned from DB and no AI fallback: treat as DB-empty transient and apply cooldown
        setCurrentQuestion(null);
        setQuestionSource(null);
        const nextFailCount = _failCount + 1;
        const cooldownSec = Math.min(120, 8 * nextFailCount);
        fetchFailureCountRef.current = nextFailCount;
        setFetchFailureCount(nextFailCount);
        setDbCooldownUntil(Date.now() + cooldownSec * 1000);
        error('Soru Bulunamadı', `Hazır sorular veritabanında bulunamadı. Yeniden deneme ${cooldownSec} saniye sonra yapılacak.`);
      }
      
    } catch (err) {
      console.error("Adaptive fetch error:", err);
      // Exponential backoff on network/server errors
      const nextFailCount = _failCount + 1;
      const cooldownSec = Math.min(120, Math.pow(2, nextFailCount) * 5);
      fetchFailureCountRef.current = nextFailCount;
      setFetchFailureCount(nextFailCount);
      setDbCooldownUntil(Date.now() + cooldownSec * 1000);
      error("Soru Hatası", `Yeni soru yüklenemedi: ${err.message}. Yeniden deneme ${cooldownSec}s sonra.`);
    } finally {
      setLoading(false);
      setIsChangingQuestion(false);
    }
  // Yalnizca sabit degerler dep dizisinde; degisken state ref'lerden okunuyor.
  }, [subject, navigate, error]);

  // Tekrar modu: yanlış yapılan soruları id listesinden sırayla getirir.
  // Eksik (silinmiş/AI) id'leri atlar; liste bitince oturumu sonlandırır.
  const fetchReviewQuestion = useCallback(async () => {
    setIsChangingQuestion(true);
    try {
      const ids = reviewIdsRef.current || [];
      let idx = reviewIndexRef.current;
      while (idx < ids.length) {
        const id = ids[idx];
        idx += 1;
        try {
          const snap = await getDoc(doc(db, 'questions', id));
          if (snap.exists()) {
            reviewIndexRef.current = idx;
            setCurrentQuestion(normalizeQuestion({ id: snap.id, ...snap.data() }));
            setQuestionSource('db');
            return;
          }
        } catch (e) {
          console.warn('Tekrar sorusu yüklenemedi:', e);
        }
      }
      // Liste bitti → tekrar oturumunu sonlandır
      reviewIndexRef.current = idx;
      const st = reviewStateRef.current;
      if (!st.finalized) {
        st.finalized = true;
        success('Tekrar Bitti! 🎉', `${st.correct}/${st.answered} soruyu doğru çözdün.`);
        navigate('/student/wrong-answers');
      } else {
        setCurrentQuestion(null);
      }
    } finally {
      setLoading(false);
      setIsChangingQuestion(false);
    }
  }, [navigate, success]);

  // Mod'a göre bir sonraki soruyu getirir (normal/ödev: adaptif, tekrar: id listesi).
  const advanceQuestion = (isCorrect, givenAnswer, duration) => {
    if (reviewMode) return fetchReviewQuestion();
    return fetchAdaptiveQuestion(isCorrect, givenAnswer, duration);
  };

  // Tekrar modunda her çözülen sorunun sonucunu sayar.
  const recordReviewResult = (wasCorrect) => {
    if (!reviewMode) return;
    const st = reviewStateRef.current;
    st.answered += 1;
    if (wasCorrect) st.correct += 1;
  };

  useEffect(() => {
    const initData = async () => {
      const user = auth.currentUser;
      if (user && user.uid) {
        try {
          const userRef = doc(db, 'users', user.uid);
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) setUserData(userSnap.data());
        } catch (err) {
          console.error('Failed loading user data in Quiz.initData for uid:', user?.uid, err);
        }
      } else if (user && !user.uid) {
        console.warn('Auth currentUser present but no uid in Quiz.initData', user);
      }
      // Ödev modunda ise ilgili ödev dökümanını yükle (hedef soru sayisi icin)
      if (assignmentId) {
        try {
          const aSnap = await getDoc(doc(db, 'assignments', assignmentId));
          if (aSnap.exists()) {
            const aData = { id: aSnap.id, ...aSnap.data() };
            assignmentRef.current = aData;
            setAssignment(aData);
          }
        } catch (err) {
          console.warn('Ödev bilgisi yüklenemedi:', err);
        }
      }
      if (reviewMode) {
        reviewIdsRef.current = reviewIds;
        reviewStateRef.current = { answered: 0, correct: 0, total: reviewIds.length, finalized: false };
        await fetchReviewQuestion();
      } else {
        await fetchAdaptiveQuestion(null);
      }
    };
    initData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!currentQuestion || !userData) return;
    setQuizContext({
      subject,
      grade: userData?.grade || '10',
      questionNo: questionCount,
      totalQuestions: 10,
      questionText: currentQuestion.text,
      options: currentQuestion.options || [],
      wrongCount,
    });
    setShowHint(false);
    setHintText('');
  }, [currentQuestion, userData, subject, wrongCount, questionCount]);

  useEffect(() => {
    setWrongAttempts(0);
    setFirstWrongOption(null);
    setQuestionStartTime(Date.now()); // Yeni soru geldiğinde zamanlayıcıyı sıfırla
  }, [currentQuestion]);

  // Soru değişince favori durumunu Firestore'dan senkronize et
  useEffect(() => {
    let cancelled = false;
    setIsBookmarked(false);
    const qid = currentQuestion?.id;
    const uid = auth.currentUser?.uid;
    if (!qid || !uid) return;
    getDoc(doc(db, 'bookmarks', `${uid}_${qid}`))
      .then(snap => { if (!cancelled) setIsBookmarked(snap.exists()); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [currentQuestion?.id]);

  useEffect(() => {
    if (loading || isChangingQuestion || isAnswering || !currentQuestion || aiPanelOpen || wrongAnswered) return;

    if (timeLeft <= 0) {
      handleOptionClick(null);
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft(prev => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, isAnswering, loading, isChangingQuestion, currentQuestion, aiPanelOpen, wrongAnswered]);

  // --- ÖDEV MODU ---
  // Hedef soru sayisina ulasinca assignment_submissions'a tek dökümanlik sonuç yazar.
  const finalizeAssignment = async (st) => {
    const uid = auth.currentUser?.uid;
    const a = assignmentRef.current;
    if (!uid || !a) return;
    try {
      await setDoc(doc(db, 'assignment_submissions', `${a.id}_${uid}`), {
        assignmentId: a.id,
        studentId: uid,
        teacherId: a.teacherId || null,
        subject: a.subject || subject,
        correctCount: st.correct,
        totalCount: st.answered,
        score: st.answered > 0 ? Math.round((st.correct / st.answered) * 100) : 0,
        completedAt: safeServerTimestamp(),
      }, { merge: true });
    } catch (err) {
      console.error('Ödev sonucu kaydedilemedi:', err);
    }
  };

  // Her cözülen soru sonrasi cagrilir; hedefe ulasilinca ödevi tamamlar.
  const recordAssignmentResult = (wasCorrect) => {
    if (!assignmentId) return;
    const st = assignmentStateRef.current;
    if (st.finalized) return;
    st.answered += 1;
    if (wasCorrect) st.correct += 1;
    const target = assignmentRef.current?.questionCount || 5;
    if (st.answered >= target) {
      st.finalized = true; // senkron: bekleyen fetch'ler bunu görüp atlar
      finalizeAssignment(st).then(() => {
        // Son cevabın recordAnswer'ı tamamlansın diye kısa gecikme, sonra özet ekranı
        setTimeout(() => endSession(), 700);
      });
    }
  };

  // Mevcut soruyu favorilere ekler/çıkarır (doc id: `${uid}_${questionId}`)
  const handleToggleBookmark = async () => {
    const uid = auth.currentUser?.uid;
    const q = currentQuestion;
    if (!uid || !q?.id || bookmarkBusy) return;
    setBookmarkBusy(true);
    const ref = doc(db, 'bookmarks', `${uid}_${q.id}`);
    try {
      if (isBookmarked) {
        await deleteDoc(ref);
        setIsBookmarked(false);
        success('Favorilerden Çıkarıldı', 'Soru favori listenden kaldırıldı.');
      } else {
        await setDoc(ref, {
          studentId: uid,
          questionId: q.id,
          subject: subject || 'Genel',
          questionText: q.text || '',
          options: Array.isArray(q.options) ? q.options : [],
          correctAnswer: q.correctAnswer ?? null,
          explanation: q.explanation ?? null,
          topic: q.topic ?? null,
          difficulty: q.difficulty ?? null,
          source: questionSource || 'db',
          createdAt: safeServerTimestamp(),
        });
        setIsBookmarked(true);
        success('Favorilere Eklendi ⭐', 'Soru favori listene eklendi.');
      }
    } catch (err) {
      console.error('Favori işlemi başarısız:', err);
      error('Hata', 'İşlem tamamlanamadı, lütfen tekrar dene.');
    } finally {
      setBookmarkBusy(false);
    }
  };

  const handleHintRequest = async () => {
    if (hintLoading) return;
    if (hintText) {
      setShowHint(prev => !prev);
      return;
    }

    setHintLoading(true);
    setShowHint(true);
    try {
      const ctx = {
        subject,
        grade: userData?.grade || '10',
        questionText: currentQuestion.text,
        options: currentQuestion.options || [],
      };
      const aiHint = await generateDynamicHint(ctx);
      setHintText(aiHint);
    } catch (_err) {
      setHintText('İpucu üretilemedi. Lütfen daha sonra tekrar dene.');
    } finally {
      setHintLoading(false);
    }
  };

  // Cevabı sunucuya kaydeder (recordAnswer) ve oturum istatistiklerini biriktirir.
  // Her soru için terminal sonuçta bir kez çağrılır (doğru / 2. yanlış / boş).
  // recordAnswer başarısız olursa (Cloud Functions deploy yoksa, CORS, vb.)
  // istemci user_logs'a yazarak istatistik/seri/XP'nin bozulmamasını garanti eder.
  const sendRecord = async ({ isCorrect = false, isSkipped = false, attemptNumber = 1, durationSec = 0 }) => {
    const q = currentQuestionRef.current;
    const sess = sessionRef.current;
    sess.answered += 1;
    if (isCorrect) sess.correct += 1;

    // Yerel XP tahmini — recordAnswer çalışmazsa fallback'te kullanılır (sunucu da
    // aynı formülü kullanır: doğru 10 + ilk denemede ekstra 5; yanlış 2; boş 0).
    const localXp = isSkipped ? 0 : isCorrect ? (10 + (Number(attemptNumber) === 1 ? 5 : 0)) : 2;

    try {
      const delta = await recordAnswer({
        questionId: q?.id || null,
        subject,
        topic: q?.topic || null,
        subTopic: q?.sub_topic || null,
        isCorrect,
        isSkipped,
        attemptNumber,
        durationSec,
      });
      sess.xp += delta.xpGained || 0;
      if (delta.streak) {
        sess.streakCount = delta.streak.count ?? sess.streakCount;
        if (delta.streak.milestone) {
          sess.streakMilestone = delta.streak.milestone;
          celebrate('milestone');
        }
        if (delta.streak.freezeEarned) success('Dondurma Kazandın ❄️', 'Bir seri dondurma kazandın.');
      }
      if (delta.questsCompleted?.length && delta.dailyQuests?.quests) {
        delta.questsCompleted.forEach((id) => {
          const quest = delta.dailyQuests.quests.find((x) => x.id === id);
          if (quest && !sess.questsCompleted.includes(quest.title)) {
            sess.questsCompleted.push(quest.title);
            celebrate('quest');
            success('Görev Tamamlandı 🎯', quest.title);
          }
        });
      }
      if (delta.newBadges?.length) {
        delta.newBadges.forEach((b) => {
          if (!sess.newBadges.includes(b)) sess.newBadges.push(b);
        });
        celebrate('badge');
      }
    } catch (err) {
      // Fallback: Functions çalışmıyor → istemci user_logs'a yazsın ki
      // UserStatsContext loglardan istatistik + seri + bugün-çözülen'i türetebilsin.
      console.warn('recordAnswer başarısız, istemci fallback ile user_logs yazılıyor:', err.message);
      sess.xp += localXp;
      try {
        const uid = auth.currentUser?.uid;
        if (uid) {
          await addDoc(collection(db, 'user_logs'), {
            studentId: uid,
            teacherId: userData?.teacherId || null,
            subject,
            sub_topic: q?.sub_topic || q?.topic || 'Genel',
            questionId: q?.id || null,
            isCorrect: !!isCorrect,
            isSkipped: !!isSkipped,
            skipped: !!isSkipped,
            timeSpent: Number(durationSec) || 0,
            duration: Number(durationSec) || 0,
            attemptNumber: Number(attemptNumber) || 1,
            xp: localXp,
            timestamp: safeServerTimestamp(),
          });
        }
      } catch (logErr) {
        console.error('user_logs fallback yazımı da başarısız:', logErr);
      }
    }
  };

  // Turu bitirir: özet ekranını açar. Seri için bağlamdaki birleşik değeri kullanır
  // (recordAnswer başarısız olsa bile her yerle tutarlı kalır).
  const endSession = () => {
    setSummaryData({
      ...sessionRef.current,
      streakCount: stats?.streakDays || sessionRef.current.streakCount || 0,
    });
    setSummaryOpen(true);
  };

  const closeSummary = () => {
    setSummaryOpen(false);
    navigate(assignmentId ? '/student/assignments' : '/student');
  };

  const handleOptionClick = async (option) => {
    if (isAnswering || !userData || isChangingQuestion) return;

    const isCorrect = option !== null && option === currentQuestion.correctAnswer;
    const newAttempts = wrongAttempts + (isCorrect ? 0 : 1);

    setSelectedOption(option);

    // Harcanan süreyi hesapla (saniye)
    const timeSpentSec = Math.round((Date.now() - questionStartTime) / 1000);

    if (isCorrect) {
      setIsAnswering(true);
      setShowSuccess(true);
      setWrongAnswered(false);
      setWrongAttempts(0);
      setFirstWrongOption(null);
      setWrongCount(prev => Math.max(prev - 1, 0));
      celebrate('correct');

      sendRecord({ isCorrect: true, attemptNumber: wrongAttempts + 1, durationSec: timeSpentSec });

      recordAssignmentResult(true);
      recordReviewResult(true);

      setTimeout(() => {
        if (assignmentStateRef.current.finalized) return; // ödev bitti, sonraki soruyu yükleme
        advanceQuestion(true, option, timeSpentSec).then(() => {
          setQuestionCount(prev => prev + 1);
          resetQuestionState();
        });
      }, 2000);

    } else if (newAttempts === 1) {
      // ── İLK YANLIŞ DENEME — yalnızca UI; kayıt 2. yanlışta (terminal) yapılır ──
      setFirstWrongOption(option);
      setWrongAttempts(1);
      setWrongCount(prev => prev + 1);

      setTimeout(() => {
        setSelectedOption(null);
      }, 900);

    } else {
      setIsAnswering(true);
      setWrongAnswered(true);
      setWrongAttempts(2);
      setWrongCount(prev => prev + 1);
      setAutoOpenAI(true);
      celebrate('wrong');

      sendRecord({ isCorrect: false, attemptNumber: 2, durationSec: timeSpentSec });

      recordAssignmentResult(false);
      recordReviewResult(false);
    }
  };

  const handleSkipQuestion = async () => {
    if (isAnswering || !userData || isChangingQuestion) return;

    setIsAnswering(true);
    setSelectedOption(null);

    const timeSpentSec = Math.round((Date.now() - questionStartTime) / 1000);

    sendRecord({ isSkipped: true, attemptNumber: 1, durationSec: timeSpentSec });

    recordAssignmentResult(false);
    recordReviewResult(false);
    if (assignmentStateRef.current.finalized) return; // ödev bitti

    advanceQuestion(false, null, timeSpentSec).then(() => {
      setQuestionCount(prev => prev + 1);
      resetQuestionState();
    });
  };

  const resetQuestionState = () => {
    setSelectedOption(null);
    setIsAnswering(false);
    setTimeLeft(60);
    setQuestionStartTime(Date.now());
    setShowSuccess(false);
    setAutoOpenAI(false);
    setWrongAnswered(false);
    setWrongAttempts(0);
    setFirstWrongOption(null);
    setShowHint(false);
    setHintText('');
  };

  const goToNext = () => {
    if (assignmentStateRef.current.finalized) return; // ödev bitti
    if (wrongAnswered) {
      const timeSpentSec = Math.round((Date.now() - questionStartTime) / 1000);
      advanceQuestion(false, selectedOption || firstWrongOption, timeSpentSec).then(() => {
        setQuestionCount(prev => prev + 1);
        resetQuestionState();
      });
    } else {
      // Normal durumda zaten otomatik geçiyor.
    }
  };

  const renderContent = (text) => {
    if (!text) return null;
    // Yazar $...$ kullanmadıysa çıplak LaTeX desenlerini otomatik sar — eski
    // seed verilerindeki "\frac{d}{dx}", "x^2" gibi formüller de render olsun.
    const normalized = autoWrapLatex(String(text));
    const regex = /(\$.*?\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g;
    const parts = normalized.split(regex);
    
    return parts.map((part, index) => {
      if (!part) return null;

      let mathContent = part.trim();
      let isMath = false;
      let isBlock = false;

      if (mathContent.startsWith('$') && mathContent.endsWith('$')) {
        mathContent = mathContent.slice(1, -1).trim();
        isMath = true;
      } else if (mathContent.startsWith('\\(') && mathContent.endsWith('\\)')) {
        mathContent = mathContent.slice(2, -2).trim();
        isMath = true;
      } else if (mathContent.startsWith('\\[') && mathContent.endsWith('\\]')) {
        mathContent = mathContent.slice(2, -2).trim();
        isMath = true;
        isBlock = true;
      }

      if (isMath) {
        if (mathContent.startsWith('\\(') && mathContent.endsWith('\\)')) {
          mathContent = mathContent.slice(2, -2).trim();
        } else if (mathContent.startsWith('\\[') && mathContent.endsWith('\\]')) {
          mathContent = mathContent.slice(2, -2).trim();
        }
        
        mathContent = mathContent.replace(/\\quad/g, ' ').replace(/\\;/g, ' ');

        return isBlock ? (
          <BlockMath key={index} math={mathContent} />
        ) : (
          <InlineMath key={index} math={mathContent} />
        );
      }

      return <span key={index} className="whitespace-pre-wrap">{part}</span>;
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#0B0F1A] text-blue-50 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-[-10%] right-[-5%] w-[600px] h-[600px] bg-blue-500/15 rounded-full blur-[120px] mix-blend-screen"></div>
          <div className="absolute bottom-[-10%] left-[-10%] w-[500px] h-[500px] bg-fuchsia-500/15 rounded-full blur-[100px] mix-blend-screen"></div>
        </div>

        {/* Header Skeleton */}
        <div className="w-full px-6 pt-10 pb-4 flex items-center justify-between z-10 relative" aria-busy="true">
          <Skeleton width={96} height={24} radius="8px" />
          <Skeleton width={128} height={24} radius="8px" />
          <Skeleton width={80} height={32} radius="12px" />
        </div>

        {/* Card Skeleton */}
        <div className="flex-1 flex items-center justify-center p-4 sm:p-6 z-10 relative w-full max-w-4xl mx-auto">
          <div className="w-full p-8 md:p-10 ds-card !rounded-3xl shadow-[0_8px_40px_rgba(0,0,0,0.35)] relative">
            <div className="mb-6"><Skeleton width="75%" height={32} /></div>
            <div className="mb-10"><Skeleton width="50%" height={32} /></div>
            <div className="flex flex-col gap-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} height={64} radius="16px" />
              ))}
            </div>
            <div className="mt-8 flex justify-center">
              <div className="flex items-center gap-2 text-indigo-400">
                <Loader2 size={20} className="animate-spin" aria-hidden="true" />
                <span className="text-sm">Yapay Zeka Soru Hazırlıyor...</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B0F1A] text-blue-100 p-6">
        <div className="w-full max-w-md p-8 text-center border border-blue-500/20 backdrop-blur-md bg-[#0f172a]/80 shadow-[0_0_30px_rgba(59,130,246,0.1)] rounded-2xl" role="alert">
          <BrainCircuit size={48} className="mx-auto mb-4 text-blue-400 opacity-50" aria-hidden="true" />
          <h2 className="text-2xl font-bold mb-2">Soru Bulunamadı</h2>
          <p className="text-blue-200/60 mb-6 text-sm">
            Görünüşe göre havuzumuzda size uygun soru kalmadı ve yapay zeka şu an üretim yapamıyor.
          </p>
          <div className="flex flex-col gap-2">
            <button onClick={() => fetchAdaptiveQuestion(null)} className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg shadow-lg w-full transition-all">
              Tekrar Dene
            </button>
            <button onClick={() => navigate('/student')} className="px-6 py-3 bg-white/5 hover:bg-white/10 text-blue-200 rounded-lg w-full transition-all">
              Panoya Dön
            </button>
          </div>
        </div>
      </div>
    );
  }

  const letters = ['A', 'B', 'C', 'D', 'E'];

  const formatTime = (seconds) => {
    return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
  };
  
  const getTimerColor = () => {
    if (timeLeft > 30) return "text-emerald-400 border-emerald-500/30";
    if (timeLeft > 10) return "text-yellow-400 border-yellow-500/30 shadow-[0_0_15px_rgba(250,204,21,0.2)]";
    return "text-red-500 border-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.4)] animate-pulse font-bold scale-110";
  };

  const levelLabels = { 1: "Temel", 2: "Orta", 3: "İleri" };
  const levelColors = { 
    1: "text-blue-400 bg-blue-500/10 border-blue-500/20", 
    2: "text-amber-400 bg-amber-500/10 border-amber-500/20", 
    3: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20" 
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F1A] text-blue-50 relative overflow-hidden">
      
      {/* ── Background Glows ── */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] right-[-5%] w-[600px] h-[600px] bg-blue-500/15 rounded-full blur-[120px] mix-blend-screen"></div>
        <div className="absolute bottom-[-10%] left-[-10%] w-[500px] h-[500px] bg-fuchsia-500/15 rounded-full blur-[100px] mix-blend-screen"></div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[400px] bg-indigo-500/8 rounded-full blur-[150px] mix-blend-screen"></div>
      </div>

      {/* ── Header ── */}
      <div className="w-full px-6 pt-10 pb-4 flex items-center justify-between z-10 relative">
        <button
          onClick={() => (sessionRef.current.answered > 0 ? endSession() : navigate('/student'))}
          className="flex items-center gap-2 text-blue-300 hover:text-white transition-colors group"
        >
          <ChevronLeft size={20} className="group-hover:-translate-x-1 transition-transform" />
          <span className="font-medium text-sm">
            {sessionRef.current.answered > 0 ? 'Turu Bitir' : 'Panoya Dön'}
          </span>
        </button>

        <div className="flex flex-col items-center">
          <div className="font-bold tracking-widest text-[#F8FAFC]">
            {reviewMode ? 'TEKRAR ÇÖZ' : subject.toUpperCase()}
          </div>
          <div className="flex items-center gap-3 mt-1.5">
            {/* Seviye Rozeti */}
            <div className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded border flex items-center gap-1 ${levelColors[learningStats.currentLevel] || levelColors[2]}`}>
              <Award size={12} /> Seviye {learningStats.currentLevel || 2}: {levelLabels[learningStats.currentLevel] || "Orta"}
            </div>
            {/* Streak Noktaları */}
            <div className="flex gap-1" title={`${learningStats.correctStreak}/3 Seri`}>
              {[1,2,3].map((dot) => (
                 <div key={dot} className={`w-1.5 h-1.5 rounded-full transition-all duration-300 ${dot <= learningStats.correctStreak ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-white/10'}`} />
              ))}
            </div>
          </div>
          {topicMasteryValue !== null && (
            <div className="mt-2 flex items-center gap-3">
              <div className="text-xs text-slate-300 font-medium">{topicMasteryLevelName || 'Ustalık'}: {topicMasteryValue}%</div>
              <div className="w-40 h-2 bg-white/5 rounded-full overflow-hidden">
                <div className="h-2 bg-amber-400" style={{ width: `${topicMasteryValue}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Timer */}
        <div
          role="timer"
          aria-label={`Kalan süre: ${timeLeft} saniye`}
          className={`px-4 py-1.5 rounded-xl border bg-white/5 font-mono text-xl transition-all duration-300 backdrop-blur-sm flex items-center justify-center min-w-[90px] ${getTimerColor()}`}>
          {formatTime(timeLeft)}
        </div>
      </div>

      {/* ── Quiz Card ── */}
      {/* Uzun sorularda iç-kaydırma: items-start + overflow-y-auto;
          dış konteyner görsel efektler için overflow-hidden kalır */}
      <div className="flex-1 flex items-start justify-center p-4 sm:p-6 z-10 relative w-full max-w-4xl mx-auto overflow-y-auto">
        <AnimatePresence mode="wait">
          <Motion.div
            key={currentQuestion.id}
            initial={{ opacity: 0, x: 50, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -50, scale: 0.97 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className="w-full p-8 md:p-10 ds-card !rounded-3xl shadow-[0_8px_40px_rgba(0,0,0,0.35)] relative"
          >
            {/* Favori (bookmark) butonu */}
            <button
              type="button"
              onClick={handleToggleBookmark}
              disabled={bookmarkBusy}
              aria-pressed={isBookmarked}
              aria-label={isBookmarked ? 'Favorilerden çıkar' : 'Favorilere ekle'}
              className={`absolute top-4 right-4 z-30 p-2 rounded-xl border transition-colors disabled:opacity-40 ${
                isBookmarked
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-white/5 text-slate-400 hover:text-amber-300 hover:border-amber-500/30'
              }`}
            >
              <Star size={18} fill={isBookmarked ? 'currentColor' : 'none'} />
            </button>

            {/* Overlay if changing question */}
            {isChangingQuestion && (
              <div className="absolute inset-0 bg-[#0B0F1A]/50 backdrop-blur-sm rounded-3xl z-40 flex flex-col items-center justify-center" role="status" aria-live="polite">
                <Loader2 size={36} className="text-indigo-400 animate-spin mb-3" aria-hidden="true" />
                <p className="text-sm text-indigo-300 font-medium animate-pulse">Sıradaki Soru Hazırlanıyor...</p>
              </div>
            )}

            {/* Success badge */}
            <div
              role="status"
              aria-live="polite"
              className={`absolute -top-6 left-1/2 -translate-x-1/2 bg-gradient-to-r from-emerald-400 to-emerald-600 text-white px-8 py-2 md:py-3 rounded-full font-bold shadow-[0_0_30px_rgba(16,185,129,0.5)] transition-all duration-500 text-lg md:text-xl flex items-center gap-2 z-50 ${showSuccess ? 'opacity-100 scale-100 -translate-y-4' : 'opacity-0 scale-50 pointer-events-none'}`}>
              <span aria-hidden="true">🎉</span> {showSuccess ? 'Harika! Doğru cevap.' : 'Harika!'}
            </div>

            {showLevelUpBanner && (
              <div className="absolute top-4 right-4 z-50 p-3 bg-gradient-to-r from-indigo-500 to-violet-500 text-white rounded-lg shadow-lg flex items-center gap-2">
                <span className="text-lg">🚀</span>
                <div className="text-sm font-semibold">Seviye Atladın! <span className="font-normal ml-2">{topicMasteryLevelName}</span></div>
              </div>
            )}

            {/* Question Text */}
            <div className="min-h-[100px] flex flex-col justify-center mb-6">
              {questionSource && (
                <div className="mb-2">
                  <span className={`text-xs font-medium px-2 py-1 rounded-full ${questionSource === 'ai' ? 'bg-indigo-500/10 text-indigo-200' : 'bg-amber-500/10 text-amber-200'}`}>
                    {questionSource === 'ai' ? '✨ AI tarafından üretildi' : '📚 Hazır soru'}
                  </span>
                </div>
              )}
              <h2 className="text-xl md:text-[1.4rem] font-medium leading-relaxed text-blue-50 tracking-wide">
                {renderContent(currentQuestion.text)}
              </h2>
            </div>

            {/* ── Hint and Skip Buttons ── */}
            <div className="mb-6 flex gap-3 flex-wrap">
              <button
                onClick={handleHintRequest}
                disabled={isAnswering}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-amber-500/30 bg-amber-500/8 hover:bg-amber-500/15 hover:border-amber-400/50 text-amber-300 text-sm font-medium transition-all duration-200 group disabled:opacity-40"
              >
                {hintLoading
                  ? <Loader2 size={15} className="animate-spin" />
                  : <Lightbulb size={15} className="group-hover:text-amber-200 transition-colors" />
                }
                {hintLoading ? 'AI İpucu Üretiyor...' : showHint ? 'İpucunu Gizle' : "AI'dan İpucu Al"}
              </button>

              <button
                onClick={handleSkipQuestion}
                disabled={isAnswering || isChangingQuestion}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-500/30 bg-slate-500/8 hover:bg-slate-500/15 hover:border-slate-400/50 text-slate-300 text-sm font-medium transition-all duration-200 disabled:opacity-40"
              >
                Boş Bırak ve Geç
              </button>

              {/* Hint Box */}
              <AnimatePresence>
                {showHint && (
                  <Motion.div
                    initial={{ opacity: 0, height: 0, marginTop: 0 }}
                    animate={{ opacity: 1, height: 'auto', marginTop: '0.75rem' }}
                    exit={{ opacity: 0, height: 0, marginTop: 0 }}
                    transition={{ duration: 0.28, ease: 'easeInOut' }}
                    className="overflow-hidden"
                  >
                    <div className="p-4 rounded-xl border border-amber-500/25 bg-amber-500/6 backdrop-blur-sm">
                      <div className="flex items-start gap-2.5">
                        <Lightbulb size={16} className="text-amber-400 flex-shrink-0 mt-0.5" />
                        <p className="text-amber-100/90 text-sm leading-relaxed">
                          {hintLoading
                            ? <span className="flex items-center gap-2 text-amber-400/70"><Loader2 size={13} className="animate-spin" /> AI ipucu hazırlıyor...</span>
                            : hintText || '...'
                          }
                        </p>
                      </div>
                    </div>
                  </Motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* ── Options ── */}
            <div className="flex flex-col gap-3">
              {currentQuestion.options && currentQuestion.options.map((opt, idx) => {
                const letter = letters[idx] || '';
                let btnClass = "bg-[#1e293b]/40 border border-[#334155] hover:border-blue-400/60 hover:bg-blue-500/10 hover:shadow-[0_0_20px_rgba(99,102,241,0.2)] text-slate-200";
                let icon = null;
                const isLocked = isAnswering || isChangingQuestion;
                const isFirstWrong = opt === firstWrongOption && !isAnswering; 

                if (isLocked) {
                  if (opt === currentQuestion.correctAnswer) {
                    btnClass = "bg-emerald-500/20 border-emerald-500 text-emerald-100 transform scale-[1.02] shadow-[0_0_25px_rgba(16,185,129,0.3)] !border-2";
                    icon = <CheckCircle2 size={24} className="text-emerald-400 animate-bounce" />;
                  } else if (opt === selectedOption && !showSuccess) {
                    btnClass = "bg-red-500/20 border-red-500 text-red-100 shadow-[0_0_20px_rgba(239,68,68,0.3)] !border-2";
                    icon = <XCircle size={24} className="text-red-400" />;
                  } else if (opt === firstWrongOption && !showSuccess) {
                    btnClass = "bg-red-500/8 border-red-500/30 text-red-200/50 opacity-50";
                  } else {
                    btnClass = "opacity-30 border-white/5 bg-transparent";
                  }
                } else if (isFirstWrong) {
                  btnClass = "bg-red-500/15 border-red-500/60 text-red-200 shadow-[0_0_14px_rgba(239,68,68,0.2)] !border";
                  icon = <XCircle size={20} className="text-red-400/80" />;
                }

                let statusLabel = '';
                if (isLocked) {
                  if (opt === currentQuestion.correctAnswer) statusLabel = ' — doğru cevap';
                  else if (opt === selectedOption && !showSuccess) statusLabel = ' — seçtiğin yanlış cevap';
                } else if (isFirstWrong) {
                  statusLabel = ' — ilk yanlış denemen';
                }

                return (
                  <Motion.button
                    key={idx}
                    disabled={isLocked}
                    onClick={() => handleOptionClick(opt)}
                    aria-label={`${letter} şıkkı: ${opt}${statusLabel}`}
                    aria-pressed={opt === selectedOption}
                    whileHover={!isLocked ? { x: 4 } : {}}
                    transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                    className={`w-full p-4 md:p-5 rounded-2xl text-left flex items-center justify-between transition-all duration-300 group ${btnClass}`}
                  >
                    <div className="flex items-center gap-5 w-full">
                      <div className={`w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-xl bg-white/10 text-sm font-bold font-mono transition-colors ${!isLocked && 'group-hover:bg-blue-500/30 group-hover:text-blue-100'}`}>
                        {letter}
                      </div>
                      <span className="text-base md:text-lg leading-relaxed flex-1">{renderContent(opt)}</span>
                    </div>
                    {icon && <div className="ml-4">{icon}</div>}
                  </Motion.button>
                );
              })}
            </div>

            {/* ── Çözüm Açıklaması (cevap verildikten sonra) ── */}
            <AnimatePresence>
              {(showSuccess || wrongAnswered) && currentQuestion.explanation && (
                <Motion.div
                  initial={{ opacity: 0, height: 0, marginTop: 0 }}
                  animate={{ opacity: 1, height: 'auto', marginTop: '1rem' }}
                  exit={{ opacity: 0, height: 0, marginTop: 0 }}
                  transition={{ duration: 0.28, ease: 'easeInOut' }}
                  className="overflow-hidden"
                >
                  <div className="p-4 rounded-xl border border-indigo-500/25 bg-indigo-500/8 backdrop-blur-sm">
                    <div className="flex items-start gap-2.5">
                      <BookOpen size={16} className="text-indigo-400 flex-shrink-0 mt-0.5" />
                      <div className="text-indigo-100/90 text-sm leading-relaxed">
                        <div className="font-semibold text-indigo-300 mb-1">Çözüm</div>
                        {renderContent(currentQuestion.explanation)}
                      </div>
                    </div>
                  </div>
                </Motion.div>
              )}
            </AnimatePresence>

            {/* ── Navigation Buttons ── */}
            <div className="flex items-center justify-between mt-6 pt-4 border-t border-white/10">
              <div className="text-sm text-slate-400 flex items-center gap-2">
                 <span className="px-2 py-1 bg-white/5 rounded-md text-xs font-mono">
                   {assignment
                     ? `📋 Ödev: ${questionCount} / ${assignment.questionCount || 5}`
                     : reviewMode
                       ? `🔁 Tekrar: ${questionCount} / ${reviewStateRef.current.total || reviewIds.length}`
                       : `#${questionCount}`}
                 </span>
              </div>

              <div className="flex items-center gap-2">
                {wrongAttempts === 1 && !isAnswering && (
                  <span className="text-xs text-orange-400/90 font-medium animate-pulse">
                    ⚠️ 1 hakkın kaldı!
                  </span>
                )}
                {wrongAnswered && (
                  <span className="text-xs text-amber-400/80 font-medium animate-pulse">
                    💬 AI Koç seni bekliyor!
                  </span>
                )}
                <button
                  onClick={goToNext}
                  disabled={isChangingQuestion || (!wrongAnswered && !showSuccess)}
                  className={`group disabled:opacity-30 disabled:cursor-not-allowed ${
                    wrongAnswered
                      ? 'flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 border-2 border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.25)]'
                      : 'ds-btn-primary'
                  }`}
                >
                  Sonraki Soru
                  <ChevronRight size={16} className="group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
            </div>

          </Motion.div>
        </AnimatePresence>
      </div>

      {/* ── FloatingAI — Quiz Koçu ── */}
      <FloatingAI
        quizContext={quizContext}
        autoOpen={autoOpenAI}
        onAutoOpenHandled={() => setAutoOpenAI(false)}
        onPanelToggle={setAiPanelOpen}
      />

      {/* ── Oturum-Sonu Özet ── */}
      <SessionSummary isOpen={summaryOpen} onClose={closeSummary} summary={summaryData} />
    </div>
  );
}
