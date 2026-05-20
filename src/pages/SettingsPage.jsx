import React, { useState, useEffect } from 'react';
import { User, GraduationCap, CalendarDays, Sun, Moon, Trophy, Volume2, VolumeX } from 'lucide-react';
import { auth, db } from '../firebase';
import { doc, getDoc } from 'firebase/firestore';
import { getLevelInfo } from '../utils/levelSystem';
import { useUserStats } from '../contexts/UserStatsContext';
import { SkeletonCard } from '../components/ui/Skeleton';
import { isSoundEnabled, setSoundEnabled, playSound } from '../utils/sound';

export default function SettingsPage() {
  const { stats } = useUserStats();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');
  const [soundOn, setSoundOn] = useState(isSoundEnabled());

  const applySound = (on) => {
    setSoundEnabled(on);
    setSoundOn(on);
    if (on) playSound('correct');
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    const fetchProfile = async () => {
      const user = auth.currentUser;
      if (!user) { setLoading(false); return; }

      const baseline = {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName || null,
      };

      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        if (snap.exists()) {
          const profileData = snap.data();
          let teacherName = '';
          let fetchedClassCode = '';

          if (profileData.role === 'student' && profileData.teacherId) {
            try {
              const teacherSnap = await getDoc(doc(db, 'users', profileData.teacherId));
              if (teacherSnap.exists()) {
                const teacherData = teacherSnap.data();
                teacherName = teacherData.name || teacherData.fullName || 'Bilinmeyen Öğretmen';
                fetchedClassCode = teacherData.classCode || '';
              }
            } catch (tErr) {
              console.warn('Öğretmen bilgisi çekilemedi:', tErr.message);
            }
          }

          setProfile({
            ...baseline,
            ...profileData,
            teacherName,
            classCode: fetchedClassCode || profileData.classCode,
          });
        } else {
          setProfile(baseline);
        }
      } catch (err) {
        setProfile(baseline);
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  if (loading) {
    return (
      <div className="dashboard animate-fade-in max-w-4xl mx-auto pb-12" aria-busy="true">
        <div className="flex flex-col gap-6">
          <SkeletonCard lines={3} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={4} />
          </div>
          <SkeletonCard lines={2} />
        </div>
      </div>
    );
  }

  const name = profile?.name || profile?.fullName || profile?.email?.split('@')[0] || 'Kullanıcı';
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'KU';
  const roleLabel = profile?.role === 'teacher' ? 'Öğretmen' : 'Öğrenci';
  const isTeacher = profile?.role === 'teacher';

  // Istatistikler Statistics sayfasiyla ayni kaynaktan (user_logs) gelir.
  const correct = stats.correctAnswers ?? 0;
  const solved  = stats.totalSolved ?? 0;
  const score   = correct * 10;

  const { levelData, index, progress, toNext } = getLevelInfo(correct);
  const currentLevel = index + 1;

  const createdAt = profile?.createdAt
    ? new Date(profile.createdAt).toLocaleDateString('tr-TR', { year: 'numeric', month: 'long', day: 'numeric' })
    : '—';

  return (
    <div className="dashboard animate-fade-in max-w-4xl mx-auto pb-12">
      <div className="flex flex-col gap-6">

        {/* Profil Kartı */}
        <div className="ds-card flex flex-col md:flex-row items-center gap-6 relative overflow-hidden">
          <div className="absolute right-0 top-0 w-64 h-64 blur-3xl rounded-full pointer-events-none"
            style={{ background: isTeacher ? 'rgba(99,102,241,0.06)' : `${levelData.color}08` }} />

          <div className="relative">
            <div className="w-24 h-24 rounded-full flex items-center justify-center text-3xl font-bold text-white shadow-lg relative animate-pulse-glow"
              style={{ background: isTeacher ? 'linear-gradient(135deg, #6366F1, #8B5CF6)' : `linear-gradient(135deg, ${levelData.color}, ${levelData.barColor})`, animationDuration: '4s' }}>
              {initials}
            </div>
            <div className="absolute -bottom-2 -right-2 w-10 h-10 rounded-full border-2 flex items-center justify-center text-lg shadow-md"
              style={{ background: '#0F172A', borderColor: isTeacher ? '#6366F1' : levelData.color }}
              title={isTeacher ? 'Öğretmen' : levelData.name}>
              {isTeacher ? <GraduationCap size={18} className="text-indigo-300" /> : levelData.emoji}
            </div>
          </div>

          <div className="text-center md:text-left flex-1">
            <div className="flex flex-col md:flex-row md:items-center gap-2 mb-2">
              <h1 className="text-3xl font-extrabold text-white capitalize">{name}</h1>
              <span className="px-3 py-1 rounded-full text-xs font-bold text-white tracking-wide uppercase self-center md:self-auto"
                style={isTeacher
                  ? { background: '#6366F1', boxShadow: '0 0 15px rgba(99,102,241,0.4)' }
                  : { background: levelData.color, boxShadow: `0 0 15px ${levelData.glow}` }}>
                {isTeacher ? '🎓 Öğretmen' : `${levelData.emoji} ${levelData.name}`}
              </span>
            </div>

            {isTeacher ? (
              <p className="text-slate-400 text-sm mb-3 font-medium italic">Sınıfını yönet, öğrencilerinin gelişimini takip et.</p>
            ) : (
              <>
                <p className="text-slate-400 text-sm mb-2 font-medium italic">{levelData.desc}</p>

                {/* Progress bar */}
                <div className="w-full max-w-xs mb-3">
                  <div className="flex justify-between text-xs text-slate-500 mb-1">
                    <span>Seviye {currentLevel}</span>
                    <span>{toNext > 0 ? `Sonraki için ${toNext} doğru daha` : 'Maks seviye!'}</span>
                  </div>
                  <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${progress}%`, background: levelData.barColor }} />
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center gap-4 text-xs text-slate-500 font-semibold justify-center md:justify-start">
              <span className="flex items-center gap-1.5"><GraduationCap size={14}/> {roleLabel}</span>
              <span>•</span>
              <span className="flex items-center gap-1.5"><CalendarDays size={14}/> Katılım: {createdAt}</span>
            </div>
          </div>
        </div>

        {/* Tema & Kişisel Bilgiler */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="ds-card flex flex-col gap-4">
            <h2 className="text-lg font-bold flex items-center gap-2 mb-2">
              <Sun size={20} className="text-amber-500 animate-spin" style={{ animationDuration: '8s' }} aria-hidden="true"/>
              Görünüm Ayarları
            </h2>
            <p className="text-sm text-slate-400 mb-2">Platform arayüzünü açık veya koyu tema olarak kişiselleştirin.</p>
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-500/5 border border-white/5">
              <span className="font-semibold text-sm" id="theme-label">Tema Seçimi</span>
              <div className="flex gap-2 p-1 bg-slate-500/10 rounded-xl" role="radiogroup" aria-labelledby="theme-label">
                <button type="button" role="radio" aria-checked={theme === 'light'} onClick={() => setTheme('light')}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${theme === 'light' ? 'bg-amber-500 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}>
                  <Sun size={14} aria-hidden="true"/> Açık Tema
                </button>
                <button type="button" role="radio" aria-checked={theme === 'dark'} onClick={() => setTheme('dark')}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${theme === 'dark' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}>
                  <Moon size={14} aria-hidden="true"/> Koyu Tema
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-500/5 border border-white/5">
              <span className="font-semibold text-sm" id="sound-label">Ses Efektleri</span>
              <div className="flex gap-2 p-1 bg-slate-500/10 rounded-xl" role="radiogroup" aria-labelledby="sound-label">
                <button type="button" role="radio" aria-checked={soundOn} onClick={() => applySound(true)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${soundOn ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}>
                  <Volume2 size={14} aria-hidden="true"/> Açık
                </button>
                <button type="button" role="radio" aria-checked={!soundOn} onClick={() => applySound(false)}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${!soundOn ? 'bg-slate-600 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}>
                  <VolumeX size={14} aria-hidden="true"/> Kapalı
                </button>
              </div>
            </div>
          </div>

          <div className="ds-card flex flex-col gap-4">
            <h2 className="text-lg font-bold flex items-center gap-2 mb-2">
              <User size={20} className="text-indigo-400"/> Kişisel Bilgiler
            </h2>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-sm py-2 border-b border-white/5">
                <span className="text-slate-400 font-medium">E-posta</span>
                <span className="font-semibold text-white">{profile?.email || '—'}</span>
              </div>
              {!isTeacher && (
                <div className="flex items-center justify-between text-sm py-2 border-b border-white/5">
                  <span className="text-slate-400 font-medium">Öğretmen</span>
                  <span className="font-semibold text-white">{profile?.teacherName || '—'}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm py-2 border-b border-white/5">
                <span className="text-slate-400 font-medium">Rol</span>
                <span className="font-semibold text-white">{roleLabel}</span>
              </div>
              <div className="flex items-center justify-between text-sm py-2">
                <span className="text-slate-400 font-medium">Sınıf Kodu</span>
                <span className="font-semibold" style={{ color: '#A5B4FC' }}>
                  {profile?.classCode || '—'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Gelişim İstatistikleri — yalnızca öğrenciler için (öğretmenler quiz çözmez) */}
        {!isTeacher && (
          <div className="ds-card flex flex-col gap-6">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Trophy size={20} className="text-yellow-500"/> Gelişim İstatistikleri
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-500/5 border border-white/5 flex flex-col items-center text-center">
                <span className="text-3xl font-extrabold text-indigo-400 mb-1">{solved}</span>
                <span className="text-xs text-slate-400 font-medium">Toplam Soru</span>
              </div>
              <div className="p-4 rounded-xl bg-slate-500/5 border border-white/5 flex flex-col items-center text-center">
                <span className="text-3xl font-extrabold text-emerald-400 mb-1">{correct}</span>
                <span className="text-xs text-slate-400 font-medium">Doğru Cevap</span>
              </div>
              <div className="p-4 rounded-xl bg-slate-500/5 border border-white/5 flex flex-col items-center text-center">
                <span className="text-3xl font-extrabold text-amber-400 mb-1">{score}</span>
                <span className="text-xs text-slate-400 font-medium">Toplam Puan</span>
              </div>
              <div className="p-4 rounded-xl bg-slate-500/5 border border-white/5 flex flex-col items-center text-center">
                <span className="text-3xl font-extrabold mb-1" style={{ color: levelData.barColor }}>{currentLevel}</span>
                <span className="text-xs text-slate-400 font-medium">{levelData.emoji} {levelData.name}</span>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
