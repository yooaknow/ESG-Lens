import { ActionButton } from '../seed-design/ui/action-button';
import { LeafIcon } from './icons';

export type Route = 'survey' | 'report';

const NAV_ITEMS: Array<{ label: string; href: string; route?: Route }> = [
  { label: '서비스 소개', href: '#/' },
  { label: 'ESG 진단', href: '#/survey', route: 'survey' },
  { label: '그린워싱 검증', href: '#/report', route: 'report' },
  { label: '결과 대시보드', href: '#/' },
];

export function Header({ active }: { active: Route }) {
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <a className="brand" href="#/survey" aria-label="ESGOOD 홈">
          <span className="brand__mark">
            <LeafIcon />
          </span>
          <span className="brand__name">ESGOOD</span>
        </a>
        <nav className="site-nav" aria-label="주요 메뉴">
          {NAV_ITEMS.map((item) => {
            const isActive = item.route === active;
            return (
              <a
                key={item.label}
                href={item.href}
                className={isActive ? 'site-nav__link is-active' : 'site-nav__link'}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
        <ActionButton asChild variant="brandSolid" size="small">
          <a href="#/survey">진단 시작하기</a>
        </ActionButton>
      </div>
    </header>
  );
}
