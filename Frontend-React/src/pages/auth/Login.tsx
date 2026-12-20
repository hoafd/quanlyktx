import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

export default function Login() {
  const [tenDangNhap, setTenDangNhap] = useState('');
  const [matKhau, setMatKhau] = useState('');
  const [error, setError] = useState('');
  const { login, isLoading } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!tenDangNhap || !matKhau) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }
    try {
      await login(tenDangNhap, matKhau);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại!');
    }
  };

  const fillDemo = (user: string, pw: string) => {
    setTenDangNhap(user);
    setMatKhau(pw);
    setError('');
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <h1 className="login-title">Quản lý KTX</h1>
        <p className="login-subtitle">Đăng nhập</p>

        {error && <div className="alert alert-danger">{error}</div>}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="tenDangNhap">
              Tên đăng nhập
            </label>
            <input
              id="tenDangNhap"
              type="text"
              className="form-control"
              placeholder="Nhập tên đăng nhập"
              value={tenDangNhap}
              onChange={(e) => setTenDangNhap(e.target.value)}
              autoComplete="username"
              autoFocus
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="matKhau">
              Mật khẩu
            </label>
            <input
              id="matKhau"
              type="password"
              className="form-control"
              placeholder="Nhập mật khẩu"
              value={matKhau}
              onChange={(e) => setMatKhau(e.target.value)}
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-lg btn-block mt-4"
            disabled={isLoading}
          >
            {isLoading ? 'Đang xử lý…' : 'Đăng nhập'}
          </button>
        </form>

        <div className="login-demo">
          <p className="login-demo-label">Tài khoản demo</p>
          <div className="login-demo-btns">
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => fillDemo('admin', 'admin@123')}
            >
              Admin
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => fillDemo('officer', 'officer@123')}
            >
              Officer
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => fillDemo('student', 'student@123')}
            >
              Student
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
