import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Search } from 'lucide-react';
import './Header.css';

export default function Header({ userData }) {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');

  const name = userData?.name || userData?.fullName || userData?.email?.split('@')[0] || 'Kullanıcı';
  const gradeText = userData?.grade || '9';
  const initials = name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase() || 'KU';

  const handleSearchChange = (event) => {
    const value = event.target.value;
    const url = new URL(window.location);

    if (value) {
      url.searchParams.set('search', value);
    } else {
      url.searchParams.delete('search');
    }

    window.history.replaceState({}, '', url);
    window.dispatchEvent(new CustomEvent('searchChange', { detail: value }));
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      navigate(`/student/lessons?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <header className="header glass-panel animate-fade-in flex items-center justify-between">
      <div className="header-welcome-left flex flex-col">
        <span className="welcome-subtitle text-xs text-slate-400 font-medium mb-0.5">Hoş geldin</span>
        <h2 className="welcome-title text-base font-bold text-white capitalize">{name} · {gradeText}. Sınıf</h2>
      </div>

      <div className="header-right-group flex items-center gap-4">
        <div className="header-search relative">
          <label htmlFor="header-search" className="sr-only">Ders ara</label>
          <Search size={16} className="search-icon absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            id="header-search"
            type="text"
            placeholder="Ders ara..."
            className="search-input"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); handleSearchChange(e); }}
            onKeyDown={handleSearchKeyDown}
          />
        </div>

        <button className="icon-btn relative bg-slate-500/10 p-2.5 rounded-xl border border-white/5 hover:bg-slate-500/20 text-slate-300 transition-colors" aria-label="Bildirimler, 3 okunmamış">
          <Bell size={18} aria-hidden="true" />
          <span className="badge absolute -top-1 -right-1 bg-rose-500 text-white rounded-full text-[10px] font-bold w-4 h-4 flex items-center justify-center shadow-lg shadow-rose-500/30" aria-hidden="true">3</span>
        </button>

        <button
          className="header-avatar-btn w-10 h-10 rounded-xl bg-indigo-600/20 text-indigo-300 flex items-center justify-center font-bold text-sm border border-indigo-500/20 hover:bg-indigo-600/30 hover:border-indigo-500/40 transition-all shadow-md shadow-indigo-500/10"
          onClick={() => navigate('/settings')}
          aria-label="Profili Aç"
        >
          {initials}
        </button>
      </div>
    </header>
  );
}
