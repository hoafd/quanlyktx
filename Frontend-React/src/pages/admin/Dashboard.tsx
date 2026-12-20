// Dashboard - Admin Overview with React Query + Recharts
import React, { useState } from 'react';
import { useDashboard } from '../../hooks/useDashboard';
import { useReportOccupancy } from '../../hooks/useReports';
import { useReportRevenue } from '../../hooks/useReports';
import { useGenerateMonthlyBills } from '../../hooks/useBills';
import { formatNumber, getCurrentMonth, getCurrentYear } from '../../utils/formatters';
import Alert from '../../components/common/Alert';
import { OccupancyPieChart, OccupancyAreaChart, RevenueBarChart } from '../../components/charts/OccupancyChart';

export default function Dashboard() {
  const { data: stats, isLoading, error, refetch } = useDashboard();
  const [thang, setThang] = useState(getCurrentMonth());
  const [nam, setNam] = useState(getCurrentYear());
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState<'success' | 'danger' | 'warning' | 'info'>('info');

  // Charts data
  const { data: occupancyData } = useReportOccupancy(thang, nam);
  const { data: revenueData } = useReportRevenue(thang, nam);

  // Mutation for generating bills
  const generateBills = useGenerateMonthlyBills();

  const handleGenerateBills = async () => {
    if (!window.confirm(`Tạo hóa đơn tháng ${thang}/${nam}?`)) return;
    try {
      await generateBills.mutateAsync({ thang, nam });
      setAlertMsg(`Đã tạo hóa đơn tháng ${thang}/${nam} thành công!`);
      setAlertType('success');
      refetch();
    } catch (err) {
      setAlertMsg(err instanceof Error ? err.message : 'Tạo hóa đơn thất bại');
      setAlertType('danger');
    }
  };

  // Pie chart data
  const pieData = stats
    ? [
        { name: 'Đã thuê', value: stats.totalRooms - stats.emptyRooms },
        { name: 'Trống', value: stats.emptyRooms },
        { name: 'Đầy', value: stats.fullRooms },
      ]
    : [];

  const statCards = [
    { label: 'Tổng số tòa nhà', value: formatNumber(stats?.totalBuildings ?? 0), icon: 'fa-building', color: '#4f46e5', bg: '#eef2ff' },
    { label: 'Tổng số phòng', value: formatNumber(stats?.totalRooms ?? 0), icon: 'fa-door-open', color: '#22c55e', bg: '#f0fdf4' },
    { label: 'Tổng số sinh viên', value: formatNumber(stats?.totalStudents ?? 0), icon: 'fa-user-graduate', color: '#8b5cf6', bg: '#f5f3ff' },
    { label: 'Hóa đơn chưa thanh toán', value: formatNumber(stats?.unpaidBills ?? 0), icon: 'fa-file-invoice-dollar', color: '#ef4444', bg: '#fef2f2' },
  ];

  const quickStats = [
    { label: 'Tỷ lệ lấp đầy', value: `${stats?.occupancyRate ?? 0}%`, icon: 'fa-chart-pie', color: '#4f46e5', bg: '#eef2ff' },
    { label: 'Phòng trống', value: formatNumber(stats?.emptyRooms ?? 0), icon: 'fa-bed', color: '#22c55e', bg: '#f0fdf4' },
    { label: 'Phòng đầy', value: formatNumber(stats?.fullRooms ?? 0), icon: 'fa-house-user', color: '#f59e0b', bg: '#fffbeb' },
    { label: 'Yêu cầu chờ duyệt', value: formatNumber(stats?.pendingRequests ?? 0), icon: 'fa-clock', color: '#f59e0b', bg: '#fffbeb' },
  ];

  const overviewMetrics = [...statCards, ...quickStats];

  return (
    <div className="page-header admin-dashboard">
      <div className="page-header-content admin-dashboard__intro">
        <div>
          <h1><i className="fas fa-tachometer-alt"></i> Dashboard</h1>
          <p>Trang quản trị tổng quan hệ thống Ký túc xá</p>
        </div>
      </div>

      {alertMsg && <Alert message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />}

      <div className="card dashboard-toolbar-card">
        <div className="card-body dashboard-toolbar-inner">
          <div className="dashboard-toolbar-title">
            <i className="fas fa-file-invoice-dollar"></i>
            <span>Tạo hóa đơn theo tháng</span>
          </div>
          <div className="dashboard-toolbar-controls">
            <label className="dashboard-toolbar-label">Tháng</label>
            <select className="form-control dashboard-toolbar-select" value={thang} onChange={(e) => setThang(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <label className="dashboard-toolbar-label">Năm</label>
            <select className="form-control dashboard-toolbar-select" value={nam} onChange={(e) => setNam(Number(e.target.value))}>
              {Array.from({ length: 5 }, (_, i) => getCurrentYear() - 2 + i).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button type="button" className="btn btn-primary" onClick={handleGenerateBills} disabled={generateBills.isPending}>
              {generateBills.isPending ? (
                <><i className="fas fa-spinner fa-spin"></i> Đang tạo...</>
              ) : (
                <><i className="fas fa-plus"></i> Tạo hóa đơn</>
              )}
            </button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="text-center p-5"><i className="fas fa-spinner fa-spin fa-2x"></i></div>
      ) : error ? (
        <Alert message={error.message} type="danger" />
      ) : (
        <>
          <section className="dashboard-metrics" aria-label="Chỉ số tổng quan">
            <h2 className="dashboard-section-title">Chỉ số tổng quan</h2>
            <div className="stats-grid stats-grid--dashboard">
              {overviewMetrics.map((card) => (
                <div key={card.label} className="stat-card stat-card--dashboard">
                  <div className="stat-icon" style={{ color: card.color }}>
                    <i className={`fas ${card.icon}`}></i>
                  </div>
                  <div className="stat-info">
                    <span className="stat-label">{card.label}</span>
                    <span className="stat-value">{card.value}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="dashboard-charts" aria-label="Biểu đồ">
            <h2 className="dashboard-section-title">Phân tích</h2>
            <div className="dashboard-charts-grid">
              <div className="card dashboard-chart-card">
                <div className="card-header">
                  <h3><i className="fas fa-chart-pie"></i> Tỷ lệ lấp đầy</h3>
                </div>
                <div className="card-body dashboard-chart-body">
                  <OccupancyPieChart data={pieData} />
                </div>
              </div>
              <div className="card dashboard-chart-card">
                <div className="card-header">
                  <h3><i className="fas fa-chart-area"></i> Lấp đầy theo tòa nhà</h3>
                </div>
                <div className="card-body dashboard-chart-body">
                  <OccupancyAreaChart data={occupancyData ?? []} />
                </div>
              </div>
            </div>

            <div className="card dashboard-revenue-card">
              <div className="card-header">
                <h3><i className="fas fa-chart-bar"></i> Doanh thu theo tháng</h3>
              </div>
              <div className="card-body dashboard-chart-body dashboard-chart-body--wide">
                <RevenueBarChart data={revenueData ?? []} />
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
