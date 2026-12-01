import React from 'react';
import { NavLink } from 'react-router-dom';

export default function Navbar({ savedCount }) {
  const linkClass = ({ isActive }) =>
    `px-3.5 py-1.5 rounded-full text-sm font-semibold transition ${
      isActive ? 'bg-ink text-white' : 'text-ink/70 hover:bg-white hover:text-ink'
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 px-4 sm:px-6 pt-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 rounded-full bg-white/80 backdrop-blur-md border border-white shadow-[0_10px_30px_rgba(123,92,255,0.12)] px-4 sm:px-5 h-16">
          <NavLink to="/" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-lime text-ink font-serif font-bold grid place-items-center">R</span>
            <span className="font-serif text-xl font-bold text-ink">RECS</span>
          </NavLink>

          <nav className="flex items-center gap-1 sm:gap-2">
            <NavLink to="/" className={linkClass} end>
              Home
            </NavLink>
            <NavLink to="/saved" className={linkClass}>
              Saved
              {savedCount > 0 && <span className="ml-1.5 opacity-80">{savedCount}</span>}
            </NavLink>
          </nav>
        </div>
      </header>

    </>
  );
}
