import { useState } from 'react';
import { accountApi, displayError } from './accountApi.js';

const FORMS = {
  login: { title: 'Đăng nhập', action: 'Đăng nhập' },
  verify: { title: 'Xác minh đăng nhập', action: 'Xác minh' },
  forgot: { title: 'Khôi phục mật khẩu', action: 'Gửi mã xác minh' },
  reset: { title: 'Đặt lại mật khẩu', action: 'Lưu mật khẩu mới' },
};

export default function LoginPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [challenge, setChallenge] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const form = FORMS[mode];

  function changeMode(next, message = '') {
    setMode(next);
    setNotice(message);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    try {
      if (mode === 'login') {
        const result = await accountApi('/auth/login', { method: 'POST', body: values });
        if (result.status === 'verification_required') {
          setChallenge(result.challenge_id);
          changeMode('verify', 'Mở email của tài khoản để lấy mã xác minh thiết bị mới.');
        } else {
          await onAuthenticated();
        }
      } else if (mode === 'verify') {
        await accountApi('/auth/verify', {
          method: 'POST', body: { challenge_id: challenge, code: values.code },
        });
        await onAuthenticated();
      } else if (mode === 'forgot') {
        const result = await accountApi('/auth/forgot-password', { method: 'POST', body: values });
        setChallenge(result.challenge_id);
        changeMode('reset', 'Nếu email đã đăng ký, mã xác minh sẽ được gửi đến hộp thư của bạn.');
      } else {
        await accountApi('/auth/reset-password', {
          method: 'POST', body: { challenge_id: challenge, ...values },
        });
        setChallenge(null);
        changeMode('login', 'Đã đổi mật khẩu. Hãy đăng nhập bằng mật khẩu mới.');
      }
    } catch (failure) {
      setError(displayError(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="login-card panel" aria-labelledby="login-title">
      <h1 id="login-title">{form.title}</h1>
      {mode === 'login' && <p className="login-intro">Đăng nhập để truy cập hệ thống quản lý RestO.</p>}
      {notice && <p className="account-notice" role="status">{notice}</p>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <form className="account-form" key={mode} onSubmit={submit}>
        <fieldset disabled={pending}>
          {mode === 'login' && (
            <>
              <label>Tên đăng nhập<input name="username" autoComplete="username" required maxLength={64} /></label>
              <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
            </>
          )}
          {mode === 'forgot' && (
            <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          )}
          {(mode === 'verify' || mode === 'reset') && (
            <label>Mã xác minh<input name="code" autoComplete="one-time-code" autoCapitalize="characters"
              spellCheck={false} pattern="[A-Fa-f0-9]{10}" required maxLength={10} /></label>
          )}
          {mode === 'reset' && (
            <label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password"
              minLength={12} maxLength={128} required /><small>Từ 12 đến 128 ký tự.</small></label>
          )}
          <button className="account-primary" type="submit">{pending ? 'Đang xử lý…' : form.action}</button>
        </fieldset>
      </form>
      {mode === 'login' ? (
        <button className="account-link" type="button" disabled={pending} onClick={() => changeMode('forgot')}>
          Quên mật khẩu?
        </button>
      ) : (
        <button className="account-link" type="button" disabled={pending} onClick={() => changeMode('login')}>
          Quay lại đăng nhập
        </button>
      )}
      {mode === 'reset' && (
        <button className="account-link" type="button" disabled={pending} onClick={() => changeMode('forgot')}>
          Gửi lại mã
        </button>
      )}
    </section>
  );
}
