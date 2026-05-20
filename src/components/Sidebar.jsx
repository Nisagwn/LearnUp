import { NavLink, useNavigate } from 'react-router-dom';
import { BookOpen, User, MessageSquare, BarChart, LogOut, Settings, ClipboardList, Library, RotateCcw, Award, Star, StickyNote, Trophy } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import './Sidebar.css';

export default function Sidebar({ userData }) {
  const navigate = useNavigate();
  const role = userData?.role || 'student';

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate('/');
    } catch (_err) {
      // Logout failure should not break the navigation shell.
    }
  };

  return (
    <aside className="sidebar ds-card">
      <div className="sidebar-header">
        <div className="logo-icon bg-gradient">
          <BookOpen size={24} color="white" />
        </div>
        <h2 className="logo-text">Learn<span>Up</span></h2>
      </div>

      <nav className="sidebar-nav" aria-label="Ana menü">
        {role === 'student' && (
          <>
            <p className="nav-label">MENÜ</p>
            <NavLink to="/student" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <User size={20} />
              <span>Öğrenci Panosu</span>
            </NavLink>
            <NavLink to="/chatbot" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <MessageSquare size={20} />
              <span>AI Asistanı</span>
            </NavLink>
            <NavLink to="/student/statistics" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <BarChart size={20} />
              <span>İstatistikler</span>
            </NavLink>
            <NavLink to="/student/lessons" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <BookOpen size={20} />
              <span>Dersler</span>
            </NavLink>
            <NavLink to="/student/assignments" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <ClipboardList size={20} />
              <span>Ödevlerim</span>
            </NavLink>
            <NavLink to="/student/wrong-answers" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <RotateCcw size={20} />
              <span>Yanlışlarım</span>
            </NavLink>
            <NavLink to="/student/badges" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Award size={20} />
              <span>Rozetler</span>
            </NavLink>
            <NavLink to="/student/league" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Trophy size={20} />
              <span>Lig</span>
            </NavLink>
            <NavLink to="/student/bookmarks" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Star size={20} />
              <span>Favori Sorularım</span>
            </NavLink>
            <NavLink to="/student/notes" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <StickyNote size={20} />
              <span>Notlarım</span>
            </NavLink>
          </>
        )}

        {role === 'teacher' && (
          <>
            <p className="nav-label mt-2">Öğretmen Menüsü</p>
            <NavLink to="/teacher" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <BarChart size={20} />
              <span>Analiz Panosu</span>
            </NavLink>
            <NavLink to="/teacher/students" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <User size={20} />
              <span>Öğrenciler</span>
            </NavLink>
            <NavLink to="/teacher/tests" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <BookOpen size={20} />
              <span>Ödevler / Testler</span>
            </NavLink>
            <NavLink to="/teacher/questions" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Library size={20} />
              <span>Soru Havuzu</span>
            </NavLink>
          </>
        )}
      </nav>

      <div className="sidebar-footer">
        <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''} mb-2 w-full flex items-center gap-3`}>
          <Settings size={20} />
          <span>Ayarlar</span>
        </NavLink>
        <button onClick={handleLogout} className="nav-item btn-transparent w-full flex items-center gap-3">
          <LogOut size={20} />
          <span>Çıkış Yap</span>
        </button>
      </div>
    </aside>
  );
}
