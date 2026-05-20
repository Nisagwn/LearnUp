import React, { useState } from 'react';
import { Award } from 'lucide-react';
import { useUserStats } from '../contexts/UserStatsContext';
import useBadges from '../hooks/useBadges';
import { BADGE_GROUPS } from '../utils/badges';
import Header from '../components/Header';
import BadgeGrid from '../components/badges/BadgeGrid';
import DailyGoalRing from '../components/badges/DailyGoalRing';
import DailyGoalModal from '../components/badges/DailyGoalModal';
import StreakCard from '../components/badges/StreakCard';
import QuestsPanel from '../components/quests/QuestsPanel';

export default function BadgesPage() {
  const { userProfile, currentUser, stats } = useUserStats();
  const { catalog, earnedIds, totalEarned } = useBadges();
  const [goalModalOpen, setGoalModalOpen] = useState(false);

  const goal = userProfile?.dailyGoal ?? 20;
  const todaySolved = stats?.todaySolved ?? 0;

  return (
    <div className="dashboard student-dashboard animate-fade-in pb-8">
      <Header userData={userProfile || currentUser} />

      <div className="dashboard-header mb-6 mt-4">
        <h1 className="page-title flex items-center gap-2"><Award size={26} /> Rozetler & Hedef</h1>
        <p className="page-subtitle">Başarılarını topla, günlük hedefini takip et.</p>
      </div>

      <div className="ds-card flex items-center gap-6 mb-6 flex-wrap">
        <DailyGoalRing todaySolved={todaySolved} goal={goal} onEdit={() => setGoalModalOpen(true)} />
        <div className="flex-1 min-w-[180px]">
          <h3 className="text-lg font-bold text-white mb-1">Günlük Hedef</h3>
          <p className="text-sm text-slate-400">
            {todaySolved >= goal
              ? 'Bugünkü hedefini tamamladın! 🎉'
              : `Hedefe ${goal - todaySolved} soru kaldı.`}
          </p>
          <p className="text-xs text-slate-500 mt-2">Kazanılan rozet: {totalEarned}/{catalog.length}</p>
        </div>
      </div>

      {/* Seri + Günlük Görevler */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <StreakCard />
        <QuestsPanel />
      </div>

      {BADGE_GROUPS.map(g => {
        const groupBadges = catalog.filter(b => b.group === g.id);
        return (
          <div key={g.id} className="mb-6">
            <h2 className="section-title mb-3">{g.label}</h2>
            <BadgeGrid catalog={groupBadges} earnedIds={earnedIds} />
          </div>
        );
      })}

      <DailyGoalModal isOpen={goalModalOpen} onClose={() => setGoalModalOpen(false)} currentGoal={goal} />
    </div>
  );
}
