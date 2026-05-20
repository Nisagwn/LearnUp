import React, { useEffect, useState } from 'react';
import { Plus, Sparkles, Pencil, Trash2, Library, Loader2, Check, SearchX } from 'lucide-react';
import { auth, db } from '../firebase';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { safeServerTimestamp } from '../utils/safeTimestamp';
import { useToast } from '../components/ToastProvider';
import MathMarkdown from '../components/MathMarkdown';
import Modal from '../components/ui/Modal';
import { FormField, Input, TextArea, Select } from '../components/ui/FormField';
import { SkeletonCard } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';

// Quiz.jsx getSubjectMapping ile uyumlu — sorular `category` (İngilizce) ile sorgulanır
const SUBJECT_EN = {
  'Matematik': 'Mathematics',
  'Fizik': 'Physics',
  'Kimya': 'Chemistry',
  'Biyoloji': 'Biology',
  'Edebiyat': 'Turkish Language and Literature',
  'Coğrafya': 'Geography',
  'Din Kültürü': 'Religion and Ethics',
  'Felsefe': 'Philosophy',
};
const SUBJECTS = Object.keys(SUBJECT_EN);
const SUBJECT_TR = Object.fromEntries(Object.entries(SUBJECT_EN).map(([tr, en]) => [en, tr]));
const DIFFICULTIES = [
  { value: 'easy', label: 'Kolay' },
  { value: 'medium', label: 'Orta' },
  { value: 'hard', label: 'Zor' },
];
const GRADES = ['9', '10', '11', '12'];

const FIREBASE_PROJECT_ID = 'learnup-3cdb7';
const BACKEND_BASE = import.meta.env.VITE_BACKEND_BASE_URL || (import.meta.env.DEV
  ? `http://127.0.0.1:5001/${FIREBASE_PROJECT_ID}/us-central1`
  : `https://us-central1-${FIREBASE_PROJECT_ID}.cloudfunctions.net`);

// Form verisinden kaydedilebilir Firestore döküman gövdesi üretir
const buildQuestionDoc = (subjectTr, topic, grade, difficulty, options, correctIndex, questionText, explanation, teacherId, isAI) => {
  const correctText = options[correctIndex];
  return {
    category: SUBJECT_EN[subjectTr] || subjectTr,
    subject: SUBJECT_EN[subjectTr] || subjectTr,
    subjectTr,
    topic: topic.trim(),
    sub_topic: topic.trim(),
    text: questionText.trim(),
    question_text: questionText.trim(),
    options: options.map(o => o.trim()),
    correctAnswer: correctText.trim(),
    correct_answer: correctText.trim(),
    difficulty,
    grade: String(grade),
    explanation: (explanation || '').trim(),
    teacherId,
    is_ai_generated: !!isAI,
    isAI: !!isAI,
  };
};

// ─── MANUEL SORU EDİTÖRÜ ─────────────────────────────────────────────
const QuestionEditorModal = ({ isOpen, onClose, teacherId, editing }) => {
  const { success, error } = useToast();
  const [subject, setSubject] = useState('Matematik');
  const [topic, setTopic] = useState('');
  const [grade, setGrade] = useState('10');
  const [difficulty, setDifficulty] = useState('medium');
  const [questionText, setQuestionText] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editing) {
      setSubject(SUBJECT_TR[editing.category] || editing.subjectTr || 'Matematik');
      setTopic(editing.topic || '');
      setGrade(String(editing.grade || '10'));
      setDifficulty(editing.difficulty || 'medium');
      setQuestionText(editing.text || editing.question_text || '');
      const opts = Array.isArray(editing.options) ? editing.options : [];
      const padded = [0, 1, 2, 3].map(i => opts[i] || '');
      setOptions(padded);
      const correct = editing.correctAnswer || editing.correct_answer;
      const idx = padded.findIndex(o => o === correct);
      setCorrectIndex(idx >= 0 ? idx : 0);
      setExplanation(editing.explanation || '');
    } else {
      setSubject('Matematik'); setTopic(''); setGrade('10'); setDifficulty('medium');
      setQuestionText(''); setOptions(['', '', '', '']); setCorrectIndex(0); setExplanation('');
    }
  }, [isOpen, editing]);

  const handleSave = async () => {
    if (!topic.trim() || !questionText.trim() || options.some(o => !o.trim())) {
      error('Eksik Bilgi', 'Konu, soru metni ve tüm seçenekler doldurulmalı.');
      return;
    }
    // Tek doğru cevap güvencesi: şıklar birbirinden farklı olmalı
    const trimmedOpts = options.map(o => o.trim());
    if (new Set(trimmedOpts).size !== trimmedOpts.length) {
      error('Tekrarlanan Şık', 'Şıklar birbirinden farklı olmalı — her sorunun tek bir doğru cevabı olmalı.');
      return;
    }
    setSaving(true);
    try {
      const docBody = buildQuestionDoc(subject, topic, grade, difficulty, options, correctIndex, questionText, explanation, teacherId, editing?.is_ai_generated);
      if (editing) {
        await updateDoc(doc(db, 'questions', editing.id), docBody);
        success('Soru Güncellendi', 'Değişiklikler kaydedildi.');
      } else {
        await addDoc(collection(db, 'questions'), { ...docBody, createdAt: safeServerTimestamp() });
        success('Soru Eklendi', 'Soru havuzunuza eklendi.');
      }
      onClose();
    } catch (err) {
      console.error('Soru kaydetme hatası:', err);
      error('Hata', 'Soru kaydedilirken bir sorun oluştu.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={editing ? 'Soruyu Düzenle' : 'Yeni Soru Ekle'}
      footer={
        <>
          <button type="button" className="ds-btn-ghost" onClick={onClose}>Vazgeç</button>
          <button type="button" onClick={handleSave} disabled={saving} className="ds-btn-primary">
            {saving ? 'Kaydediliyor...' : (editing ? 'Değişiklikleri Kaydet' : 'Soruyu Ekle')}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <FormField label="Ders" className="flex-1">
            <Select value={subject} onChange={e => setSubject(e.target.value)}>
              {SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          </FormField>
          <FormField label="Sınıf" className="w-24">
            <Select value={grade} onChange={e => setGrade(e.target.value)}>
              {GRADES.map(g => <option key={g} value={g}>{g}</option>)}
            </Select>
          </FormField>
          <FormField label="Zorluk" className="w-28">
            <Select value={difficulty} onChange={e => setDifficulty(e.target.value)}>
              {DIFFICULTIES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
            </Select>
          </FormField>
        </div>

        <FormField label="Konu Başlığı" required>
          <Input type="text" value={topic} onChange={e => setTopic(e.target.value)} placeholder="Örn: Kalıtım Kanunları" />
        </FormField>

        <FormField label="Soru Metni" required>
          <TextArea value={questionText} onChange={e => setQuestionText(e.target.value)} rows={3} placeholder="Soru metni..." />
        </FormField>

        <fieldset className="form-field">
          <legend className="form-field__label">Seçenekler <span className="text-xs text-slate-500">(doğru olanı işaretleyin)</span></legend>
          <div className="flex flex-col gap-2 mt-1">
            {options.map((opt, idx) => {
              const letter = ['A', 'B', 'C', 'D'][idx];
              return (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correctOption"
                    checked={correctIndex === idx}
                    onChange={() => setCorrectIndex(idx)}
                    className="accent-emerald-500 w-4 h-4 flex-shrink-0"
                    aria-label={`${letter} seçeneğini doğru cevap olarak işaretle`}
                  />
                  <span className="text-xs font-mono text-slate-400 w-4" aria-hidden="true">{letter}</span>
                  <Input
                    type="text"
                    value={opt}
                    onChange={e => { const next = [...options]; next[idx] = e.target.value; setOptions(next); }}
                    placeholder={`${letter} seçeneği`}
                    aria-label={`${letter} seçeneği metni`}
                  />
                </div>
              );
            })}
          </div>
        </fieldset>

        <FormField label="Açıklama" hint="Opsiyonel — öğrenciye gösterilecek çözüm açıklaması">
          <TextArea value={explanation} onChange={e => setExplanation(e.target.value)} rows={2} placeholder="Çözüm açıklaması..." />
        </FormField>
      </div>
    </Modal>
  );
};

// ─── AI SORU ÜRETİCİ ─────────────────────────────────────────────────
const AIQuestionGeneratorModal = ({ isOpen, onClose, teacherId }) => {
  const { success, error } = useToast();
  const [subject, setSubject] = useState('Matematik');
  const [topic, setTopic] = useState('');
  const [grade, setGrade] = useState('10');
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState('medium');
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState([]); // [{...q, _saved}]

  useEffect(() => {
    if (!isOpen) { setGenerated([]); setTopic(''); }
  }, [isOpen]);

  const handleGenerate = async () => {
    if (!topic.trim()) { error('Eksik Bilgi', 'Lütfen bir konu girin.'); return; }
    setLoading(true);
    setGenerated([]);
    try {
      const diffLabel = DIFFICULTIES.find(d => d.value === difficulty)?.label || 'Orta';
      const res = await fetch(`${BACKEND_BASE.replace(/\/$/, '')}/generateQuestions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: teacherId,
          subject,
          topic: topic.trim(),
          grade,
          count: Number(count) || 5,
          difficulty: diffLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Üretim başarısız.');
      setGenerated((data.questions || []).map(q => ({ ...q, _saved: false })));
    } catch (err) {
      console.error('AI soru üretimi hatası:', err);
      error('Üretim Hatası', err.message || 'Sorular üretilemedi.');
    } finally {
      setLoading(false);
    }
  };

  // Üretilen bir soruyu havuza (questions koleksiyonu) kaydeder
  const handleAdd = async (idx) => {
    const q = generated[idx];
    if (!q || q._saved) return;
    try {
      const correctIndex = q.options.findIndex(o => o === q.correct_answer);
      const docBody = buildQuestionDoc(
        subject, topic, grade, difficulty,
        q.options, correctIndex >= 0 ? correctIndex : 0,
        q.question_text, q.explanation, teacherId, true,
      );
      await addDoc(collection(db, 'questions'), { ...docBody, createdAt: safeServerTimestamp() });
      setGenerated(prev => prev.map((item, i) => i === idx ? { ...item, _saved: true } : item));
      success('Eklendi', 'Soru havuzunuza eklendi.');
    } catch (err) {
      console.error('AI soru kaydetme hatası:', err);
      error('Hata', 'Soru kaydedilemedi.');
    }
  };

  const handleAddAll = async () => {
    for (let i = 0; i < generated.length; i++) {
      if (!generated[i]._saved) await handleAdd(i);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" title="AI ile Soru Üret">
      <p className="text-slate-400 text-sm mb-4">Yapay zekânın ürettiği soruları inceleyip onayladıklarınızı havuza ekleyin.</p>

      <div className="flex gap-3 flex-wrap">
        <FormField label="Ders" className="flex-1 min-w-[140px]">
          <Select value={subject} onChange={e => setSubject(e.target.value)}>
            {SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}
          </Select>
        </FormField>
        <FormField label="Sınıf" className="w-24">
          <Select value={grade} onChange={e => setGrade(e.target.value)}>
            {GRADES.map(g => <option key={g} value={g}>{g}</option>)}
          </Select>
        </FormField>
        <FormField label="Zorluk" className="w-28">
          <Select value={difficulty} onChange={e => setDifficulty(e.target.value)}>
            {DIFFICULTIES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
          </Select>
        </FormField>
        <FormField label="Adet" className="w-24">
          <Input type="number" min="1" max="10" value={count} onChange={e => setCount(e.target.value)} />
        </FormField>
      </div>

      <FormField label="Konu" required className="mt-3">
        <Input type="text" value={topic} onChange={e => setTopic(e.target.value)} placeholder="Örn: Mol Kavramı" />
      </FormField>

      <button onClick={handleGenerate} disabled={loading} className="ds-btn-primary w-full p-3 text-base mt-4 disabled:opacity-50 flex items-center justify-center gap-2">
        {loading ? <><Loader2 size={18} className="animate-spin" /> Üretiliyor...</> : <><Sparkles size={18} /> Soruları Üret</>}
      </button>

      {generated.length > 0 && (
        <div className="mt-5">
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-sm font-bold text-slate-300">Üretilen Sorular ({generated.length})</h3>
            <button onClick={handleAddAll} className="text-xs font-semibold text-indigo-400 hover:text-indigo-300">Tümünü Havuza Ekle</button>
          </div>
          <div className="flex flex-col gap-3">
            {generated.map((q, idx) => (
              <div key={idx} className="p-3 bg-white/5 border border-white/10 rounded-xl">
                <div className="text-sm text-slate-100 font-medium mb-2">
                  <MathMarkdown>{q.question_text}</MathMarkdown>
                </div>
                <ul className="text-xs flex flex-col gap-1 mb-3">
                  {q.options.map((o, i) => (
                    <li key={i} className={`flex gap-1.5 ${o === q.correct_answer ? 'text-emerald-400 font-semibold' : 'text-slate-400'}`}>
                      <span className="flex-shrink-0">{['A', 'B', 'C', 'D', 'E'][i]})</span>
                      <MathMarkdown inline>{o}</MathMarkdown>
                      {o === q.correct_answer && <span className="flex-shrink-0">✓</span>}
                    </li>
                  ))}
                </ul>
                {q._saved ? (
                  <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1"><Check size={14} /> Havuza eklendi</span>
                ) : (
                  <button onClick={() => handleAdd(idx)} className="text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg flex items-center gap-1">
                    <Plus size={14} /> Havuza Ekle
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
};

// ─── ANA SORU HAVUZU SEKMESİ ─────────────────────────────────────────
export default function QuestionPool() {
  const { success, error } = useToast();
  const teacherId = auth.currentUser?.uid;
  const [questions, setQuestions] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [aiOpen, setAiOpen] = useState(false);

  useEffect(() => {
    if (!teacherId) return;
    const qQ = query(collection(db, 'questions'), where('teacherId', '==', teacherId));
    const unsub = onSnapshot(
      qQ,
      (snap) => {
        setQuestions(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLoadError(false);
        setLoaded(true);
      },
      (err) => { console.warn('Soru havuzu yüklenemedi:', err); setLoadError(true); setLoaded(true); }
    );
    return () => unsub();
  }, [teacherId]);

  const handleDelete = async (id) => {
    try {
      await deleteDoc(doc(db, 'questions', id));
      success('Silindi', 'Soru havuzdan kaldırıldı.');
    } catch (err) {
      console.error('Soru silme hatası:', err);
      error('Hata', 'Soru silinemedi.');
    }
  };

  const openNew = () => { setEditing(null); setEditorOpen(true); };
  const openEdit = (q) => { setEditing(q); setEditorOpen(true); };

  const filtered = questions.filter(q => {
    const hay = `${q.topic || ''} ${q.text || q.question_text || ''} ${q.subjectTr || ''}`.toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  return (
    <div className="flex flex-col gap-4">
      {/* Üst eylem çubuğu */}
      <div className="ds-card ds-card--compact flex flex-col md:flex-row justify-between items-center gap-3">
        <label htmlFor="question-search" className="sr-only">Soru ara</label>
        <input
          id="question-search"
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Konu veya soru metni ile ara..."
          className="w-full md:flex-1 p-2.5 bg-white/5 border border-white/10 rounded-xl text-white text-sm outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <div className="flex gap-2 w-full md:w-auto">
          <button onClick={openNew} className="ds-btn-primary text-sm flex-1 md:flex-none">
            <Plus size={16} /> Yeni Soru
          </button>
          <button onClick={() => setAiOpen(true)} className="text-sm flex-1 md:flex-none flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 font-semibold transition-colors">
            <Sparkles size={16} /> AI ile Üret
          </button>
        </div>
      </div>

      {/* Soru listesi */}
      {!loaded ? (
        <div aria-busy="true" className="flex flex-col gap-3">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : loadError ? (
        <div className="ds-card">
          <ErrorState
            title="Soru havuzu yüklenemedi"
            description="Sorularınız alınırken bir sorun oluştu. Sayfayı yenileyip tekrar deneyin."
            onRetry={() => window.location.reload()}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="ds-card">
          <EmptyState
            icon={questions.length === 0 ? Library : SearchX}
            title={questions.length === 0 ? 'Soru Havuzunuz Boş' : 'Eşleşen Soru Yok'}
            description={questions.length === 0
              ? '"Yeni Soru" ya da "AI ile Üret" ile havuzunuza soru ekleyin.'
              : 'Arama kriterini değiştirerek tekrar deneyin.'}
          />
        </div>
      ) : (
        <div className="ds-card flex flex-col gap-2">
          <p className="text-xs text-slate-400 mb-1">{filtered.length} soru listeleniyor</p>
          {filtered.map(q => (
            <div key={q.id} className="flex items-center gap-3 p-3 bg-white/5 border border-white/5 rounded-xl">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-slate-100 font-medium truncate">{q.text || q.question_text}</p>
                <div className="flex items-center gap-2 mt-1 text-xs text-slate-400 flex-wrap">
                  <span className="px-2 py-0.5 bg-indigo-500/15 text-indigo-300 rounded">{q.subjectTr || SUBJECT_TR[q.category] || q.category}</span>
                  <span>{q.topic}</span>
                  <span>· {q.grade}. sınıf</span>
                  {q.is_ai_generated && <span className="text-indigo-400">· ✨ AI</span>}
                </div>
              </div>
              <button onClick={() => openEdit(q)} className="ui-icon-btn" aria-label={`"${q.topic}" sorusunu düzenle`} title="Düzenle">
                <Pencil size={15} aria-hidden="true" />
              </button>
              <button onClick={() => handleDelete(q.id)} className="ui-icon-btn hover:!text-red-400" aria-label={`"${q.topic}" sorusunu sil`} title="Sil">
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <QuestionEditorModal isOpen={editorOpen} onClose={() => setEditorOpen(false)} teacherId={teacherId} editing={editing} />
      <AIQuestionGeneratorModal isOpen={aiOpen} onClose={() => setAiOpen(false)} teacherId={teacherId} />
    </div>
  );
}
