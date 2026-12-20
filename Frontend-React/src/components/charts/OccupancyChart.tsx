// Recharts-based visualizations for the KTX dashboard (Performance-Optimized)
import React from 'react';
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, AreaChart, Area,
} from 'recharts';
import type { ReportOccupancy, ReportRevenue, ReportElectricityWater } from '../../types/api';

// === COLORS ===
const COLORS = {
  primary: '#6366f1',
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
  info: '#3b82f6',
  chart: ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#3b82f6'],
};

// === PIE CHART: Room Occupancy ===
interface OccupancyPieProps {
  data: { name: string; value: number; color?: string }[];
  title?: string;
}

export function OccupancyPieChart({ data, title }: OccupancyPieProps) {
  if (!data || data.length === 0) return <div className="text-muted text-center p-4">Không có dữ liệu</div>;

  return (
    <div>
      {title && <h4 className="chart-title">{title}</h4>}
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={50}
            outerRadius={85}
            paddingAngle={2}
            dataKey="value"
            nameKey="name"
          >
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || COLORS.chart[index % COLORS.chart.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 12 }}
            formatter={(value: number, name: string) => [`${value} phòng`, name]}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

// === BAR CHART: Revenue by Month ===
interface RevenueBarProps {
  data: { thang: number; nam: number; doanhThuDaThu: number; doanhThuChuaThu: number }[];
}

export function RevenueBarChart({ data }: RevenueBarProps) {
  const safeData = Array.isArray(data) ? data.filter((d) => d && typeof d.thang === 'number') : [];
  if (safeData.length === 0) return <div className="text-muted text-center p-4">Không có dữ liệu</div>;

  const chartData = safeData.map((d) => ({
    thang: `T${d.thang}`,
    'Đã thu': d.doanhThuDaThu ?? d.tongDoanhThu ?? 0,
    'Chưa thu': d.doanhThuChuaThu ?? d.tongCongNo ?? 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={chartData} margin={{ top: 5, right: 15, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="thang" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1_000_000).toFixed(0)}M`} />
        <Tooltip
          contentStyle={{ borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 12 }}
          formatter={(value: number) => [`${value.toLocaleString('vi-VN')} VNĐ`, '']}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Đã thu" fill={COLORS.success} radius={[3, 3, 0, 0]} maxBarSize={35} />
        <Bar dataKey="Chưa thu" fill={COLORS.danger} radius={[3, 3, 0, 0]} maxBarSize={35} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// === AREA CHART: Occupancy Rate by Building ===
interface OccupancyAreaProps {
  data: ReportOccupancy[];
}

export function OccupancyAreaChart({ data }: OccupancyAreaProps) {
  const safeData = Array.isArray(data) ? data.filter((d) => d && d.tenToaNha) : [];
  if (safeData.length === 0) return <div className="text-muted text-center p-4">Không có dữ liệu</div>;

  const chartData = safeData.map((d) => ({
    name: String(d.tenToaNha || '').length > 10 ? String(d.tenToaNha).slice(0, 10) + '…' : String(d.tenToaNha),
    'Tỷ lệ (%)': Math.round((d.tyLeLapDay ?? 0) * 100),
    'Đã thuê': d.soPhongCoSinhVien ?? 0,
    'Tổng phòng': d.tongSoPhong ?? 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={chartData} margin={{ top: 5, right: 15, left: 10, bottom: 5 }}>
        <defs>
          <linearGradient id="colorOccupancy" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.2} />
            <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={{ borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area type="monotone" dataKey="Tỷ lệ (%)" stroke={COLORS.primary} fill="url(#colorOccupancy)" strokeWidth={2} />
        <Bar dataKey="Đã thuê" fill={COLORS.success} radius={[3, 3, 0, 0]} maxBarSize={35} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// === LINE CHART: Electricity & Water ===
interface EwLineProps {
  data: ReportElectricityWater[];
}

export function ElectricityWaterLineChart({ data }: EwLineProps) {
  if (!data || data.length === 0) return <div className="text-muted text-center p-4">Không có dữ liệu</div>;

  const chartData = data.map((d) => ({
    name: d.tenToaNha.length > 10 ? d.tenToaNha.slice(0, 10) + '…' : d.tenToaNha,
    'Điện (kWh)': d.tongSoDien ?? 0,
    'Nước (m³)': d.tongSoNuoc ?? 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={chartData} margin={{ top: 5, right: 15, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={{ borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 12 }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Area type="monotone" dataKey="Điện (kWh)" stroke={COLORS.warning} fill={`${COLORS.warning}20`} strokeWidth={2} />
        <Area type="monotone" dataKey="Nước (m³)" stroke={COLORS.info} fill={`${COLORS.info}20`} strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// === Donut Chart: Student Status ===
interface StudentStatusDonutProps {
  occupied: number;
  empty: number;
}

export function StudentStatusDonut({ occupied, empty }: StudentStatusDonutProps) {
  const data = [
    { name: 'Đã thuê', value: occupied, color: COLORS.success },
    { name: 'Trống', value: empty, color: '#94a3b8' },
  ];

  return (
    <ResponsiveContainer width="100%" height={180}>
      <PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={2} dataKey="value">
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{ borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 12 }}
          formatter={(value: number) => [`${value} phòng`, '']}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
