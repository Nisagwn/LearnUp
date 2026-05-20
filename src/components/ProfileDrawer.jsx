import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import { X, User, Mail, BookOpen, GraduationCap, Shield, LogOut, Camera, Pencil, CalendarDays, Link2, Sparkles, Sun, Moon } from 'lucide-react';
import { auth, db } from '../firebase';
import { doc, getDoc } from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { useUserStats } from '../contexts/UserStatsContext';
import './ProfileDrawer.css';

const overlayVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
  exit: { opacity: 0 },
};

const drawerVariants = {
  hidden:  { x: '100%', opacity: 0 },
  visible: { x: 0,      opacity: 1, transition: { type: 'spring', damping: 28, stiffness: 260 } },
  exit:    { x: '100%', opacity: 0, transition: { duration: 0.22, ease: 'easeIn' } },
};

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ProfileDrawer({ isOpen, onClose }) {
  const navigate   = useNavigate();
  const { userProfile, stats, masteryScores, loading } = useUserStats();
  const [teacherName, setTeacherName] = useState('');
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');
  const panelRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  // Açılışta panele odaklan, kapanışta önceki odağa dön
  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement;
    const timer = setTimeout(() => {
      const nodes = panelRef.current?.querySelectorAll(FOCUSABLE);
      (nodes && nodes.length ? nodes[0] : panelRef.current)?.focus();
    }, 60);
    return () => {
      clearTimeout(timer);
      previouslyFocused?.focus?.();
    };
  }, [isOpen]);

  // Esc ile kapat + Tab odak tuzağı
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') { onClose(); return; }
    if (e.key !== 'Tab') return;
    const nodes = panelRef.current?.querySelectorAll(FOCUSABLE);
    if (!nodes || nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }, [onClose]);

  // Fetch teacher name if student is connected to a teacher
  useEffect(() => {
    if (!isOpen || !userProfile?.teacherId) return;

    const fetchTeacherName = async () => {
      try {
        const teacherSnap = await getDoc(doc(db, 'users', userProfile.teacherId));
        if (teacherSnap.exists()) {
          const teacherData = teacherSnap.data();
          setTeacherName(teacherData.name || teacherData.fullName || 'Bilinmeyen Öğretmen');
        }
      } catch (err) {
        console.warn('Öğretmen bilgisi çekilemedi:', err.message);
      }
    };

    fetchTeacherName();
  }, [isOpen, userProfile?.teacherId]);

  const handleLogout = async () => {
    await signOut(auth);
    onClose();
    navigate('/');
  };

  const name      = userProfile?.name || userProfile?.fullName || auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || 'Kullanıcı';
  const initials  = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'KU';
  const roleLabel = userProfile?.role === 'teacher' ? 'Öğretmen' : 'Öğrenci';
  const createdAt = userProfile?.createdAt
    ? (typeof userProfile.createdAt === 'string'
        ? new Date(userProfile.createdAt).toLocaleDateString('tr-TR', { year: 'numeric', month: 'long', day: 'numeric' })
        : userProfile.createdAt?.toDate
          ? userProfile.createdAt.toDate().toLocaleDateString('tr-TR', { year: 'numeric', month: 'long', day: 'numeric' })
          : null)
    : null;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <Motion.div
            className="pd-backdrop"
            variants={overlayVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={onClose}
          />

          {/* Drawer Panel */}
          <Motion.aside
            ref={panelRef}
            className="pd-panel glass-panel-strong"
            role="dialog"
            aria-modal="true"
            aria-label="Profil paneli"
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            variants={drawerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            {/* Close Button */}
            <button className="pd-close" onClick={onClose} aria-label="Profil panelini kapat">
              <X size={18} aria-hidden="true" />
            </button>

            {/* Avatar Hero */}
            <div className="pd-hero">
              <div className="pd-avatar-ring">
                <div className="pd-avatar-inner">
                  <span className="pd-initials">{initials}</span>
                </div>
                <div className="pd-avatar-badge">
                  {userProfile?.role === 'teacher'
                    ? <Shield size={12} />
                    : <GraduationCap size={12} />}
                </div>
              </div>
              <h2 className="pd-name capitalize">{name}</h2>
              <span className="pd-role-badge">{roleLabel}</span>
            </div>

            {/* Info Section */}
            {loading ? (
              <div className="pd-loading">
                <div className="pd-skeleton" />
                <div className="pd-skeleton" style={{ width: '70%' }} />
                <div className="pd-skeleton" style={{ width: '85%' }} />
              </div>
            ) : (
              <div className="pd-info-list">
                {/* Ad Soyad */}
                <div className="pd-info-item">
                  <div className="pd-info-icon"><User size={16} /></div>
                  <div className="pd-info-content">
                    <span className="pd-info-label">Ad Soyad</span>
                    <span className="pd-info-value capitalize">{name}</span>
                  </div>
                </div>

                {/* E-posta */}
                <div className="pd-info-item">
                  <div className="pd-info-icon"><Mail size={16} /></div>
                  <div className="pd-info-content">
                    <span className="pd-info-label">E-posta</span>
                    <span className="pd-info-value">{userProfile?.email || auth.currentUser?.email || '—'}</span>
                  </div>
                </div>

                {/* Sınıf */}
                {userProfile?.grade && (
                  <div className="pd-info-item">
                    <div className="pd-info-icon"><BookOpen size={16} /></div>
                    <div className="pd-info-content">
                      <span className="pd-info-label">Sınıf / Şube</span>
                      <span className="pd-info-value">{userProfile.studentClass ? userProfile.studentClass : `${userProfile.grade}. Sınıf`}</span>
                    </div>
                  </div>
                )}

                {/* Rol */}
                <div className="pd-info-item">
                  <div className="pd-info-icon"><GraduationCap size={16} /></div>
                  <div className="pd-info-content">
                    <span className="pd-info-label">Rol</span>
                    <span className="pd-info-value">{roleLabel}</span>
                  </div>
                </div>

                {/* Okul */}
                {userProfile?.school && (
                  <div className="pd-info-item">
                    <div className="pd-info-icon"><GraduationCap size={16} /></div>
                    <div className="pd-info-content">
                      <span className="pd-info-label">Okul</span>
                      <span className="pd-info-value">{userProfile.school}</span>
                    </div>
                  </div>
                )}

                {/* Öğretmene Bağlılık ve Öğretmen/Sınıf Detayları */}
                {userProfile?.role === 'student' && (
                  <>
                    <div className="pd-info-item">
                      <div className="pd-info-icon"><Link2 size={16} /></div>
                      <div className="pd-info-content">
                        <span className="pd-info-label">Sınıf Bağlantısı</span>
                        <span className={`pd-info-value ${userProfile?.teacherId ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {userProfile?.teacherId ? '✅ Sınıfa Bağlı' : '⚠️ Sınıfa Bağlı Değil'}
                        </span>
                      </div>
                    </div>

                    {userProfile?.teacherId && (
                      <>
                        <div className="pd-info-item">
                          <div className="pd-info-icon" style={{ background: 'rgba(99, 102, 241, 0.1)', color: '#818cf8' }}><User size={16} /></div>
                          <div className="pd-info-content">
                            <span className="pd-info-label">Sınıf Öğretmeni</span>
                            <span className="pd-info-value text-indigo-300 capitalize">{teacherName || 'Yükleniyor...'}</span>
                          </div>
                        </div>

                        <div className="pd-info-item">
                          <div className="pd-info-icon" style={{ background: 'rgba(139, 92, 246, 0.1)', color: '#a78bfa' }}><Shield size={16} /></div>
                          <div className="pd-info-content">
                            <span className="pd-info-label">Sınıf Kodu (ID)</span>
                            <span className="pd-info-value pd-mono" style={{ color: '#c084fc', fontFamily: 'monospace', letterSpacing: '0.5px' }}>{userProfile?.classCode}</span>
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* Yapay Zeka Destekli Öğrenme Kartı */}
                {userProfile?.role === 'student' && (
                  <div className="pd-info-item ai-learning-card" style={{ border: '1px solid rgba(139, 92, 246, 0.2)', background: 'rgba(139, 92, 246, 0.05)' }}>
                    <div className="pd-info-icon" style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: 'white' }}><Sparkles size={16} /></div>
                    <div className="pd-info-content">
                      <span className="pd-info-label" style={{ color: '#c084fc', fontWeight: 'semibold' }}>Yapay Zeka Destekli Öğrenme</span>
                      <span className="pd-info-value" style={{ color: '#e2e8f0', fontWeight: 'bold' }}>
                        {userProfile?.totalChatMessages ?? 0} Etkileşim
                      </span>
                    </div>
                  </div>
                )}

                {/* Ustalık Seviyeleri */}
                {userProfile?.role === 'student' && Object.keys(masteryScores).length > 0 && (
                  <div className="pd-mastery-section" style={{ marginTop: '1rem', padding: '0.75rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: '#94a3b8', fontWeight: 'bold' }}>
                      <Sparkles size={14} color="#a78bfa" />
                      <span>Ustalık Seviyeleri</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                      {Object.entries(masteryScores).map(([subject, data]) => {
                        const score = data.score ?? 0;
                        const capitalizedSubject = subject.charAt(0).toUpperCase() + subject.slice(1);
                        const getMasteryTier = (val) => {
                          if (val <= 20) return { title: 'Çırak', badge: '🌱', color: '#60a5fa' };
                          if (val <= 50) return { title: 'Gezgin', badge: '🧭', color: '#34d399' };
                          if (val <= 80) return { title: 'Kaşif', badge: '🏹', color: '#fbbf24' };
                          return { title: 'Üstat', badge: '👑', color: '#a78bfa' };
                        };
                        const tier = getMasteryTier(score);
                        return (
                          <div key={subject} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem' }}>
                              <span style={{ color: '#e2e8f0', fontWeight: 'medium' }}>{capitalizedSubject}</span>
                              <span style={{ color: tier.color, fontWeight: 'bold' }}>{tier.badge} {tier.title} ({score}%)</span>
                            </div>
                            <div style={{ width: '100%', height: '5px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: '99px', overflow: 'hidden' }}>
                              <div style={{ width: `${score}%`, height: '100%', background: tier.color, borderRadius: '99px' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Sınıf Kodu (Öğretmen) */}
                {userProfile?.classCode && (
                  <div className="pd-info-item">
                    <div className="pd-info-icon"><Shield size={16} /></div>
                    <div className="pd-info-content">
                      <span className="pd-info-label">Sınıf Kodu</span>
                      <span className="pd-info-value pd-mono">{userProfile.classCode}</span>
                    </div>
                  </div>
                )}

                {/* Kayıt Tarihi */}
                {createdAt && (
                  <div className="pd-info-item">
                    <div className="pd-info-icon"><CalendarDays size={16} /></div>
                    <div className="pd-info-content">
                      <span className="pd-info-label">Kayıt Tarihi</span>
                      <span className="pd-info-value">{createdAt}</span>
                    </div>
                  </div>
                )}

                {/* Tema Ayarı */}
                <div className="pd-info-item" style={{ border: '1px solid var(--border-color)', background: 'rgba(255, 255, 255, 0.02)' }}>
                  <div className="pd-info-icon" style={{ background: theme === 'light' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(139, 92, 246, 0.15)', color: theme === 'light' ? '#f59e0b' : '#a78bfa' }}>
                    {theme === 'light' ? <Sun size={16} /> : <Moon size={16} />}
                  </div>
                  <div className="pd-info-content" style={{ flex: 1 }}>
                    <span className="pd-info-label">Görünüm</span>
                    <span className="pd-info-value">{theme === 'light' ? 'Açık Tema' : 'Koyu Tema'}</span>
                  </div>
                  <div role="radiogroup" aria-label="Tema seçimi" style={{ display: 'flex', gap: '0.25rem', background: 'rgba(255, 255, 255, 0.05)', padding: '0.25rem', borderRadius: '10px' }}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={theme === 'light'}
                      aria-label="Açık tema"
                      onClick={() => setTheme('light')}
                      style={{
                        padding: '0.4rem 0.6rem',
                        borderRadius: '6px',
                        border: 'none',
                        background: theme === 'light' ? 'var(--accent-secondary)' : 'transparent',
                        color: theme === 'light' ? 'white' : 'var(--text-secondary)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '0.75rem',
                        fontWeight: 'bold',
                        transition: 'all 0.2s'
                      }}
                    >
                      <Sun size={12} />
                      <span>Açık</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={theme === 'dark'}
                      aria-label="Koyu tema"
                      onClick={() => setTheme('dark')}
                      style={{
                        padding: '0.4rem 0.6rem',
                        borderRadius: '6px',
                        border: 'none',
                        background: theme === 'dark' ? 'var(--accent-primary)' : 'transparent',
                        color: theme === 'dark' ? 'white' : 'var(--text-secondary)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '0.75rem',
                        fontWeight: 'bold',
                        transition: 'all 0.2s'
                      }}
                    >
                      <Moon size={12} />
                      <span>Koyu</span>
                    </button>
                  </div>
                </div>

                {/* İstatistikler - Gerçek Veriler */}
                <div className="pd-stats-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', width: '100%' }}>
                  <div className="pd-stat-pill" style={{ margin: 0 }}>
                    <span className="pd-stat-num">{stats.totalSolved}</span>
                    <span className="pd-stat-lbl">Çözülen</span>
                  </div>
                  <div className="pd-stat-pill" style={{ margin: 0 }}>
                    <span className="pd-stat-num">{stats.successRate}%</span>
                    <span className="pd-stat-lbl">Başarı</span>
                  </div>
                  <div className="pd-stat-pill" style={{ margin: 0 }}>
                    <span className="pd-stat-num">{stats.totalXP}</span>
                    <span className="pd-stat-lbl">XP</span>
                  </div>
                  <div className="pd-stat-pill" style={{ margin: 0 }}>
                    <span className="pd-stat-num">{stats.level}</span>
                    <span className="pd-stat-lbl">Seviye</span>
                  </div>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="pd-footer">
              <button className="pd-logout-btn" onClick={handleLogout}>
                <LogOut size={16} />
                Çıkış Yap
              </button>
            </div>
          </Motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
