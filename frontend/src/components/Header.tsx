import { LeafIcon } from './icons';

const NAV_ITEMS = [
  { label: '서비스 소개', active: false },
  { label: 'ESG 진단', active: true },
  { label: '결과 대시보드', active: false },
  { label: '보고서 생성', active: false },
];

export function Header() {
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <a className="brand" href="#" aria-label="ESGOOD 홈">
          <span className="brand__mark">
            <LeafIcon />
          </span>
          <span className="brand__name">ESGOOD</span>
        </a>
        <nav className="site-nav" aria-label="주요 메뉴">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.label}
              href="#"
              className={item.active ? 'site-nav__link is-active' : 'site-nav__link'}
              aria-current={item.active ? 'page' : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <a className="btn btn--primary btn--sm" href="#">
          진단 시작하기 <span aria-hidden="true">→</span>
        </a>
      </div>
    </header>
  );
}
