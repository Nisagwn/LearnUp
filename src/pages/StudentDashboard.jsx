import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Brain, BookOpen, ChevronRight, Target, Trophy, ClipboardList, Activity } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import JoinClass from '../components/JoinClass';
import AnnouncementsPanel from '../components/AnnouncementsPanel';
import RecommendedTopicsPanel from '../components/RecommendedTopicsPanel';
import StreakCard from '../components/badges/StreakCard';
import DailyGoalCard from '../components/badges/DailyGoalCard';
import QuestsPanel from '../components/quests/QuestsPanel';
import LeagueCard from '../components/league/LeagueCard';
import { useUserStats } from '../contexts/UserStatsContext';
import { getLevelInfo } from '../utils/levelSystem';
import useChartTheme, { tooltipStyle } from '../hooks/useChartTheme';
import { SkeletonCard } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import Header from '../components/Header';
import './StudentDashboard.css';

const readCount = (item, key, fallbackKey) => item?.[key] ?? item?.[fallbackKey] ?? 0;

export default function StudentDashboard() {
  const navigate = useNavigate();
  const { currentUser, userProfile, stats, masteryScores, weeklyData, loading } = useUserStats();
  const [searchQuery, setSearchQuery] = useState(new URLSearchParams(window.location.search).get('search') || '');
  const chart = useChartTheme();

  const formatLocalISO = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  useEffect(() => {
    const handleSearch = (event) => setSearchQuery(event.detail || '');
    window.addEventListener('searchChange', handleSearch);
    return () => window.removeEventListener('searchChange', handleSearch);
  }, []);

  const today = useMemo(() => {
    const todayIso = formatLocalISO(new Date());
    const todayData = weeklyData.find((item) => item.date === todayIso) || {};
    const correct = readCount(todayData, 'Doğru', 'DoÄŸru');
    const wrong = readCount(todayData, 'Yanlış', 'YanlÄ±ÅŸ');
    const empty = readCount(todayData, 'Boş', 'BoÅŸ');
    const solved = correct + wrong + empty;

    return {
      solved,
      correct,
      xp: correct * 10 + (solved - correct) * 2,
      successRate: solved ? Math.round((correct / solved) * 100) : stats.successRate,
    };
  }, [stats.successRate, weeklyData]);

  const todaySolvedDisplay = typeof stats.todaySolved === 'number' ? stats.todaySolved : today.solved;

  // Seviye Statistics/SettingsPage ile ayni kaynaktan (dogru cevap sayisi) hesaplanir.
  const { index: levelIndex, levelData } = getLevelInfo(stats.correctAnswers);
  const currentLevel = levelIndex + 1;

  const activeSubjects = useMemo(() => {
    const normalizedQuery = searchQuery.toLocaleLowerCase('tr-TR');

    return Object.keys(masteryScores)
      .filter((subject) => subject.toLocaleLowerCase('tr-TR').includes(normalizedQuery))
      .map((subject) => ({
        name: subject,
        total: masteryScores[subject].solved_count || 0,
        percent: masteryScores[subject].score || 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);
  }, [masteryScores, searchQuery]);

  const miniChartData = useMemo(() => weeklyData.map((item) => ({
    name: item.name,
    value: readCount(item, 'Doğru', 'DoÄŸru') + readCount(item, 'Yanlış', 'YanlÄ±ÅŸ') + readCount(item, 'Boş', 'BoÅŸ'),
    date: item.date,
  })), [weeklyData]);

  const handleStartQuiz = (subject) => {
    navigate(`/student/quiz?subject=${encodeURIComponent(subject)}`);
  };

  if (loading) {
    return (
      <div className="dashboard student-dashboard animate-fade-in pb-8" aria-busy="true">
        <div className="student-dashboard__grid">
          <SkeletonCard className="student-dashboard__main" lines={6} />
          <div className="student-dashboard__side flex flex-col gap-4">
            <SkeletonCard lines={3} />
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard student-dashboard animate-fade-in pb-8">
      <Header userData={userProfile || currentUser} />
      <div className="student-dashboard__subheader">
        <Link to="/student/statistics" className="ds-btn-ghost">İstatistikleri Görüntüle</Link>
      </div>

      <div className="student-dashboard__grid">
        <div className="student-dashboard__main-col">
        <section className="student-dashboard__main ds-card">
          <div className="continue-panel">
            <div>
              <div className="section-kicker">Sıradaki adım</div>
              <h2>Kaldığın Yerden Devam Et</h2>
              <p>{userProfile?.lastSolvedQuestion?.title || 'Son çözümün yok. Ders seçimi yaparak hızlıca başlayabilirsin.'}</p>
              <div className="continue-panel__actions">
                <button
                  type="button"
                  onClick={() => navigate(userProfile?.lastSolvedQuestion?.id ? `/student/quiz?resume=true&questionId=${encodeURIComponent(userProfile.lastSolvedQuestion.id)}` : '/student/quiz')}
                  className="ds-btn-primary"
                >
                  Devam Et
                  <ChevronRight size={16} />
                </button>
                
                {/* DÜZELTME: Direkt Quiz sayfasına atar, quiz sayfası açıldığında ders seçimi yapılması sağlanır */}
                <button 
                  type="button" 
                  onClick={() => navigate('/student/lessons')} 
                  className="ds-btn-ghost"
                >
                  Hemen Çöz
                </button>
              </div>
            </div>

            <div className="level-card">
              <Trophy size={20} />
              <span>Seviye</span>
              <strong>{currentLevel}</strong>
              <small>{levelData?.name || ''}</small>
            </div>
          </div>

          <div className="student-kpi-grid">
            <div className="student-kpi">
              <Target size={18} />
              <strong>{todaySolvedDisplay}</strong>
              <span>Bugün Çözülen</span>
            </div>
            <div className="student-kpi">
              <Trophy size={18} />
              <strong>{today.successRate}%</strong>
              <span>Doğruluk Oranı</span>
            </div>
          </div>

          <div className="quick-start">
            <div className="quick-start__title">
              <h3>Hızlı Başlat</h3>
              {searchQuery && <span>Arama: {searchQuery}</span>}
            </div>

            <div className="quick-start__grid">
              {activeSubjects.length === 0 ? (
                <div className="empty-subjects">
                  <EmptyState
                    icon={BookOpen}
                    title="Ders verisi yok"
                    description="Henüz yeterli ders verisi yok. Bir derse başlayarak ilk verileri oluştur."
                  />
                </div>
              ) : (
                activeSubjects.map((subject) => (
                  <button key={subject.name} type="button" onClick={() => handleStartQuiz(subject.name)} className="subject-card">
                    <span>{subject.name}</span>
                    <small>{subject.total} etkileşim · %{subject.percent}</small>
                    <div className="neon-progress">
                      <div className="neon-bar" style={{ width: `${Math.max(6, subject.percent)}%` }} />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </section>

          <div className="dashboard-action-row">
            <section className="ds-card ai-card">
              <div className="ai-card__icon">
                <ClipboardList size={20} />
              </div>
              <div>
                <h3>Ödevlerim</h3>
                <p>Öğretmeninin atadığı testleri görüntüle ve çöz.</p>
              </div>
              <button type="button" onClick={() => navigate('/student/assignments')} className="ds-btn-primary">Ödevleri Gör</button>
            </section>

            <section className="ds-card ai-card">
              <div className="ai-card__icon">
                <Brain size={20} />
              </div>
              <div>
                <h3>Yapay Zeka Asistanı</h3>
                <p>Takıldığın konularda hızlı açıklama ve ipucu al.</p>
              </div>
              <button type="button" onClick={() => navigate('/chatbot')} className="ds-btn-primary">Sohbet Başlat</button>
            </section>
          </div>

          <RecommendedTopicsPanel />

          <div className="join-class-wrap">
            <JoinClass />
          </div>
        </div>

        <aside className="student-dashboard__side">
          <section className="ds-card activity-card">
            <div className="activity-card__header">
              <div>
                <h3>Son 7 Gün Aktivite</h3>
                <span>Yanıt geçmişinden hesaplandı</span>
              </div>
            </div>
            <div className="activity-chart">
              {/* Genişliği Recharts'ın algılayabilmesi için ResponsiveContainer yerine
                  doğrudan sabit pixel boyut verilir. */}
              {miniChartData.some((d) => d.value > 0) ? (
                <div style={{ width: '100%', height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <AreaChart width={250} height={130} data={miniChartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <defs>
                      <linearGradient id="studentActivityGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={chart.c1} stopOpacity={0.3} />
                        <stop offset="100%" stopColor={chart.c1} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="name" stroke={chart.axis} fontSize={11} />
                    <YAxis stroke={chart.axis} fontSize={11} allowDecimals={false} />
                    <Tooltip contentStyle={tooltipStyle(chart)} />
                    <Area type="monotone" dataKey="value" stroke={chart.c1} fill="url(#studentActivityGradient)" strokeWidth={2} />
                  </AreaChart>
                </div>
              ) : (
                <EmptyState
                  icon={Activity}
                  title="Henüz aktivite yok"
                  description="Soru çözmeye başladığında son 7 günlük aktiviten burada görünecek."
                />
              )}
            </div>
          </section>

          <StreakCard />

          <LeagueCard />

          <DailyGoalCard />

          <QuestsPanel />

          <AnnouncementsPanel />
        </aside>
      </div>
    </div>
  );
}