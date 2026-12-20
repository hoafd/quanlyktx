import React, { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient } from '../../api/apiClient';
import { ENDPOINTS } from '../../utils/constants';

interface StudentNotification {
  maThongBao: number;
  noiDung: string;
  ngayThongBao?: string;
  ngayTao?: string;
  trangThai?: string;
}

export default function NotificationDropdown() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const isStudent = user?.vaiTro === 'Student';

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['headerNotifications', user?.maTaiKhoan],
    queryFn: async () => {
      const raw = await apiClient.get<StudentNotification[]>(ENDPOINTS.USER_NOTIFICATIONS);
      return Array.isArray(raw) ? raw : [];
    },
    enabled: isStudent && !!user,
    retry: false,
  });

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, []);

  const count = isStudent ? items.length : 0;

  return (
    <div className="notification-wrapper" ref={ref}>
      <button
        type="button"
        className="notification-btn"
        onClick={() => setOpen((v) => !v)}
        aria-label="Thông báo"
        aria-expanded={open}
      >
        <i className="fas fa-bell" />
        {isStudent && count > 0 && (
          <span className="notification-badge">{count > 99 ? '99+' : count}</span>
        )}
      </button>
      {open && (
        <div className="notification-dropdown">
          <div className="notification-header">
            <span>Thông báo</span>
            <button type="button" className="btn-link" onClick={() => setOpen(false)}>
              Đóng
            </button>
          </div>
          <div className="notification-list">
            {!isStudent && (
              <div className="notification-empty">
                <i className="fas fa-bell" />
                <p>Thông báo quá hạn chỉ hiển thị cho tài khoản sinh viên. Admin/Officer xem tại menu hệ thống.</p>
              </div>
            )}
            {isStudent && isLoading && (
              <div className="notification-empty">
                <p>Đang tải...</p>
              </div>
            )}
            {isStudent && !isLoading && items.length === 0 && (
              <div className="notification-empty">
                <i className="fas fa-check-circle" />
                <p>Không có thông báo</p>
              </div>
            )}
            {isStudent &&
              !isLoading &&
              items.map((n) => (
                <div key={n.maThongBao} className="notification-item">
                  <div className="notification-item-icon">
                    <i className="fas fa-info-circle" />
                  </div>
                  <div className="notification-item-content">
                    <div className="notification-body">{n.noiDung}</div>
                    <div className="notification-time">
                      {n.ngayThongBao ?? n.ngayTao ?? ''}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
