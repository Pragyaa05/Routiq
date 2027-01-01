import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Boxes,
  CarFront,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  MoreHorizontal,
  Settings2,
  ShieldCheck,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from './BrandLogo';
import { AuroraBackground } from './AuroraBackground';
import { useAuth } from '../context/AuthContext';
import AssistantChat from './AssistantChat';
import { useTheme } from '../context/ThemeContext';

const navItems = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/shipments', label: 'Shipments', icon: ClipboardList },
  { to: '/vehicles', label: 'Vehicles', icon: Truck },
  { to: '/drivers', label: 'Drivers', icon: Users },
  { to: '/customers', label: 'Customers', icon: Boxes },
  { to: '/maintenance', label: 'Maintenance', icon: Settings2 },
  { to: '/expenses', label: 'Expenses', icon: CircleDollarSign },
];

function SidebarContent({ collapsed, onNavigate }) {
  const location = useLocation();
  const { user } = useAuth();
  const { isLight } = useTheme();
  const firstName = user?.name?.split(' ')[0] || 'Operator';

  return (
    <div className="sidebar-inner">
      <div className="sidebar-brand">
        <BrandLogo compact={collapsed} light={!isLight} />
      </div>
      <div className="sidebar-section-label">Workspace</div>
      <nav className="sidebar-nav" aria-label="Primary navigation">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
            title={collapsed ? label : undefined}
          >
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="active-nav" className="active-nav-pill" />}
                <Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} />
                {!collapsed && <span>{label}</span>}
                {!collapsed && label === 'Overview' && <span className="nav-live-dot" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-spacer" />
      {!collapsed && (
        <div className="sidebar-tip">
          <div className="sidebar-tip-icon"><BarChart3 size={16} /></div>
          <div>
            <p>Control tower</p>
            <span>AI risk alerts live on the dashboard.</span>
          </div>
        </div>
      )}
      <div className="sidebar-profile">
        <div className="avatar avatar-small">{firstName.slice(0, 1).toUpperCase()}</div>
        {!collapsed && <div className="sidebar-profile-copy"><strong>{firstName}</strong><span>{user?.role || 'operator'}</span></div>}
        {!collapsed && <MoreHorizontal size={17} className="sidebar-profile-more" />}
      </div>
    </div>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { user, logout } = useAuth();
  const { isLight, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const pageTitle = navItems.find((item) => item.to === location.pathname)?.label || 'Overview';
  const firstName = user?.name?.split(' ')[0] || 'Operator';

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <AuroraBackground className="app-aurora">
      <div className="app-shell">
        <aside className={`desktop-sidebar ${collapsed ? 'desktop-sidebar-collapsed' : ''}`}>
          <SidebarContent collapsed={collapsed} onNavigate={() => {}} />
          <button className="sidebar-collapse-button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </aside>

        <AnimatePresence>
          {mobileOpen && (
            <>
              <motion.button className="mobile-backdrop" aria-label="Close navigation" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
              <motion.aside className="mobile-sidebar" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 320, damping: 32 }}>
                <button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={19} /></button>
                <SidebarContent collapsed={false} onNavigate={() => setMobileOpen(false)} />
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <div className={`app-content ${collapsed ? 'app-content-expanded' : ''}`}>
          <header className="topbar">
            <div className="topbar-left">
              <button className="mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
              <div>
                <div className="eyebrow">Operations / {pageTitle}</div>
                <h1>{pageTitle}</h1>
              </div>
            </div>
            <div className="topbar-actions">
              <button className="icon-button" onClick={toggleTheme} aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'} title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}>
                {isLight ? <Moon size={18} /> : <Sun size={18} />}
              </button>
              <div className="topbar-user">
                <div className="avatar">{firstName.slice(0, 1).toUpperCase()}</div>
                <div className="topbar-user-copy"><strong>{user?.name || 'Operator'}</strong><span>{user?.role || 'operator'}</span></div>
              </div>
              <button className="logout-button" onClick={handleLogout} title="Log out"><LogOut size={17} /><span>Log out</span></button>
            </div>
          </header>
          <main className="app-main">
            <Outlet />
          </main>
        </div>
      </div>
      <AssistantChat />
    </AuroraBackground>
  );
}

// Kept local to avoid a separate state utility for this layout-only interaction.
import React from 'react';
