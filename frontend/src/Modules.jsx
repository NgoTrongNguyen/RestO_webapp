import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import FinancePanel from './FinancePanel.jsx';
import { getModules } from './modules.js';

function ModuleResource({ slug, children }) {
  const [result, setResult] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getModules(slug, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ status: 'ready', data });
      },
      () => {
        if (!controller.signal.aborted) setResult({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [slug, attempt]);

  function retry() {
    setResult({ status: 'loading' });
    setAttempt((previous) => previous + 1);
  }

  if (result.status === 'loading') return <p role="status">Đang tải phân hệ…</p>;

  if (result.status === 'error') {
    return (
      <div className="catalog-error">
        <p role="alert">Chưa tải được dữ liệu phân hệ.</p>
        <button type="button" onClick={retry}>Thử lại</button>
      </div>
    );
  }

  return children(result.data);
}

export function ModuleIndex() {
  return (
    <section className="catalog" aria-labelledby="modules-heading">
      <h2 id="modules-heading">Phân hệ</h2>
      <ModuleResource>
        {(modules) => (
          <ul className="module-grid">
            {modules.map((module) => (
              <li key={module.code}>
                <Link className="module-card" to={`/modules/${module.slug}`}>
                  <h3>{module.title}</h3>
                  <p>{module.summary}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ModuleResource>
    </section>
  );
}

export function ModulePage({ slug: propSlug, account }) {
  const params = useParams();
  const slug = propSlug ?? params.slug;

  return (
    <>
      <BackLink />
      <ModuleResource key={slug} slug={slug}>
        {(module) => (module ? <ModuleDetails module={module} account={account} /> : <h1>Không tìm thấy phân hệ</h1>)}
      </ModuleResource>
    </>
  );
}

function ModuleDetails({ module, account }) {
  return (
    <>
      <p className="module-code">{module.code}</p>
      <h1>{module.title}</h1>
      <p className="module-summary">{module.summary}</p>
      {module.slug !== 'finance' && (
        <section className="panel module-scope" aria-labelledby="scope-heading">
          <div className="panel-header">
            <h2 id="scope-heading">Phạm vi dự kiến</h2>
            <span className="status">Đang phát triển</span>
          </div>
          <ul className="workflows">
            {module.workflows.map((workflow) => <li key={workflow}>{workflow}</li>)}
          </ul>
        </section>
      )}
      {module.slug === 'finance' && <FinancePanel account={account} />}
    </>
  );
}

function BackLink() {
  return <Link className="back-link" to="/">← Tất cả phân hệ</Link>;
}

export function NotFoundPage() {
  return (
    <>
      <BackLink />
      <h1>Không tìm thấy trang</h1>
    </>
  );
}
