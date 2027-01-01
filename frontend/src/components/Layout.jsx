import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  WalletCards,
  ArrowLeftRight,
  BarChart3,
  Settings,
  Users,
  MessageSquareCode,
  LogOut,
  Menu,
  X,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PwaInstallButton from './PwaInstallButton';

export default function Layout() {
  const { user, logout, isAdmin } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  const navClass = ({ isActive }) => `nav-link${isActive ? ' active' : ''}`;
  const bottomNavClass = ({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`;

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}

      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">
            <WalletCards size={20} />
          </div>
          <div>
            <div className="brand-title">Keuangan Keluarga</div>
            <div className="brand-sub">Skema Multi-Kantong</div>
          </div>
          <button
            type="button"
            className="mobile-menu-btn"
            style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: '#cbd5e1' }}
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav style={{ flex: 1, overflowY: 'auto' }} onClick={() => setSidebarOpen(false)}>
          <div className="nav-section-label">Menu Utama</div>
          <NavLink to="/" end className={navClass}>
            <LayoutDashboard size={17} /> Dashboard Kantong
          </NavLink>
          <NavLink to="/input-bulanan" className={navClass}>
            <WalletCards size={17} /> Input Uang Bulanan
          </NavLink>
          <NavLink to="/transaksi" className={navClass}>
            <ArrowLeftRight size={17} /> Transaksi & Mutasi
          </NavLink>
          <NavLink to="/grafik" className={navClass}>
            <BarChart3 size={17} /> Grafik & Target
          </NavLink>
          <NavLink to="/pengaturan" className={navClass}>
            <Settings size={17} /> Pengaturan
          </NavLink>

          {isAdmin && (
            <>
              <div className="nav-section-label" style={{ marginTop: 10 }}>
                Menu Admin
              </div>
              <NavLink to="/admin/users" className={navClass}>
                <Users size={17} /> Kelola Pengguna
              </NavLink>
              <NavLink to="/admin/web-js" className={navClass}>
                <MessageSquareCode size={17} /> WhatsApp Web JS
              </NavLink>
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div className="user-pill-name">{user?.full_name || user?.username}</div>
            <span className={`user-pill-role ${isAdmin ? 'role-admin' : 'role-user'}`}>
              {isAdmin ? 'Admin' : 'User Biasa'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="btn btn-outline"
            style={{ width: '100%', background: 'rgba(255,255,255,0.06)', color: '#f8fafc', borderColor: 'rgba(148,163,184,0.2)' }}
          >
            <LogOut size={16} /> Keluar
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="mobile-menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Buka menu">
              <Menu size={18} />
            </button>
            <span className="topbar-title">
              <span className="hide-xs">Sistem Keuangan Multi-Kantong · </span>
              {user?.full_name || user?.username}
            </span>
          </div>
          <div className="topbar-right">
            <PwaInstallButton compact />
            <span className={`badge ${isAdmin ? 'badge-green' : 'badge-blue'}`}>
              <ShieldCheck size={13} />
              <span className="hide-xs">{isAdmin ? 'Hak Akses Admin' : 'Hak Akses User'}</span>
              <span className="show-xs-only">{isAdmin ? 'Admin' : 'User'}</span>
            </span>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>

        {/* Navigasi Bawah Khusus Layar HP */}
        <nav className="mobile-bottom-nav" aria-label="Navigasi Cepat HP">
          <NavLink to="/" end className={bottomNavClass}>
            <LayoutDashboard size={18} />
            <span>Beranda</span>
          </NavLink>
          <NavLink to="/input-bulanan" className={bottomNavClass}>
            <WalletCards size={18} />
            <span>Gajian</span>
          </NavLink>
          <NavLink to="/transaksi" className={bottomNavClass}>
            <ArrowLeftRight size={18} />
            <span>Transaksi</span>
          </NavLink>
          <NavLink to="/grafik" className={bottomNavClass}>
            <BarChart3 size={18} />
            <span>Grafik</span>
          </NavLink>
          <NavLink to="/pengaturan" className={bottomNavClass}>
            <Settings size={18} />
            <span>Atur</span>
          </NavLink>
        </nav>
      </div>
    </div>
  );
}
