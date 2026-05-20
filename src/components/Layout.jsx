import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion as Motion } from 'framer-motion';
import Sidebar from './Sidebar';
import FloatingAI from './FloatingAI';
import './Layout.css';

const pageVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.22, ease: 'easeOut' } },
  exit:    { opacity: 0, transition: { duration: 0.15, ease: 'easeIn' } },
};

export default function Layout({ userData }) {
  const location = useLocation();

  return (
    <div className="app-layout">
      <Sidebar userData={userData} />
      <div className="main-wrapper">
        <main className="content-area">
          <AnimatePresence mode="wait" initial={false}>
            <Motion.div
              key={location.pathname}
              variants={pageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="page-scrollable"
            >
              <Outlet />
            </Motion.div>
          </AnimatePresence>
        </main>
      </div>
      <FloatingAI />
    </div>
  );
}
